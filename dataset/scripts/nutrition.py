#!/usr/bin/env python3
"""Part 5, nutrition and calorie estimation for every recipe, from the TFDA food composition database.

Each ingredient line with grams (part 2) is counted as a TFDA food: by exact TFDA name or alias, else through
dataset/ingredient_tfda.json. Its nutrients are the food's per-100 g values times the grams. The recipe's total
is divided by its estimated servings to give a serving. A recipe for the topping only (滷肉飯's braised pork) gets
the rice or noodles of the dish as sold added to each serving. Deep-frying oil (a line of more than 150 g of oil)
is counted at 10%, roughly what the food absorbs.

Every recipe keeps its coverage: the share of its ingredient grams (water and tools left out) that could be
counted. Lines with no amount (少許, 適量) are listed but add nothing; they are mostly seasonings.

Also writes the dish's own serving as sold (dataset/source/dish-nutrition.json), which is the steadier number when a recipe's servings or coverage are missing.

Writes dataset/processed/nutrition.json. Run: python3 dataset/scripts/nutrition.py
"""
import json
import pathlib
import statistics
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
TFDA = ROOT / "source/tfda-foods.json"
DISH_NUTRITION = ROOT / "source/dish-nutrition.json"
MAPPING = ROOT / "ingredient_tfda.json"
OUT = ROOT / "processed/nutrition.json"

NUTRIENTS = {"kcal": "kcal", "protein": "protein", "fat": "fat", "carbs": "carbs", "fiber": "fiber", "sodium_mg": "sodium_mg"}
OILS = {"食用油", "豬油"}
FRYING_OIL_GRAMS = 150
FRYING_OIL_ABSORBED = 0.10


def rounded(values: dict, digits: int = 1) -> dict:
    return {key: round(value) if key in ("kcal", "sodium_mg") else round(value, digits) for key, value in values.items()}


def as_sold(items: list[dict]) -> dict:
    """Nutrients of items of a serving as sold (dish-nutrition.json), added up."""
    values = {key: sum(item[key] for item in items) for key in ("protein", "fat", "carbs", "fiber")}
    return {"kcal": sum(item["calories"] for item in items), **values,
            "sodium_mg": sum(item["micros"].get("sodium_mg", 0) for item in items)}


def listed(items: list[dict]) -> list[dict]:
    return [{"name": item["name"], "tfda": item["tfdaName"], "grams": item["grams"], "kcal": item["calories"]} for item in items]


def main() -> int:
    tfda = json.loads(TFDA.read_text(encoding="utf-8"))
    by_name: dict[str, dict] = {}
    for food in tfda:
        by_name.setdefault(food["name"], food)
    for food in tfda:
        for alias in food.get("aliases", []):
            by_name.setdefault(alias, food)
    mapping = json.loads(MAPPING.read_text(encoding="utf-8"))
    zero = set(mapping["zero"])

    resolved: dict[str, tuple[dict, float]] = {}
    errors = []
    for name, target in mapping["map"].items():
        food_name, factor = (target, 1.0) if isinstance(target, str) else target
        food = by_name.get(food_name)
        if food is None:
            errors.append(f"{name} → {food_name}: no such TFDA food")
            continue
        resolved[name] = (food, factor)
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1

    def lookup(name: str):
        if name in zero:
            return "zero"
        if name in resolved:
            return resolved[name]
        if name in by_name:
            return by_name[name], 1.0
        return None

    recipes = json.loads((ROOT / "processed/recipes.json").read_text(encoding="utf-8"))
    sold = {dish["id"]: dish["items"] for dish in json.loads(DISH_NUTRITION.read_text(encoding="utf-8"))["dishes"]}
    out_recipes = {}
    coverages, unmatched_grams = [], {}
    for recipe in recipes:
        total = dict.fromkeys(NUTRIENTS, 0.0)
        items, counted_grams, food_grams = [], 0.0, 0.0
        for line in recipe["ingredients"]:
            grams = line["grams"]
            found = lookup(line["name"])
            if found == "zero":
                continue
            if grams:
                food_grams += grams
            if found is None:
                if grams:
                    unmatched_grams[line["name"]] = unmatched_grams.get(line["name"], 0) + grams
                items.append({"name": line["name"], "raw": line["raw"], "grams": grams, "tfda": None})
                continue
            food, factor = found
            if not grams:
                items.append({"name": line["name"], "raw": line["raw"], "grams": None, "tfda": food["name"], "tfda_id": food["id"], "note": {"kind": "no_amount"}})
                continue
            counted = grams * factor
            note = None
            if line["name"] in OILS and grams > FRYING_OIL_GRAMS:
                counted = grams * FRYING_OIL_ABSORBED
                note = {"kind": "frying_oil", "share": FRYING_OIL_ABSORBED}
            elif factor != 1.0:
                note = {"kind": "factor", "share": factor}
            counted_grams += grams
            values = {key: (food.get(field) or 0) * counted / 100 for key, field in NUTRIENTS.items()}
            for key in total:
                total[key] += values[key]
            item = {"name": line["name"], "raw": line["raw"], "grams": grams, "tfda": food["name"], "tfda_id": food["id"],
                    **rounded(values)}
            if note:
                item["note"] = note
            items.append(item)
        coverage = counted_grams / food_grams if food_grams else 0.0
        coverages.append(coverage)
        info = recipe.get("servings") or {}
        servings = info.get("value")
        added = [item for item in sold[recipe["dish"]] if item["name"] in info.get("left_out", [])]
        staple = as_sold(added)
        out_recipes[recipe["id"]] = {
            "total": rounded(total),
            "servings": servings,
            "per_serving": rounded({key: value / servings + staple[key] for key, value in total.items()}) if servings else None,
            "added": listed(added),
            "coverage": round(coverage, 3),
            "items": items,
        }

    dishes = {dish: {"serving": rounded(as_sold(items)), "grams": sum(item["grams"] for item in items), "items": listed(items)}
              for dish, items in sold.items()}

    OUT.write_text(json.dumps({
        "about": "Per recipe: TFDA nutrition of its ingredients (total, per estimated serving, coverage by grams). "
                 "Per dish: one serving as sold. Built by dataset/scripts/nutrition.py.",
        "recipes": out_recipes, "dishes": dishes,
    }, ensure_ascii=False, indent=1), encoding="utf-8", newline="\n")

    with_serving = [r for r in out_recipes.values() if r["per_serving"]]
    print(f"{len(out_recipes)} recipes; coverage by grams median {statistics.median(coverages):.2f}, "
          f"≥0.8 for {sum(c >= 0.8 for c in coverages)}; per-serving values for {len(with_serving)}")
    print("kcal per serving median", statistics.median(r["per_serving"]["kcal"] for r in with_serving))
    print("Largest uncounted ingredients:", ", ".join(f"{n} {int(g)} g" for n, g in sorted(unmatched_grams.items(), key=lambda kv: -kv[1])[:15]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
