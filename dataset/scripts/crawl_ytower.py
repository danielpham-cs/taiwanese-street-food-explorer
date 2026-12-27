#!/usr/bin/env python3
"""Part 1, Recipe Dataset Construction: public recipes for each street food dish, from YTower (楊桃美食網).

Steps, each cached so a rerun fetches nothing twice:
  1. index   - the recipe sitemaps: every recipe's URL, title and main photo (27k recipes).
  2. select  - the recipes whose title is one of the dishes in dataset/dishes.json (at most --per-dish each).
  3. fetch   - each selected recipe page; its schema.org Recipe data (ingredients, steps, category, photo).
  4. images  - each recipe's photo.
  5. build   - dataset/recipes.json: one clean record per recipe, linked to its dish.

Polite crawling: robots.txt allows /recipe/ and /img/ (it disallows /api/, which is never used), one request a
second, a plain client name. Run: python3 dataset/scripts/crawl_ytower.py [--per-dish 8]
"""
import argparse
import html
import json
import pathlib
import re
import time
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW = ROOT / "raw"            # cached sitemaps and pages (not committed)
IMAGES = ROOT / "images"      # recipe photos (not committed)
SITE = "https://www.ytower.com.tw"
HEADERS = {"User-Agent": "recipe-dataset/1.0 (course project)"}
DELAY = 1.0
_last = 0.0


def get(url: str) -> bytes:
    global _last
    wait = DELAY - (time.time() - _last)
    if wait > 0:
        time.sleep(wait)
    _last = time.time()
    with urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=60) as response:
        return response.read()


def cached(path: pathlib.Path, url: str) -> bytes:
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(get(url))
    return path.read_bytes()


def index() -> list[dict]:
    """Every recipe in the sitemaps: url, title, photo."""
    sitemap = cached(RAW / "sitemap-index.xml", f"{SITE}/sitemap/sitemap-index.xml").decode()
    recipes = []
    for loc in re.findall(r"<loc>([^<]+/recipes-\d+\.xml)</loc>", sitemap):
        text = cached(RAW / pathlib.Path(loc).name, loc).decode()
        for url, image, title in re.findall(
            r"<loc>([^<]+)</loc>.*?<image:loc>([^<]+)</image:loc><image:title>([^<]*)</image:title>", text
        ):
            recipes.append({"url": url, "image": image, "title": html.unescape(title)})
    return recipes


def clean_title(title: str) -> str:
    """"蚵仔煎(5)" → "蚵仔煎": the site numbers versions of the same dish."""
    return re.sub(r"\s*[（(]\d+[)）]$", "", title).strip()


def select(recipes: list[dict], rules: dict, per_dish: int) -> dict[str, list[dict]]:
    """For each dish, the recipes whose title names it: exact titles first, then regional ones (台南…)."""
    chosen = {}
    taken = set()  # a recipe belongs to one dish only
    for dish in rules["dishes"]:
        hits = []
        for recipe in recipes:
            if recipe["url"] in taken or recipe["url"].rsplit("/", 1)[-1] in rules.get("drop", []):
                continue
            title = clean_title(recipe["title"])
            name = next((n for n in dish["names"] if title.endswith(n) and len(title) - len(n) <= 4), None)
            if not name or any(word in title for word in dish["exclude"] + rules["foreign"]):
                continue
            prefix = title[: len(title) - len(name)]
            rank = 0 if not prefix else 1 if prefix in ("台南", "台式", "傳統", "古早味", "南部", "北部", "台中") else 2
            hits.append((rank, dish["names"].index(name), recipe["url"], recipe))
        hits.sort(key=lambda hit: hit[:3])
        chosen[dish["id"]] = [hit[3] for hit in hits[:per_dish]]
        taken.update(recipe["url"] for recipe in chosen[dish["id"]])
    return chosen


def recipe_data(page: str) -> dict | None:
    """The schema.org Recipe block of a recipe page."""
    for block in re.findall(r'<script[^>]*application/ld\+json[^>]*>(.*?)</script>', page, re.S):
        try:
            data = json.loads(block)
        except json.JSONDecodeError:
            continue
        for item in data if isinstance(data, list) else [data]:
            if isinstance(item, dict) and item.get("@type") == "Recipe":
                return item
    return None


def page_path(url: str) -> pathlib.Path:
    return RAW / "recipes" / f"{url.rstrip('/').split('/')[-1]}.html"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--per-dish", type=int, default=8)
    args = parser.parse_args()

    rules = json.loads((ROOT / "dishes.json").read_text(encoding="utf-8"))
    recipes = index()
    print(f"index: {len(recipes)} recipes")
    chosen = select(recipes, rules, args.per_dish)
    total = sum(len(v) for v in chosen.values())
    print(f"select: {total} recipes for {sum(1 for v in chosen.values() if v)} of {len(chosen)} dishes")

    records = []
    for dish in rules["dishes"]:
        for recipe in chosen[dish["id"]]:
            page = cached(page_path(recipe["url"]), recipe["url"]).decode("utf-8", "replace")
            data = recipe_data(page)
            if not data:
                print(f"  no recipe data: {recipe['url']}")
                continue
            key = page_path(recipe["url"]).stem
            image_url = (data.get("image") or [recipe["image"]])[0]
            image = IMAGES / f"{key}{pathlib.Path(image_url).suffix or '.webp'}"
            try:
                cached(image, image_url)
            except Exception as error:  # a missing photo leaves the recipe without one
                print(f"  no photo: {image_url} ({error})")
                image = None
            steps = [step.get("text", "").strip() for step in data.get("recipeInstructions", []) if isinstance(step, dict)]
            records.append({
                "id": f"ytower-{key}",
                "dish": dish["id"],
                "title": html.unescape(data.get("name", recipe["title"])),
                "url": recipe["url"],
                "source": "楊桃美食網 YTower",
                "published": data.get("datePublished"),
                "cuisine": data.get("recipeCuisine"),
                "category": data.get("recipeCategory"),
                "keywords": data.get("keywords"),
                "description": html.unescape(data.get("description", "")),
                "ingredients": [html.unescape(line).strip() for line in data.get("recipeIngredient", [])],
                "steps": [html.unescape(step) for step in steps if step],
                "servings": data.get("recipeYield"),
                "total_time": data.get("totalTime"),
                "image": image.relative_to(ROOT).as_posix() if image else None,
                "image_url": image_url,
            })
        print(f"  {dish['id']:<26} {len(chosen[dish['id']])}")

    (ROOT / "recipes.json").write_text(json.dumps(records, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(f"build: {len(records)} recipes → dataset/recipes.json")


if __name__ == "__main__":
    main()
