"""Taiwanese Street Food Explorer: the web page and its search API (part 6).

Run from the repository root:
    dataset/.venv/bin/python -m uvicorn explorer.server:app --port 8000
then open http://localhost:8000

The page is a React app (explorer/web) built into explorer/static; every path that isn't an API or a photo gets
its index.html, so links like /dish/oyster-omelette work when opened directly.

The chat box and the photo estimate call the Claude API. The key can be in the environment (ANTHROPIC_API_KEY), or
in explorer/.env, a file that git leaves out (copy explorer/.env.example): see env.py.
"""
from __future__ import annotations

import io
import json
import pathlib
import threading
from functools import lru_cache

from fastapi import Cookie, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool
from PIL import Image, ImageOps
from pydantic import BaseModel

from .chat import Chat
from .diary import SESSION_DAYS, Diary, DiaryError
from .engine import DATASET, DEFAULT_MODEL, MODELS, Engine
from .env import load_env
from .estimate import EstimateError, Estimator
from . import ink
from .understand import Reader

HERE = pathlib.Path(__file__).resolve().parent
STATIC = HERE / "static"
PHOTOS = DATASET / "processed/images"
MAX_UPLOAD = 15 * 1024 * 1024
THUMB_WIDTHS = (160, 320)
SESSION = "session"  # the cookie with the login (diary.py)
INK_CACHE = HERE / "var/ink"  # the 版畫模式 sketches, drawn once (ink.py)
INK_WIDTHS = (320, 512)  # drawn ahead at start: the sizes the cards and the dish page ask for
ATLAS_TILE, ATLAS_COLUMNS = 96, 18
DAY = "public, max-age=86400"


load_env(HERE / ".env")  # before the Claude clients are made (they are made on first use)
engine = Engine()
engine.reader = Reader()  # Claude reads the refusals the rules miss (understand.py); without credentials, the rules alone
chat = Chat(engine)
diary = Diary(engine)
estimator = Estimator()
app = FastAPI(title="Taiwanese Street Food Explorer")


@app.exception_handler(DiaryError)
def diary_error(request: Request, error: DiaryError) -> JSONResponse:
    return JSONResponse({"detail": error.code}, status_code=error.status)


@app.get("/api/status")
def status() -> dict:
    return {"models": engine.ready()}


@app.get("/api/meta")
def meta() -> dict:
    return {
        "models": [{"key": "auto", "label": "Auto"}] + [{"key": key, "label": spec["label"]} for key, spec in MODELS.items()],
        "default_model": DEFAULT_MODEL,
        "recipes": len(engine.recipes),
        "dishes": engine.dish_list(),
        "ingredients": [engine.name(n) for n in sorted({name for m in engine.meta for name in m["names"]})],
    }


@lru_cache(maxsize=None)
def read_json(path: pathlib.Path) -> dict:
    if not path.exists():
        raise HTTPException(404, f"{path.name} is missing")
    return json.loads(path.read_text())


@app.get("/api/eval")
def evaluation() -> dict:
    """The numbers of explorer/eval_results.md, for the evaluation page."""
    return read_json(HERE / "eval_results.json")


@app.get("/api/space")
def space() -> dict:
    """Every recipe photo and text as a point in 2-D and in 3-D (t-SNE of the CLIP vectors), from
    dataset/scripts/space.py, and where the 3-D view finds the photos."""
    photos = {"url": "/api/space/atlas.jpg", "tile": ATLAS_TILE, "columns": ATLAS_COLUMNS}
    return {**read_json(DATASET / "processed/space.json"), "atlas": photos}


