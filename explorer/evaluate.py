#!/usr/bin/env python3
"""How good is the search? Learning outcome 8: evaluating a multimodal retrieval system.

1. Text search: the labelled queries in eval_queries.json (descriptions that avoid the dish name), for each model
   and each way of scoring: recipe photos only (cross-modal), recipe texts only, both, and both plus the
   structured data (ingredient boost and limits read from the sentence). BM25 is the baseline without a model, on
   its own and added to the site's score.
   Also the queries asking for a taste or texture (eval_taste_queries.json), with and without the taste tags.
2. Photo search: leave-one-out. Every recipe photo is the query, the other 334 recipes are searched, and recipes
   of the same dish are the relevant ones (photos of dishes with a single recipe are skipped). Photo→photo only,
   photo→recipe text only, and the 80/20 mix the site uses.
3. Hybrid search: each Chinese description with each photo of a dish it describes, the photo's own recipe left out.
   Text only, photo only, and both with more or less weight on the text. Averaged per description first, so a
   dish with many photos doesn't count more.
4. "What dish is this photo": top-1 accuracy of zero-shot classification over the 74 dish names, the vote of the
   10 nearest photos, and their average (what the page shows).

Metrics, over the full ranking of 447 recipes: Hit@1 (the first result is relevant), P@5 (share of the top 5
that is relevant), MRR (1 / rank of the first relevant result) and nDCG@10 (binary gains).

Run from the repository root: dataset/.venv/bin/python -m explorer.evaluate
Writes explorer/eval_results.md and eval_results.json.
"""
from __future__ import annotations

import json
import math
import pathlib
import re
import statistics
from collections import Counter

import numpy as np

from .engine import MODELS, Engine, singular, zscore

HERE = pathlib.Path(__file__).resolve().parent
BM25_WEIGHT = 0.25  # of its z-scores, added to the site's score; 0.5 and 1 do worse


def metrics(ranked_dishes: list[str], relevant: set[str]) -> dict:
    gains = [1.0 if dish in relevant else 0.0 for dish in ranked_dishes]
    first = next((i for i, g in enumerate(gains) if g), None)
    total_relevant = int(sum(gains))
    dcg = sum(g / math.log2(i + 2) for i, g in enumerate(gains[:10]))
    ideal = sum(1 / math.log2(i + 2) for i in range(min(10, total_relevant)))
    return {
        "hit@1": gains[0],
        "p@5": sum(gains[:5]) / 5,
        "mrr": 0.0 if first is None else 1 / (first + 1),
        "ndcg@10": dcg / ideal if ideal else 0.0,
    }


def mean(rows: list[dict]) -> dict:
    return {key: statistics.fmean(row[key] for row in rows) for key in rows[0]}


def table(title: str, rows: list[tuple[str, dict, int]]) -> str:
    out = [f"### {title}", "", "| Setting | n | Hit@1 | P@5 | MRR | nDCG@10 |", "| --- | --- | --- | --- | --- | --- |"]
    best = {key: max(r[1][key] for r in rows) for key in rows[0][1]}
    for name, values, n in rows:
        cells = [f"**{values[k]:.3f}**" if values[k] == best[k] else f"{values[k]:.3f}" for k in ("hit@1", "p@5", "mrr", "ndcg@10")]
        out.append(f"| {name} | {n} | " + " | ".join(cells) + " |")
    return "\n".join(out) + "\n"


def words(text: str) -> list[str]:
    """What BM25 counts: English words, and pairs of neighbouring characters in Chinese, which has no spaces."""
    out = [singular(word) for word in re.findall(r"[a-z]+", text.lower())]
    for run in re.findall(r"[\u4e00-\u9fff]+", text):
        out += [run[i:i + 2] for i in range(max(len(run) - 1, 1))]
    return out


class BM25:
    """Keyword search, the baseline: a recipe scores by the words it shares with the query, rare ones more."""

    def __init__(self, documents: list[str], k1: float = 1.2, b: float = 0.75) -> None:
        self.counts = [Counter(words(document)) for document in documents]
        self.found_in = Counter(word for count in self.counts for word in count)
        lengths = np.array([count.total() for count in self.counts])
        self.k1, self.norm = k1, k1 * (1 - b + b * lengths / lengths.mean())

    def scores(self, query: str) -> np.ndarray:
        total = np.zeros(len(self.counts))
        for word in set(words(query)) & self.found_in.keys():
            n = self.found_in[word]
            tf = np.array([count[word] for count in self.counts])
            total += math.log(1 + (len(self.counts) - n + 0.5) / (n + 0.5)) * tf * (self.k1 + 1) / (tf + self.norm)
        return total


