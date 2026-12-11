"""Part 4, multimodal retrieval over the 303 street food recipes.

Every recipe has two vectors per model (dataset/embeddings/<model>.npz): its photo and its short text. A query is
encoded by the same model, so text and photos are compared in one space:

  text query   → recipe photos (cross-modal) and recipe texts (same modality)
  photo query  → recipe photos (same modality) and recipe texts (cross-modal)
  text + photo → both of the above, weighted

Cosine similarities from different pairs live on different scales (text↔text is always higher than text↔photo),
so each list of 303 scores is turned into z-scores before they are mixed. Structured data then does what CLIP
cannot: ingredients named in the query give a boost, and limits (time, people, calories, seafood, excluded
ingredients) filter. Every result says why it was found.
"""
from __future__ import annotations

import io
import json
import pathlib
import re
import threading
from dataclasses import dataclass, field

import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATASET = ROOT / "dataset"

MODELS = {
    "cnclip": {"label": "Chinese-CLIP ViT-B/16", "name": "OFA-Sys/chinese-clip-vit-base-patch16",
               "revision": "36e679e65c2a2fead755ae21162091293ad37834", "max_length": 52},
    "clip": {"label": "OpenAI CLIP ViT-B/16", "name": "openai/clip-vit-base-patch16",
             "revision": "57c216476eefef5ab752ec549e440a49ae4ae5f3", "max_length": 77},
}
DEFAULT_MODEL = "auto"
LOW_KCAL = 450          # a serving at or under this counts as "not too many calories"
HIGH_PROTEIN = 20       # grams per serving
INGREDIENT_BOOST = 0.8  # in z-score units, for a recipe that has every ingredient the query names

# ------------------------------------------------------------------------------------------------ ingredients

AROMATICS = {"蔥", "蒜", "薑", "辣椒", "紅蔥頭", "香菜", "九層塔", "蒜苗", "蔥白", "乾辣椒", "青蔥", "芹菜"}
SEAFOOD_WORDS = ("蚵", "蝦", "魚", "鱔", "花枝", "魷", "鎖管", "小卷", "蟹", "蛤", "干貝", "海鮮", "甜不辣", "魩")
# Stock powders and sauces made from fish: they count when someone says "no seafood", but don't make a seafood dish.
FISH_SEASONINGS = {"柴魚片", "柴魚精", "鰹魚粉", "魚露"}
GROUPS = {
    # group: (words in a query that mean it, test on an ingredient name and its TFDA category)
    "chicken": (("雞肉", "雞腿", "雞胸", "chicken"), lambda n, c: "雞" in n and c == "肉類"),
    "pork": (("豬肉", "豬", "pork"), lambda n, c: c == "肉類" and ("豬" in n or n in ("五花肉", "排骨", "大腸", "肥豬肉", "豬里肌", "紅燒肉", "五花肉排", "帶骨里肌排", "臘肉", "培根", "香腸", "臘腸", "貢丸", "肉羹", "赤肉羹", "肉燥"))),
    "beef": (("牛肉", "beef"), lambda n, c: "牛" in n and c == "肉類"),
    "seafood": (("海鮮", "海產", "seafood"), lambda n, c: n != "魚香肉燥" and (c == "魚貝類" or any(w in n for w in SEAFOOD_WORDS))),
    "fish": (("魚", "fish"), lambda n, c: "魚" in n and n != "魚香肉燥"),
    "shrimp": (("蝦", "shrimp", "prawn"), lambda n, c: "蝦" in n),
    "oyster": (("蚵仔", "蚵", "牡蠣", "oyster"), lambda n, c: "蚵" in n or "牡蠣" in n),
    "egg": (("雞蛋", "蛋", "egg"), lambda n, c: c == "蛋類" or n in ("雞蛋", "水煮蛋", "滷蛋", "皮蛋", "鹹蛋", "鹹蛋黃", "蛋黃", "蛋白")),
    "vegetable": (("蔬菜", "青菜", "菜", "vegetable", "veggie", "greens"), lambda n, c: c in ("蔬菜類", "菇類", "藻類") and n not in AROMATICS),
    "rice": (("米飯", "米", "飯", "rice"), lambda n, c: n in ("白米", "白飯", "糯米", "糯米飯", "在來米粉", "白粥", "糙米混搭飯", "蓬萊米", "米粉", "乾米粉") or (c == "穀物類" and ("米" in n or "飯" in n))),
    "noodle": (("麵條", "麵", "noodle", "noodles"), lambda n, c: "麵" in n and "麵粉" not in n and "麵糰" not in n and "麵包" not in n),
    "tofu": (("豆腐", "豆干", "tofu"), lambda n, c: "豆腐" in n or "豆干" in n or n == "豆花"),
    "soy sauce": (("醬油", "soy sauce"), lambda n, c: "醬油" in n),
}
CATEGORY_WORDS = {
    "soup": ("湯", "soup"), "noodles": ("麵食",), "rice": ("飯類",), "breakfast": ("早餐", "breakfast"),
    "dessert": ("甜點", "甜品", "dessert"), "drink": ("飲料", "飲品", "drink"), "snack": ("點心", "小點", "snack"),
    "congee": ("粥", "congee", "porridge"), "dumplings": ("餃", "dumpling"), "bento": ("便當", "bento"),
}