@lru_cache(maxsize=1)
def atlas() -> bytes:
    """Every recipe photo cut to a 96-px square, in the order of space.json's recipes, 18 to a row: one image for
    the 3-D view instead of 447. Made from the photos when the server starts, so it is never stored or committed."""
    recipes = read_json(DATASET / "processed/space.json")["recipes"]
    rows = -(-len(recipes) // ATLAS_COLUMNS)
    sheet = Image.new("RGB", (ATLAS_COLUMNS * ATLAS_TILE, rows * ATLAS_TILE), (128, 128, 128))
    for i, recipe in enumerate(recipes):
        with Image.open(PHOTOS / f"{recipe['id']}.jpg") as image:
            tile = ImageOps.fit(image.convert("RGB"), (ATLAS_TILE, ATLAS_TILE), Image.LANCZOS)
        sheet.paste(tile, ((i % ATLAS_COLUMNS) * ATLAS_TILE, (i // ATLAS_COLUMNS) * ATLAS_TILE))
    buffer = io.BytesIO()
    sheet.save(buffer, "JPEG", quality=80, optimize=True, progressive=True)
    return buffer.getvalue()


@app.get("/api/space/atlas.jpg")
def space_atlas() -> Response:
    return Response(atlas(), media_type="image/jpeg", headers={"Cache-Control": DAY})


def warm_up() -> None:
    """Makes the photo atlas, loads both models and draws the 版畫模式 sketches, so the first visitor doesn't wait."""
    try:
        atlas()
    except (HTTPException, OSError):  # space.json or a photo is missing: the page says so when it asks
        pass
    for key in MODELS:
        engine.model(key)
    # then the 版畫模式 sketches that aren't on disk yet, one at a time, so a page in that mode finds them ready
    for recipe in engine.recipes:
        for width in INK_WIDTHS:
            try:
                ink.cached(INK_CACHE, recipe["id"], width, PHOTOS / f"{recipe['id']}.jpg")
            except OSError:
                pass


threading.Thread(target=warm_up, daemon=True).start()


@app.get("/api/dish/{dish_id}")
def dish(dish_id: str) -> dict:
    if dish_id not in engine.dishes:
        raise HTTPException(404, f"no dish {dish_id}")
    return engine.dish(dish_id)


@app.post("/api/search")
async def search(
    text: str = Form(""),
    image: UploadFile | None = File(None),
    photo_of: str = Form(""),
    model: str = Form(DEFAULT_MODEL),
    text_weight: float = Form(0.5),
    text_photo_share: float = Form(0.5),
    filters: str = Form("{}"),
    ignore: str = Form("[]"),
    group_by_dish: bool = Form(False),
    exclude_dish_of_photo: bool = Form(False),
    k: int = Form(24),
) -> dict:
    if model not in MODELS and model != "auto":
        raise HTTPException(400, f"unknown model {model}")
    data = None
    if image is not None and image.filename:
        data = await image.read()
        if len(data) > MAX_UPLOAD:
            raise HTTPException(413, "photo is larger than 15 MB")
    if photo_of and photo_of not in engine.index:
        raise HTTPException(404, f"no recipe {photo_of}")
    try:
        # in a thread: reading a sentence may wait about a second for Claude
        return await run_in_threadpool(
            engine.search,
            text=text, image=data, photo_of=photo_of or None, model=model,
            text_weight=min(max(text_weight, 0.0), 1.0), text_photo_share=min(max(text_photo_share, 0.0), 1.0),
            filters=json.loads(filters or "{}"), ignore=json.loads(ignore or "[]"),
            group_by_dish=group_by_dish, exclude_dish_of_photo=exclude_dish_of_photo, k=min(max(k, 1), 100),
        )
    except OSError as error:  # Pillow could not read the photo
        raise HTTPException(400, f"could not read the photo: {error}") from error


@app.get("/api/recipe/{recipe_id}")
def recipe(recipe_id: str, model: str = DEFAULT_MODEL) -> dict:
    if recipe_id not in engine.index:
        raise HTTPException(404, f"no recipe {recipe_id}")
    return engine.detail(recipe_id, model if model in MODELS else "cnclip")


class Fridge(BaseModel):
    ingredients: list[str]


@app.post("/api/fridge")
def fridge(body: Fridge) -> dict:
    return engine.fridge(body.ingredients)


class ChatTurn(BaseModel):
    role: str
    text: str


class ChatMessage(BaseModel):
    message: str
    history: list[ChatTurn] = []
    dish: str | None = None    # the dish page being read, if any
    recipe: str | None = None
    lang: str = "zh"


@app.post("/api/chat")
def chat_reply(body: ChatMessage) -> StreamingResponse:
    """The chat box: server-sent events (see chat.py). Needs ANTHROPIC_API_KEY or an `ant auth login` profile."""
    if not body.message.strip():
        raise HTTPException(400, "empty message")
    events = chat.stream(body.message, [turn.model_dump() for turn in body.history], body.dish, body.recipe, body.lang)
    return StreamingResponse(events, media_type="text/event-stream", headers={"Cache-Control": "no-cache"})


# ------------------------------------------------------------------------------ accounts and the food diary

class Login(BaseModel):
    username: str
    password: str


def signed_in(response: Response, request: Request, user: dict, token: str) -> dict:
    response.set_cookie(SESSION, token, max_age=SESSION_DAYS * 86400, httponly=True, samesite="lax",
                        secure=request.url.scheme == "https", path="/")
    return diary.me(user)


def current(session: str | None) -> dict:
    user = diary.user(session)
    if user is None:
        raise HTTPException(401, "login")
    return user


@app.post("/api/auth/register")
def register(body: Login, request: Request, response: Response) -> dict:
    return signed_in(response, request, *diary.register(body.username, body.password))


@app.post("/api/auth/login")
def login(body: Login, request: Request, response: Response) -> dict:
    return signed_in(response, request, *diary.login(body.username, body.password))


@app.post("/api/auth/logout")
def logout(response: Response, session: str | None = Cookie(None)) -> dict:
    diary.logout(session)
    response.delete_cookie(SESSION, path="/")
    return {"user": None}


@app.get("/api/me")
def me(session: str | None = Cookie(None)) -> dict:
    """Who is logged in (user is null when nobody is), their profile and a day's needs."""
    user = diary.user(session)
    return diary.me(user) if user else {"user": None, "profile": None, "targets": None}


@app.put("/api/me/profile")
def save_profile(body: dict, session: str | None = Cookie(None)) -> dict:
    user = current(session)
    diary.save_profile(user["id"], body)
    return diary.me(user)


@app.get("/api/me/day/{day}")
def day(day: str, session: str | None = Cookie(None)) -> dict:
    return diary.day(current(session)["id"], day)


@app.post("/api/me/meals")
def add_meal(body: dict, session: str | None = Cookie(None)) -> dict:
    return diary.add_meal(current(session)["id"], body)


@app.delete("/api/me/meals/{meal_id}")
def delete_meal(meal_id: int, session: str | None = Cookie(None)) -> dict:
    diary.delete_meal(current(session)["id"], meal_id)
    return {"ok": True}


@app.post("/api/me/estimate")
async def estimate(image: UploadFile = File(...), claude: bool = Form(False), hint: str = Form(""),
                   session: str | None = Cookie(None)) -> dict:
    """A photo of a meal: one of the site's dishes when the guess is sure (engine.identify), else, or when asked
    (claude), Claude's estimate (estimate.py). Logged-in only, since Claude's answer is paid for."""
    current(session)
    data = await image.read()
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, "photo is larger than 15 MB")
    try:
        found = engine.identify(data)
    except OSError as error:
        raise HTTPException(400, f"could not read the photo: {error}") from error
    if found["match"] and not claude:
        return {"kind": "site", **found}
    try:
        return {"kind": "claude", **found, "estimate": estimator.estimate(data, hint)}
    except EstimateError as error:
        return {"kind": "error", **found, "error": error.code}


class StampBody(BaseModel):
    dish: str
    kind: str = "cooked"


@app.get("/api/me/passport")
def passport(session: str | None = Cookie(None)) -> dict:
    return diary.passport(current(session)["id"])


@app.post("/api/me/stamps")
def stamp(body: StampBody, session: str | None = Cookie(None)) -> dict:
    return {"new": diary.stamp(current(session)["id"], body.dish, body.kind)}


@lru_cache(maxsize=1024)
def thumbnail(recipe_id: str, width: int, style: str = "") -> bytes:
    if style == "ink":
        return ink.cached(INK_CACHE, recipe_id, width, PHOTOS / f"{recipe_id}.jpg")
    with Image.open(PHOTOS / f"{recipe_id}.jpg") as image:
        image = image.convert("RGB")
        image.thumbnail((width, width * 2))
        buffer = io.BytesIO()
        image.save(buffer, "JPEG", quality=82, optimize=True, progressive=True)
    return buffer.getvalue()


@app.get("/photos/{recipe_id}.jpg")
def photo(recipe_id: str, w: int | None = None, style: str = "") -> Response:
    """A recipe photo (longest side 512 px), or a smaller copy with ?w=160 or ?w=320 for cards; ?style=ink draws
    it as an engraving (ink.py), for the page's 版畫模式."""
    if recipe_id not in engine.index:
        raise HTTPException(404)
    style = "ink" if style == "ink" else ""
    if (w is not None and w < 512) or style:
        width = next((size for size in THUMB_WIDTHS if size >= w), THUMB_WIDTHS[-1]) if w is not None and w < 512 else 512
        return Response(thumbnail(recipe_id, width, style), media_type="image/jpeg", headers={"Cache-Control": DAY})
    return FileResponse(PHOTOS / f"{recipe_id}.jpg", headers={"Cache-Control": DAY})


@app.get("/{path:path}", include_in_schema=False)
def page(path: str) -> FileResponse:
    if path.startswith(("api/", "photos/", "assets/")) and not (STATIC / path).is_file():
        raise HTTPException(404)
    target = (STATIC / path).resolve()
    if path and target.is_file() and STATIC.resolve() in target.parents:
        cache = "public, max-age=31536000, immutable" if path.startswith("assets/") else DAY
        return FileResponse(target, headers={"Cache-Control": cache})
    index = STATIC / "index.html"
    if not index.is_file():
        raise HTTPException(503, "the page is not built: run `npm run build` in explorer/web")
    return FileResponse(index, headers={"Cache-Control": "no-cache"})