def main() -> None:
    engine = Engine()
    queries = json.loads((HERE / "eval_queries.json").read_text(encoding="utf-8"))["queries"]
    dish_of = [r["dish"] for r in engine.recipes]
    n = len(engine.recipes)
    report = ["# Search evaluation", "",
              f"{len(engine.recipes)} recipes, {len(engine.dishes)} dishes. Run `dataset/.venv/bin/python -m explorer.evaluate`.", ""]
    results: dict = {}

    # ------------------------------------------------------------------ 1. text search
    settings = [
        ("text → recipe photos only", dict(text_photo_share=1.0, use_structure=False)),
        ("text → recipe texts only", dict(text_photo_share=0.0, use_structure=False)),
        ("text → photos + texts (50/50)", dict(text_photo_share=0.5, use_structure=False)),
        ("photos + texts + structured data (site)", dict(text_photo_share=0.5, use_structure=True)),
    ]
    # the recipes are in Chinese; in English there are only the names of the dish and its ingredients
    keywords = {
        "zh": ("title, ingredients and steps", BM25([" ".join([
            r["title"], r["dish_zh"], *(f"{line['raw']} {line['name']}" for line in r["ingredients"]), *r["steps"]]) for r in engine.recipes])),
        "en": ("dish and ingredient names", BM25([" ".join([
            r["dish_en"], *(line["en"] or "" for line in r["ingredients"])]) for r in engine.recipes])),
    }
    for lang in ("zh", "en"):
        subset = [q for q in queries if q["lang"] == lang]
        fields, bm25 = keywords[lang]
        rows = [(f"Keyword baseline · BM25 over {fields}", mean([
            metrics([dish_of[i] for i in np.argsort(-bm25.scores(query["q"]), kind="stable")], set(query["dishes"]))
            for query in subset]), len(subset))]
        results[f"text/{lang}/bm25"] = rows[0][1]
        for model in MODELS:
            for name, kwargs in settings:
                per_query = []
                for query in subset:
                    answer = engine.search(text=query["q"], model=model, k=n, **kwargs)
                    ranked = [r["dish"] for r in answer["results"]]
                    per_query.append(metrics(ranked, set(query["dishes"])))
                values = mean(per_query)
                rows.append((f"{MODELS[model]['label']} · {name}", values, len(subset)))
                results[f"text/{lang}/{model}/{name}"] = values
        per_query, with_bm25 = [], []
        for query in subset:
            answer = engine.search(text=query["q"], model="auto", k=n)
            per_query.append(metrics([r["dish"] for r in answer["results"]], set(query["dishes"])))
            keyword = zscore(bm25.scores(query["q"]))
            both = sorted(answer["results"], key=lambda r: -(r["score"] + BM25_WEIGHT * keyword[engine.index[r["id"]]]))
            with_bm25.append(metrics([r["dish"] for r in both], set(query["dishes"])))
        rows.append(("**Auto (site default)** · photos + texts + structured data", mean(per_query), len(subset)))
        results[f"text/{lang}/auto"] = rows[-1][1]
        rows.append((f"Auto + {BM25_WEIGHT} × BM25", mean(with_bm25), len(subset)))
        results[f"text/{lang}/auto+bm25"] = rows[-1][1]
        report.append(table(f"Text search, {'Chinese' if lang == 'zh' else 'English'} descriptions", rows))

    # ------------------------------------------------------------------ 1b. taste and texture words
    taste_queries = json.loads((HERE / "eval_taste_queries.json").read_text(encoding="utf-8"))["queries"]
    rows = []
    for name, off in (("site without the taste tags", True), ("site (taste tags from dataset/taste.json)", False)):
        per_query = []
        for query in taste_queries:
            ignore = [f"taste:{tag}" for tag in engine.parse(query["q"]).tastes] if off else []
            per_query.append(metrics([r["dish"] for r in engine.search(text=query["q"], k=n, ignore=ignore)["results"]], set(query["dishes"])))
        rows.append((f"Auto · {name}", mean(per_query), len(taste_queries)))
        results[f"taste/{'without' if off else 'with'}"] = rows[-1][1]
    report.append(table("Taste and texture queries (酥脆的炸物, a sweet cold drink…)", rows))

    # ------------------------------------------------------------------ 2. photo search (leave-one-out)
    counts = {dish: dish_of.count(dish) for dish in set(dish_of)}
    photo_settings = [
        ("photo → recipe photos only", 0.0),
        ("photo → recipe texts only", 1.0),
        ("photo → photos + texts (80/20, site)", 0.2),
    ]
    rows = []
    for model in MODELS:
        for name, share in photo_settings:
            per_query = []
            for i, recipe in enumerate(engine.recipes):
                if counts[recipe["dish"]] < 2:
                    continue
                answer = engine.search(photo_of=recipe["id"], model=model, k=n, photo_text_share=share)
                per_query.append(metrics([r["dish"] for r in answer["results"]], {recipe["dish"]}))
            values = mean(per_query)
            rows.append((f"{MODELS[model]['label']} · {name}", values, len(per_query)))
            results[f"photo/{model}/{name}"] = values
    report.append(table("Photo search, leave-one-out (relevant = other recipes of the same dish)", rows))

    # ------------------------------------------------------------------ 3. hybrid search
    pairs = []  # per Chinese description, the photos that go with it
    for query in queries:
        photos = [engine.recipes[i]["id"] for dish in query["dishes"] for i in engine.dish_members[dish]]
        if query["lang"] == "zh" and len(photos) > 1:  # with one photo, nothing relevant is left to find
            pairs.append((query, photos))
    hybrid_settings = [
        ("text only", lambda text, photo: engine.search(text=text, k=n)),
        ("photo only", lambda text, photo: engine.search(photo_of=photo, k=n)),
        *((f"text + photo, {weight:.0%} text{' (site)' if weight == 0.5 else ''}",
           lambda text, photo, weight=weight: engine.search(text=text, photo_of=photo, text_weight=weight, k=n)) for weight in (0.25, 0.5, 0.75)),
    ]
    rows = []
    for name, search in hybrid_settings:
        per_query = [mean([
            metrics([r["dish"] for r in search(query["q"], photo)["results"] if r["id"] != photo], set(query["dishes"]))
            for photo in photos]) for query, photos in pairs]
        rows.append((name, mean(per_query), sum(len(photos) for _, photos in pairs)))
        results[f"hybrid/{name}"] = rows[-1][1]
    report.append(table(f"Hybrid search, {len(pairs)} Chinese descriptions, each with the photos of its dish", rows))

    # ------------------------------------------------------------------ 4. what dish is this photo
    report += ["### Photo → dish name (top-1 accuracy over 74 dishes, leave-one-out)", "",
               "| Model | Zero-shot (dish names) | 10 nearest photos | Average (site) |", "| --- | --- | --- | --- |"]
    for model in MODELS:
        vec = engine.vectors[model]
        hits = {"zero_shot": 0, "neighbours": 0, "score": 0}
        for i in range(n):
            sims = vec["image"] @ vec["image"][i]
            guesses = engine.guess_dish(model, vec["image"][i], sims, i)
            truth = dish_of[i]
            hits["score"] += guesses[0]["dish"] == truth
            # the guess list is sorted by the average, so read each view on its own
            zero_shot = vec["dish_ids"][int(np.argmax(vec["dish_text"] @ vec["image"][i]))]
            hits["zero_shot"] += zero_shot == truth
            votes: dict[str, float] = {}
            for j in [j for j in sims.argsort()[::-1] if j != i][:10]:
                votes[dish_of[j]] = votes.get(dish_of[j], 0) + float(sims[j])
            hits["neighbours"] += max(votes, key=votes.get) == truth
        values = {key: value / n for key, value in hits.items()}
        results[f"dish/{model}"] = values
        report.append(f"| {MODELS[model]['label']} | {values['zero_shot']:.3f} | {values['neighbours']:.3f} | {values['score']:.3f} |")
    report.append("")
    report.append("Dishes with a single recipe can never be found by the nearest-photo vote, which counts against it.")

    (HERE / "eval_results.md").write_text("\n".join(report) + "\n", encoding="utf-8", newline="\n")
    (HERE / "eval_results.json").write_text(json.dumps(results, indent=1), encoding="utf-8", newline="\n")
    print("\n".join(report))


if __name__ == "__main__":
    main()