ZH_NUMBERS = {"一": 1, "兩": 2, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9, "十": 10,
              "十五": 15, "二十": 20, "三十": 30, "四十": 40, "四十五": 45, "五十": 50, "六十": 60, "九十": 90}
EN_NUMBERS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6}


def to_number(text: str) -> int | None:
    if text.isdigit():
        return int(text)
    return ZH_NUMBERS.get(text) or EN_NUMBERS.get(text.lower())


@dataclass
class Parsed:
    """What the query says beyond what CLIP reads: ingredients, limits, and the text left for CLIP."""
    clip_text: str
    groups: list[str] = field(default_factory=list)        # ingredient groups to boost
    ingredients: list[str] = field(default_factory=list)   # exact ingredient names to boost
    exclude: list[str] = field(default_factory=list)       # ingredient words to filter out
    max_minutes: int | None = None
    people: int | None = None
    max_kcal: int | None = None
    min_protein: int | None = None
    seafood: bool | None = None
    category: str | None = None

    def chips(self, name=lambda zh: {"zh": zh, "en": zh}) -> list[dict]:
        """Language-neutral: the page writes the label. `name` gives an ingredient's Chinese and English names."""
        out = [{"key": f"group:{g}", "kind": "boost", "type": "group", "value": g} for g in self.groups]
        out += [{"key": f"ing:{n}", "kind": "boost", "type": "ing", "value": name(n)} for n in self.ingredients]
        for key in ("max_minutes", "people", "max_kcal", "min_protein", "seafood", "category"):
            if getattr(self, key):
                out.append({"key": key, "kind": "filter", "type": key, "value": getattr(self, key)})
        out += [{"key": f"exclude:{w}", "kind": "filter", "type": "exclude", "value": w} for w in self.exclude]
        return out


