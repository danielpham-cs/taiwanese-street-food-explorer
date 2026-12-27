#!/usr/bin/env python3
"""Numbers for the report on the dataset: recipes and photos per dish, ingredients and steps per recipe,
and which fields are filled in. Run: python3 dataset/scripts/stats.py"""
import collections
import json
import pathlib
import statistics

ROOT = pathlib.Path(__file__).resolve().parent.parent


def main() -> None:
    recipes = json.loads((ROOT / "recipes.json").read_text(encoding="utf-8"))
    dishes = json.loads((ROOT / "dishes.json").read_text(encoding="utf-8"))["dishes"]
    per_dish = collections.Counter(recipe["dish"] for recipe in recipes)
    photos = sum(1 for recipe in recipes if recipe["image"] and (ROOT / recipe["image"]).exists())

    print(f"recipes: {len(recipes)}  dishes covered: {len(per_dish)}/{len(dishes)}  photos: {photos}")
    counts = [per_dish.get(dish["id"], 0) for dish in dishes]
    print(f"recipes per dish: min {min(counts)}  median {statistics.median(counts)}  max {max(counts)}")
    for field in ("ingredients", "steps"):
        sizes = [len(recipe[field]) for recipe in recipes]
        print(f"{field} per recipe: min {min(sizes)}  median {statistics.median(sizes)}  max {max(sizes)}")
    for field in ("servings", "total_time", "cuisine", "category", "keywords", "description"):
        print(f"{field:<12} filled in {sum(1 for recipe in recipes if recipe.get(field))}/{len(recipes)}")
    few = [f"{dish['zh']} ({per_dish.get(dish['id'], 0)})" for dish in dishes if per_dish.get(dish["id"], 0) < 3]
    print("dishes with fewer than 3 recipes:", ", ".join(few) or "none")


if __name__ == "__main__":
    main()
