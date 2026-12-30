# Taiwanese Street Food Explorer 台灣小吃探索

Final project for Biomedical Information Retrieval 2026: a multimodal search system that brings together text,
recipes, ingredients, dish photos and nutrition for Taiwanese street food, built on CLIP. The assignment is in
[docs/assignment.pdf](docs/assignment.pdf); the deadline is the week of 8 January 2027.

## Run it

```bash
python3 -m venv dataset/.venv
dataset/.venv/bin/pip install -r requirements.txt
dataset/.venv/bin/python -m uvicorn explorer.server:app --port 8000
```

Then open http://localhost:8000. The two CLIP models download once (about 1.4 GB).

Recipe photos are not in git. If `dataset/processed/images/` is missing, run `python3 dataset/scripts/crawl_ytower.py`
(about 10 minutes) and then `dataset/.venv/bin/python dataset/scripts/preprocess.py`.

## The assignment, part by part

| Part | Where |
| --- | --- |
| 1. Recipe dataset construction | 447 public recipes (YTower) for 74 dishes, desserts and drinks, each with photo, ingredients, steps and source URL, and sourced taste and texture tags: [dataset/](dataset/README.md) |
| 2. Text and image preprocessing | Ingredients parsed to grams, roles and English names (894 → 577 names), servings and time estimated, CLIP texts in both languages, photos normalised: `dataset/scripts/preprocess.py` |
| 3. CLIP-based representation | Photo and text vectors from OpenAI CLIP and Chinese-CLIP (both ViT-B/16): `dataset/scripts/embed.py`, `dataset/embeddings/` |
| 4. Multimodal retrieval | Text, photo, cross-modal and hybrid search, with limits and ingredients read from the sentence: [explorer/](explorer/README.md), evaluated in [explorer/eval_results.md](explorer/eval_results.md) |
| 5. Nutrition and calorie estimation | Each ingredient matched to a TFDA food; per recipe and per serving: `dataset/scripts/nutrition.py` |
| 6. Interactive search interface | A web page in Chinese and English: search, every dish by category, a page per dish to cook and print from, and the fridge page |
| Optional 1–4 | Conditions in a question, similar-looking dishes, ingredients in the fridge → dishes, and the reasons for every result |

## Scope

Only what the assignment asks for: the six parts, the five scenarios and the four optional extensions.

## Left to do

1. Report: answer the 8 learning-outcome questions, with the evaluation numbers and screenshots.
2. Demo script for the 5 scenarios.
3. More photos for the 6 dishes with fewer than 3 recipes (helps photo search).