def parse_query(text: str, ingredient_names: list[str]) -> Parsed:
    """Rule-based reading of the limits in a Chinese or English request. The matched phrases are removed from the
    text CLIP reads, since CLIP has no idea what "30 分鐘以內" means but is distracted by it."""
    parsed = Parsed(clip_text=text)
    rest = text
    lower = text.lower()

    def cut(pattern: str, flags=0):
        nonlocal rest
        match = re.search(pattern, rest, flags)
        if match:
            rest = rest[:match.start()] + " " + rest[match.end():]
        return match

    # time: 30 分鐘內, 不超過 30 分鐘, 半小時, 1 小時內, under 30 minutes
    num = r"(\d+|[一二兩三四五六七八九十]+)"
    match = cut(rf"(不超過|不要超過|少於|低於|小於|在)?\s*{num}\s*(分鐘|分)(以內|之內|內|左右)?") or None
    if match:
        parsed.max_minutes = to_number(match.group(2))
    elif cut(r"(不超過|少於|在)?\s*半(個)?小時(以內|之內|內)?"):
        parsed.max_minutes = 30
    elif match := cut(rf"(不超過|少於|在)?\s*{num}\s*(個)?小時(以內|之內|內)?"):
        parsed.max_minutes = (to_number(match.group(2)) or 1) * 60
    elif match := cut(r"(under|within|less than|in)\s+(\d+)\s*(minutes|mins|min)\b", re.I):
        parsed.max_minutes = int(match.group(2))
    elif cut(r"(快速|很快|簡單快速|quick|fast)", re.I):
        parsed.max_minutes = 30

    # people: 適合兩個人吃, 2 人份, for two people
    if match := cut(rf"(適合)?{num}\s*(個)?(人份|人吃|人)(吃|食用)?"):
        parsed.people = to_number(match.group(2))
    elif match := cut(r"for\s+(\d+|one|two|three|four|five|six)\s*(people|persons|person)?", re.I):
        parsed.people = to_number(match.group(1))

    # calories and protein
    if cut(r"(熱量|卡路里|calorie[s]?)\s*(不要太高|不要太多|不高|低|少|較低)|低(熱量|卡|脂)|不要太(油|胖)|清淡|健康|low[- ]?(cal|calorie)s?|not too many calories|fewer calories|light|healthy", re.I):
        parsed.max_kcal = LOW_KCAL
    if cut(r"高蛋白|蛋白質(高|多)|high[- ]protein", re.I):
        parsed.min_protein = HIGH_PROTEIN

    # excluded ingredients: 不要香菜, 不含豬肉, without pork
    pattern = r"(不要|不含|不加|沒有|不吃|避開)\s*([\u4e00-\u9fff]{1,4})|\b(without|no)\s+([A-Za-z]+)"
    for match in list(re.finditer(pattern, rest, re.I)):
        word = match.group(2) or match.group(4)
        if match.group(2):
            word = re.split(r"[和跟與及或的]", word)[0]
            word = re.sub(r"(料理|食物|菜色)$", "", word)
        if word and word not in ("太高", "太多", "太油", "太辣", "超過"):
            parsed.exclude.append(word)
            said = match.group(0)
            rest = rest.replace(said[:said.index(word) + len(word)], " ", 1)

    # seafood as a must-have and dish type
    if re.search(r"海鮮|海產|seafood", rest, re.I) and "海鮮" not in parsed.exclude:
        parsed.seafood = True
    for category, words in CATEGORY_WORDS.items():
        if any(w in rest.lower() for w in words if w.isascii()) or any(w in rest for w in words if not w.isascii()):
            parsed.category = category if category in ("dessert", "drink", "breakfast", "bento", "congee") else None
            if parsed.category:
                break

    # ingredients to boost: exact names from the recipes first (longest first), then groups
    taken = rest
    for name in sorted(ingredient_names, key=len, reverse=True):
        if len(name) >= 2 and name in taken:
            parsed.ingredients.append(name)
            taken = taken.replace(name, " ")
    for group, (words, _) in GROUPS.items():
        for word in sorted(words, key=len, reverse=True):
            hay = taken.lower() if word.isascii() else taken
            if word in hay and not any(word in e or e in word for e in parsed.exclude):
                if group not in parsed.groups:
                    parsed.groups.append(group)
                taken = taken.replace(word, " ") if not word.isascii() else re.sub(re.escape(word), " ", taken, flags=re.I)
                break
    # an exact name that is also a group word (雞蛋) only needs the group
    parsed.ingredients = [n for n in parsed.ingredients if not any(n in GROUPS[g][0] for g in parsed.groups)]
    # with seafood as a filter every result has it, so boosting it adds nothing
    if parsed.seafood and "seafood" in parsed.groups:
        parsed.groups.remove("seafood")

    pieces = []
    for piece in re.split(r"[，,。、；;！!？?]+|(?<![A-Za-z])\s+|\s+(?![A-Za-z])", rest):
        piece = piece.strip()
        piece = re.sub(r"^(我想找|我想吃|我想要|希望找|希望|想找|想吃|請幫我找|幫我找|找)(一道|一個|一份)?", "", piece)
        piece = re.sub(r"^(而且|並且|且|和|跟|的|又|還有)+|(而且|並且|且|和|跟|又)+$", "", piece)
        if piece and piece not in ("的", "吃", "料理", "製作時間", "時間", "熱量", "時間不超過"):
            pieces.append(piece)
    if all(piece.isascii() for piece in pieces):
        clip_text = re.sub(r"^(i want|i'd like|i would like|i'm looking for|looking for|find me|show me|find)( to eat)?( a| an| some)?\s+", "",
                           ", ".join(pieces), flags=re.I)
        clip_text = re.sub(r"(,\s*)?\b(ready in|that takes|which takes|in|and|with|for)\s*$", "", clip_text, flags=re.I).strip(" ,")
    else:
        clip_text = "，".join(pieces)
    parsed.clip_text = clip_text or text
    return parsed


# ------------------------------------------------------------------------------------------------ the engine

def zscore(values: np.ndarray) -> np.ndarray:
    return (values - values.mean()) / (values.std() + 1e-9)


def percentile_rank(values: np.ndarray) -> np.ndarray:
    """Share of recipes this one beats, 0..1."""
    order = values.argsort().argsort()
    return order / max(len(values) - 1, 1)


class Engine:
    def __init__(self) -> None:
        self.recipes = json.loads((DATASET / "processed/recipes.json").read_text())
        self.index = {r["id"]: i for i, r in enumerate(self.recipes)}
        self.dishes = {d["id"]: d for d in json.loads((DATASET / "dishes.json").read_text())["dishes"]}
        nutrition = json.loads((DATASET / "processed/nutrition.json").read_text())
        self.recipe_nutrition = nutrition["recipes"]
        self.dish_nutrition = nutrition["dishes"]
        tfda = {f["id"]: f for f in json.loads((DATASET / "source/tfda-foods.json").read_text())}

        self.vectors = {}
        for key in MODELS:
            data = np.load(DATASET / f"embeddings/{key}.npz")
            assert list(data["ids"]) == [r["id"] for r in self.recipes], f"{key}.npz is out of date"
            self.vectors[key] = {"image": data["image"], "text": data["text"],
                                 "dish_ids": [str(d) for d in data["dish_ids"]], "dish_text": data["dish_text"]}

        # per recipe: ingredient names, groups, serving numbers
        self.ingredient_names = sorted({line["name"] for r in self.recipes for line in r["ingredients"]})
        self.en_of: dict[str, str] = {}
        for r in self.recipes:
            for line in r["ingredients"]:
                if line.get("en") and line["name"] not in self.en_of:
                    self.en_of[line["name"]] = line["en"]
        self.meta = []
        for recipe in self.recipes:
            items = {item["name"]: item for item in self.recipe_nutrition[recipe["id"]]["items"]}
            names = [line["name"] for line in recipe["ingredients"] if line["role"] != "tool"]
            groups: dict[str, list[str]] = {}
            for name in names:
                tfda_id = items.get(name, {}).get("tfda_id")
                category = tfda[tfda_id]["category"] if tfda_id else ""
                for group, (_, test) in GROUPS.items():
                    if test(name, category):
                        groups.setdefault(group, []).append(name)
            self.meta.append({"names": names, "en": [self.en_of.get(n, "").lower() for n in names],
                              "groups": groups, "serving": self.serving(recipe)})

        self.by_group: dict[str, set[str]] = {}  # group → every ingredient name in it
        for meta in self.meta:
            for group, members in meta["groups"].items():
                self.by_group.setdefault(group, set()).update(members)

        # each dish's recipes, and its cover photo: the one Chinese-CLIP finds closest to "一張{dish}的照片，台灣小吃"
        # (checked by eye: clearer than the photo nearest the mean of the dish's photos)
        self.dish_members: dict[str, list[int]] = {}
        for i, recipe in enumerate(self.recipes):
            self.dish_members.setdefault(recipe["dish"], []).append(i)
        photos, cn = self.vectors["cnclip"]["image"], self.vectors["cnclip"]
        prompt = {dish: cn["dish_text"][cn["dish_ids"].index(dish)] for dish in self.dish_members}
        self.typical = {dish: members[int(np.argmax(photos[members] @ prompt[dish]))]
                        for dish, members in self.dish_members.items()}

        self._models: dict = {}
        self._lock = threading.Lock()

    def ready(self) -> dict:
        """Which models are loaded (the first search waits for them)."""
        return {key: key in self._models for key in MODELS}

    # ---------------------------------------------------------------- data for the page

    def name(self, zh: str) -> dict:
        return {"zh": zh, "en": self.en_of.get(zh) or zh}

    def has_word(self, i: int, word: str) -> bool:
        """Does recipe i have this ingredient? The word may be a group (雞肉, pork), part of a Chinese name, or an
        English name."""
        meta = self.meta[i]
        lower = word.lower()
        group = next((g for g, (words, _) in GROUPS.items() if word in words or lower in words), None)
        if group and group in meta["groups"]:
            return True
        if not word.isascii():
            return any(word in name for name in meta["names"])
        # the English name's last word is what it is: "ground pork" is pork, "egg crepe wrapper" is not egg
        return any(re.search(rf"(^|\s){re.escape(lower)}(e?s)?$", en) for en in meta["en"] if en)

    def serving(self, recipe: dict) -> dict:
        """The serving the page shows and filters on: the recipe's own estimate when it has servings and most
        ingredients counted, else the dish's serving as sold."""
        own = self.recipe_nutrition[recipe["id"]]
        if own["per_serving"] and own["coverage"] >= 0.8:
            return {**own["per_serving"], "source": "recipe"}
        return {**self.dish_nutrition[recipe["dish"]]["serving"], "source": "dish"}

    def card(self, i: int) -> dict:
        recipe = self.recipes[i]
        return {
            "id": recipe["id"], "title": recipe["title"], "dish": recipe["dish"], "dish_zh": recipe["dish_zh"],
            "dish_en": recipe["dish_en"], "category": recipe["dish_category"],
            "photo": f"/photos/{recipe['id']}.jpg", "minutes": recipe["time"]["total_minutes"],
            "servings": (recipe.get("servings") or {}).get("value"), "serving": self.meta[i]["serving"],
            "main_ingredients": [self.name(n) for n in recipe["main_ingredients"]],
            "dish_kcal": self.dish_nutrition[recipe["dish"]]["serving"]["kcal"],
            "dish_recipes": len(self.dish_members[recipe["dish"]]), "tainan": bool(recipe.get("tainan")),
        }

    def detail(self, recipe_id: str, model: str = DEFAULT_MODEL) -> dict:
        model = "cnclip" if model == "auto" else model
        i = self.index[recipe_id]
        recipe = self.recipes[i]
        nutrition = self.recipe_nutrition[recipe_id]
        image = self.vectors[model]["image"]
        # dishes that look alike: the closest photo of each other dish (bonus 2)
        similar, seen = [], {recipe["dish"]}
        for j in (image @ image[i]).argsort()[::-1]:
            if self.recipes[j]["dish"] not in seen:
                seen.add(self.recipes[j]["dish"])
                similar.append(int(j))
            if len(similar) == 8:
                break
        return {
            **self.card(i),
            "url": recipe["url"], "source": "楊桃美食網 YTower", "description": recipe.get("description"),
            "time": recipe["time"], "servings_info": recipe.get("servings"),
            "ingredients": [{"raw": line["raw"], "label": line["raw"].rsplit(" ", 1)[0], "name": line["name"], "en": line["en"], "role": line["role"],
                             "grams": line["grams"], "quantity": line.get("quantity"), "unit": line.get("unit"),
                             "note": line.get("note"), "nutrition": next((it for it in nutrition["items"] if it["raw"] == line["raw"]), None)}
                            for line in recipe["ingredients"]],
            "steps": recipe["steps"],
            "nutrition": {"recipe_total": nutrition["total"], "recipe_per_serving": nutrition["per_serving"],
                          "servings": nutrition["servings"], "coverage": nutrition["coverage"],
                          "dish_serving": self.dish_nutrition[recipe["dish"]]},
            "similar": [{**self.card(j), "similarity": round(float(image[i] @ image[j]), 3)} for j in similar],
        }

    def dish_card(self, dish_id: str) -> dict:
        dish, i = self.dishes[dish_id], self.typical[dish_id]
        recipe = self.recipes[i]
        minutes = sorted(self.recipes[j]["time"]["total_minutes"] for j in self.dish_members[dish_id])
        return {"id": dish_id, "zh": dish["zh"], "en": dish["en"], "category": recipe["dish_category"],
                "tainan": bool(recipe.get("tainan")), "kcal": self.dish_nutrition[dish_id]["serving"]["kcal"],
                "recipes": len(self.dish_members[dish_id]), "minutes": minutes[len(minutes) // 2],
                "photo": f"/photos/{recipe['id']}.jpg", "recipe": recipe["id"], "first": recipe["id"]}

    def dish_list(self) -> list[dict]:
        return [self.dish_card(dish_id) for dish_id in self.dishes]

    def dish(self, dish_id: str) -> dict:
        """A dish page: the dish, its serving as sold (TFDA), and every recipe for it."""
        return {**self.dish_card(dish_id), "names": self.dishes[dish_id].get("names", []),
                "serving": self.dish_nutrition[dish_id],
                "recipe_list": [self.card(i) for i in self.dish_members[dish_id]]}

    # ---------------------------------------------------------------- models

    def model(self, key: str):
        with self._lock:
            if key not in self._models:
                import torch
                from transformers import AutoProcessor, ChineseCLIPModel, ChineseCLIPProcessor, CLIPModel
                spec = MODELS[key]
                if key == "cnclip":
                    model = ChineseCLIPModel.from_pretrained(spec["name"], revision=spec["revision"], use_safetensors=False)
                    processor = ChineseCLIPProcessor.from_pretrained(spec["name"], revision=spec["revision"])
                else:
                    model = CLIPModel.from_pretrained(spec["name"], revision=spec["revision"], use_safetensors=False)
                    processor = AutoProcessor.from_pretrained(spec["name"], revision=spec["revision"])
                device = "mps" if torch.backends.mps.is_available() else "cpu"
                self._models[key] = (model.eval().to(device), processor, device)
            return self._models[key]

    @staticmethod
    def _unwrap(output):
        if hasattr(output, "norm"):
            return output
        for name in ("image_embeds", "text_embeds", "pooler_output"):
            if getattr(output, name, None) is not None:
                return getattr(output, name)
        raise TypeError(type(output))

    def encode_text(self, key: str, text: str) -> np.ndarray:
        import torch
        model, processor, device = self.model(key)
        with self._lock, torch.no_grad():
            inputs = processor(text=[text], padding=True, truncation=True, max_length=MODELS[key]["max_length"], return_tensors="pt").to(device)
            vector = self._unwrap(model.get_text_features(**inputs))
            vector = vector / vector.norm(dim=-1, keepdim=True)
        return vector[0].cpu().float().numpy()

    def encode_image(self, key: str, data: bytes) -> np.ndarray:
        import torch
        from PIL import Image, ImageOps
        image = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
        image.thumbnail((512, 512))
        model, processor, device = self.model(key)
        with self._lock, torch.no_grad():
            inputs = processor(images=[image], return_tensors="pt").to(device)
            vector = self._unwrap(model.get_image_features(**inputs))
            vector = vector / vector.norm(dim=-1, keepdim=True)
        return vector[0].cpu().float().numpy()

    # ---------------------------------------------------------------- search

    def search(self, *, text: str = "", image: bytes | None = None, photo_of: str | None = None,
               model: str = DEFAULT_MODEL, text_weight: float = 0.5, text_photo_share: float = 0.5,
               filters: dict | None = None, ignore: list[str] | None = None, group_by_dish: bool = False,
               exclude_dish_of_photo: bool = False, k: int = 24, photo_text_share: float = 0.2,
               use_structure: bool = True) -> dict:
        """text_weight: share of the text side when both text and a photo are given.
        text_photo_share: for the text side, how much comes from recipe photos (cross-modal) vs recipe texts.
        photo_text_share: for the photo side, how much comes from recipe texts (cross-modal) vs recipe photos.
        use_structure: False turns off the ingredient boost and the limits read from the sentence (for evaluation)."""
        filters = dict(filters or {})
        ignore = set(ignore or [])
        n = len(self.recipes)
        text = (text or "").strip()
        parsed = parse_query(text, self.ingredient_names) if text else None
        # "auto": English text is read by OpenAI CLIP and Chinese text and photos by Chinese-CLIP, which is what
        # the evaluation found best for each. The two sides are mixed as z-scores, so they may come from
        # different models.
        text_model = photo_model = model
        if model == "auto":
            text_model = "clip" if parsed and re.fullmatch(r"[\x00-\x7f]+", parsed.clip_text) else "cnclip"
            photo_model = "cnclip"
        tvec, pvec = self.vectors[text_model], self.vectors[photo_model]

        components: dict[str, np.ndarray] = {}  # raw cosines, for the explanations
        text_side = photo_side = None
        if parsed and parsed.clip_text:
            q = self.encode_text(text_model, parsed.clip_text)
            components["text→photo"] = tvec["image"] @ q
            components["text→recipe"] = tvec["text"] @ q
            text_side = text_photo_share * zscore(components["text→photo"]) + (1 - text_photo_share) * zscore(components["text→recipe"])

        query_index = self.index.get(photo_of) if photo_of else None
        image_vector = None
        if image:
            image_vector = self.encode_image(photo_model, image)
        elif query_index is not None:
            image_vector = pvec["image"][query_index]
        if image_vector is not None:
            components["photo→photo"] = pvec["image"] @ image_vector
            components["photo→recipe"] = pvec["text"] @ image_vector
            photo_side = (1 - photo_text_share) * zscore(components["photo→photo"]) + photo_text_share * zscore(components["photo→recipe"])

        if text_side is None and photo_side is None:
            score = np.zeros(n)
        elif photo_side is None:
            score = text_side
        elif text_side is None:
            score = photo_side
        else:
            score = text_weight * text_side + (1 - text_weight) * photo_side

        # ingredient boost from the query
        boost_terms = []
        if parsed and not use_structure:
            ignore |= {chip["key"] for chip in parsed.chips(self.name)}
        if parsed:
            boost_terms = [("group", g) for g in parsed.groups if f"group:{g}" not in ignore] + \
                          [("ing", name) for name in parsed.ingredients if f"ing:{name}" not in ignore]
        matched_terms: list[list[dict]] = [[] for _ in range(n)]
        if boost_terms:
            for i, meta in enumerate(self.meta):
                for kind, term in boost_terms:
                    if kind == "group" and term in meta["groups"]:
                        matched_terms[i].append({"group": term, "names": [self.name(x) for x in dict.fromkeys(meta["groups"][term])]})
                    elif kind == "ing" and term in meta["names"]:
                        matched_terms[i].append({"group": None, "names": [self.name(term)]})
            fraction = np.array([len(m) / len(boost_terms) for m in matched_terms])
            score = score + INGREDIENT_BOOST * fraction

        # limits: from the sentence (unless the chip was removed), overridden by the form
        limits = {}
        if parsed:
            for key in ("max_minutes", "people", "max_kcal", "min_protein", "seafood", "category"):
                value = getattr(parsed, key)
                if value and key not in ignore:
                    limits[key] = value
            excludes = [w for w in parsed.exclude if f"exclude:{w}" not in ignore]
        else:
            excludes = []
        for key, value in filters.items():
            if key == "exclude":
                excludes += [w for w in value if w]
            elif key == "include":
                continue
            elif value not in (None, "", False):
                limits[key] = value
        includes = [w for w in filters.get("include", []) if w]

        candidates = []
        for i in range(n):
            if query_index is not None and i == query_index:
                continue
            if exclude_dish_of_photo and query_index is not None and self.recipes[i]["dish"] == self.recipes[query_index]["dish"]:
                continue
            ok, met = self.passes(i, limits, excludes, includes)
            if ok:
                candidates.append((float(score[i]), i, met))
        candidates.sort(reverse=True)
        total_matches = len(candidates)
        dish_counts: dict[str, int] = {}
        for _, i, _ in candidates:
            dish_counts[self.recipes[i]["dish"]] = dish_counts.get(self.recipes[i]["dish"], 0) + 1
        if group_by_dish:
            seen, grouped = set(), []
            for item in candidates:
                dish = self.recipes[item[1]]["dish"]
                if dish not in seen:
                    seen.add(dish)
                    grouped.append(item)
            candidates = grouped

        percentiles = {name: percentile_rank(values) for name, values in components.items()}
        results = []
        for rank, (value, i, met) in enumerate(candidates[:k], 1):
            signals = {name: {"cosine": round(float(components[name][i]), 3), "percentile": round(float(percentiles[name][i]), 3)}
                       for name in components}
            results.append({**self.card(i), "rank": rank, "score": round(value, 3), "signals": signals,
                            "dish_matches": dish_counts[self.recipes[i]["dish"]],
                            "reasons": self.reasons(signals, matched_terms[i], met)})

        answer = {
            "model": model, "models_used": {"text": MODELS[text_model]["label"] if text_side is not None else None,
                                             "photo": MODELS[photo_model]["label"] if photo_side is not None else None},
            "results": results, "total_matches": total_matches, "total_dishes": len(dish_counts),
            "parsed": {"clip_text": parsed.clip_text, "chips": parsed.chips(self.name)} if parsed else None,
            "ignored": sorted(ignore), "limits": limits, "excludes": excludes,
            "mode": "hybrid" if text_side is not None and photo_side is not None else "text" if text_side is not None else "photo" if photo_side is not None else "browse",
        }
        if image_vector is not None:
            answer["dish_guess"] = self.guess_dish(photo_model, image_vector, components["photo→photo"], query_index)
        if query_index is not None:
            answer["query_photo"] = self.card(query_index)
        return answer

    def passes(self, i: int, limits: dict, excludes: list[str], includes: list[str]) -> tuple[bool, list[dict]]:
        """Whether recipe i meets every limit, and which ones it met (for the explanation)."""
        recipe, meta = self.recipes[i], self.meta[i]
        serving = meta["serving"]
        met = []
        if (m := limits.get("max_minutes")):
            minutes = recipe["time"]["total_minutes"]
            if minutes > int(m):
                return False, []
            met.append({"type": "max_minutes", "value": int(m), "actual": minutes})
        if (p := limits.get("people")):
            servings = (recipe.get("servings") or {}).get("value")
            if servings is None or servings < int(p):
                return False, []
            met.append({"type": "people", "value": int(p), "actual": servings})
        if (c := limits.get("max_kcal")):
            if serving["kcal"] > int(c):
                return False, []
            met.append({"type": "max_kcal", "value": int(c), "actual": serving["kcal"]})
        if (pr := limits.get("min_protein")):
            if serving["protein"] < int(pr):
                return False, []
            met.append({"type": "min_protein", "value": int(pr), "actual": serving["protein"]})
        if limits.get("seafood"):
            found = [x for x in dict.fromkeys(meta["groups"].get("seafood", [])) if x not in FISH_SEASONINGS]
            if not found:
                return False, []
            met.append({"type": "seafood", "value": True, "actual": [self.name(x) for x in found]})
        if (cat := limits.get("category")):
            if recipe["dish_category"] != cat:
                return False, []
            met.append({"type": "category", "value": cat})
        if any(self.has_word(i, word) for word in excludes):
            return False, []
        if excludes:
            met.append({"type": "exclude", "value": excludes})
        if not all(self.has_word(i, word) for word in includes):
            return False, []
        if includes:
            met.append({"type": "include", "value": includes})
        return True, met

    @staticmethod
    def reasons(signals: dict, matched: list[dict], met: list[dict]) -> list[dict]:
        """Why a recipe was found, as data; the page words it in the reader's language."""
        out = []
        for name, value in signals.items():
            top = 1 - value["percentile"]
            if top <= 0.10:
                out.append({"kind": "similarity", "signal": name, "cosine": value["cosine"], "top": round(max(top, 0.01), 3)})
        if matched:
            out.append({"kind": "ingredient", "matches": matched})
        for line in met:
            out.append({"kind": "condition", **line})
        return out

    def guess_dish(self, model: str, image_vector: np.ndarray, photo_sims: np.ndarray, skip: int | None) -> list[dict]:
        """Two views of "what dish is this": zero-shot against the 52 dish names, and a vote of the 10 most similar
        photos in the collection (k-nearest neighbours)."""
        vec = self.vectors[model]
        logits = 100 * (vec["dish_text"] @ image_vector)
        prob = np.exp(logits - logits.max())
        prob /= prob.sum()
        order = [j for j in photo_sims.argsort()[::-1] if j != skip][:10]
        votes: dict[str, float] = {}
        for j in order:
            dish = self.recipes[j]["dish"]
            votes[dish] = votes.get(dish, 0) + float(photo_sims[j])
        vote_total = sum(votes.values()) or 1
        dish_ids = vec["dish_ids"]
        combined = {}
        for idx in prob.argsort()[::-1][:5]:
            combined[dish_ids[idx]] = {"zero_shot": float(prob[idx])}
        for dish, value in votes.items():
            combined.setdefault(dish, {})["neighbours"] = value / vote_total
        out = []
        for dish, parts in combined.items():
            zs, nb = parts.get("zero_shot", 0.0), parts.get("neighbours", 0.0)
            out.append({"dish": dish, "zh": self.dishes[dish]["zh"], "en": self.dishes[dish]["en"],
                        "zero_shot": round(zs, 3), "neighbours": round(nb, 3), "score": round((zs + nb) / 2, 3)})
        out.sort(key=lambda d: -d["score"])
        return out[:3]

    # ---------------------------------------------------------------- bonus 3: what can I cook with what I have

    PANTRY = {"鹽", "糖", "醬油", "食用油", "米酒", "白胡椒粉", "胡椒粉", "太白粉", "水", "香油", "烏醋", "醋", "味精", "雞粉", "冰糖", "豬油"}

    # Not what someone means who says they have pork, shrimp, fish, eggs, tofu or rice: offal, dried, cured and
    # processed versions. They only count when named themselves.
    NOT_THE_PLAIN_ONE = {"大腸", "豬皮", "肥豬肉", "豬腳", "清燉豬腳", "蝦米", "蝦皮", "櫻花蝦", "金鉤蝦", "蝦泥", "柴魚片", "柴魚精",
                         "鰹魚粉", "魚漿", "魚鬆", "魚露", "魷魚肉", "扁魚干", "扁魚酥", "小魚乾", "吻仔魚", "鮪魚", "魚香肉燥", "鹹蛋", "鹹蛋黃",
                         "滷蛋", "皮蛋", "臭豆腐", "大塊臭豆腐", "豆腐乳", "豆花", "豆干", "豆腐", "糯米粉", "糯米醋", "糯米腸", "玉米粉", "地瓜粉", "在來米粉"}
    COOKS_INTO = {"白米": "白飯", "糯米": "糯米飯"}

    def covers(self, have: str, name: str) -> bool:
        """Can this thing in the fridge be used where the recipe says `name`?"""
        if have == name or self.COOKS_INTO.get(have) == name:
            return True
        if name in self.NOT_THE_PLAIN_ONE or have in self.NOT_THE_PLAIN_ONE or name.endswith("湯"):
            return have.isascii() and have.lower() == self.en_of.get(name, "").lower()
        if any(have in words or have.lower() in words for g, (words, _) in GROUPS.items() if name in self.by_group.get(g, ())):
            return True
        if have.isascii():  # the English name's last word is what it is: "ground pork" is pork
            return bool(re.search(rf"(^|\s){re.escape(have.lower())}(e?s)?$", self.en_of.get(name, "").lower()))
        return (have in name and len(name) - len(have) <= 1) or (name in have and len(name) > 1 and len(have) - len(name) <= 1)

    def fridge(self, have: list[str], k: int = 24) -> dict:
        have = [h.strip() for h in have if h.strip()]
        results = []
        for i, recipe in enumerate(self.recipes):
            # aromatics (蔥, 蒜, 薑, 辣椒) are left out: nice to have, but no reason to rule a dish out
            needed = [line for line in recipe["ingredients"]
                      if line["role"] in ("main", "coating") and line["name"] not in self.PANTRY and line["name"] not in AROMATICS]
            if not needed:
                continue
            got, missing = [], []
            for line in needed:
                name = line["name"]
                if any(self.covers(h, name) for h in have):
                    got.append(name)
                else:
                    missing.append(name)
            if not got:
                continue
            share = len(got) / len(needed)
            results.append((share + 0.1 * len(got), -len(missing), -i, got, missing))
        results.sort(reverse=True)
        out, seen = [], set()
        for _, _, minus_i, got, missing in results:
            i = -minus_i
            got, missing = list(dict.fromkeys(got)), list(dict.fromkeys(missing))
            share = len(got) / (len(got) + len(missing))
            dish = self.recipes[i]["dish"]
            if dish in seen:
                continue  # one recipe per dish keeps the list varied
            seen.add(dish)
            out.append({**self.card(i), "have": [self.name(x) for x in got], "missing": [self.name(x) for x in missing],
                        "share": round(share, 2)})
            if len(out) >= k:
                break
        return {"results": out, "have": have}
