# Taiwanese Street Food Explorer: web search

Parts 4 to 6 of the final project: multimodal retrieval, nutrition, and the search page. Runs on this Mac.

```bash
# once
dataset/.venv/bin/pip install -r requirements.txt
# start (from the repository root), then open http://localhost:8000
dataset/.venv/bin/python -m uvicorn explorer.server:app --port 8000
```

Needs `dataset/processed/images/` (run `dataset/scripts/preprocess.py` if missing; photos are not in git) and the
two CLIP models, which download once (about 1.4 GB) and load in about 10 seconds at start.

## What the page does

The page is in Traditional Chinese and English: the 中文 / EN switch at the top right, remembered by the browser,
or `?lang=en` in the address. The server returns language-neutral data (keys, numbers, and both names of every
dish and ingredient) and the page writes every sentence. Recipe titles stay in the original Chinese; in English
the dish's English name leads, ingredients show their English name with the Chinese beside it, the cooking steps
are in English (translated, see `dataset/README.md`), and queries and fridge ingredients can be typed in either
language.

| Course scenario | On the page |
| --- | --- |
| 1. Text search | Type a description in Chinese or English |
| 2. Photo search | Drop, pick or paste a photo; also "這張照片看起來像…", the dish it most likely is |
| 3. Cross-modal | A text query is compared with every recipe **photo** as well as its text |
| 4. Hybrid | Text and photo together, weighted equally |
| 5. Recipe and nutrition | Click a result: name, photo, ingredients with amounts, steps, calories, protein, fat and carbs per serving and for the whole recipe, how they were worked out, source link |
| Bonus 1. Questions with conditions | "適合兩個人吃、含有海鮮、不超過 30 分鐘" is read into filters, shown as chips that can be switched off |
| Bonus 2. Similar-looking dishes | "看起來很像的料理" on a dish page, or any photo upload |
| Bonus 3. Ingredients in the fridge | 冰箱 page |
| Bonus 4. Explainable retrieval | Each result lists why: photo/text similarity (cosine and percentile), shared ingredients, conditions met |

Also on the page:

- **全部 52 道小吃 / All 52 dishes:** the home page lists every dish by category (小吃 13, 麵類 9, …), each with its
  photo, both names and how many recipes it has. The category picked stays in the address (`/?c=noodles`).
- **The dish a search is about:** when a text search is clearly about one dish, a card above the results shows it,
  with the median calories per serving and time of its recipes, how many recipes there are, and buttons to its page
  and its map. Clearly means that the query names the dish (by any of its names in `dataset/dishes.json`, so 肉燥飯
  finds 滷肉飯) and the dish comes first or the query is nothing but its name, or that the first dish scores at
  least 1.3 times as much as the next (`web/src/lib/dish-answer.ts`). On the 60 labelled queries, which mostly
  avoid dish names, the card appeared for 38 and named a right dish every time; the most a wrong first dish led
  the next by was 1.22 times.
- **Cooking from a dish page:** a tap crosses an ingredient or a step off, and the page counts what is done; the
  ticks are kept for the browser tab, so a reload keeps them. 列印食譜 / Print recipe prints only the dish's name and
  numbers, the ingredients (each with an empty circle to tick by hand) and the method, with the source link, dark
  on white also in dark mode.
- **Model:** 自動 / Chinese-CLIP / OpenAI CLIP beside the results (`&model=clip` in the address), and the
  summary says which model read the text and the photo, so the two models can be compared on the same query.
- **Not food?** An uploaded photo is compared zero-shot with 5 food prompts and 8 other kinds of picture (an
  animal, a person, a landscape, a screenshot…). If the food prompts get less than half of the probability, a
  warning says the results may mean little. On the 303 recipe photos and 4 other food photos the lowest food
  probability was 0.96 with Chinese-CLIP and 0.86 with OpenAI CLIP; 39 pictures of animals, flowers, landscapes,
  sport and objects were all flagged (highest 0.35 and 0.43).
- **評估 / Evaluation:** the numbers of `eval_results.json` as bar charts per task, with a table view.
- **向量空間 / Embedding map:** every recipe photo and text placed by t-SNE (`dataset/scripts/space.py`), in 3D or
  flat in 2D; hover a point for its recipe, or pick a dish to join its photos to their texts. In 3D each photo is
  drawn as itself: drag to turn the space, pinch, Ctrl + scroll or the buttons to zoom, the arrow keys and + − work
  too. It turns slowly by itself until touched, with a pause button, and not at all for visitors who ask for reduced
  motion. The photos come from one image of all 303 (`/api/space/atlas.jpg`), which the server makes from the
  photos when it starts and never stores, so it is not in the repository either.
- **Google Maps:** 在地圖上找店家 / Find shops on the map, on a dish page and on the dish card above search results,
  opens Google's map of the places that sell the dish in a window over the page: Google's embedded map (no key needed) searching for the dish's Chinese name,
  which Google answers around where the visitor is. It needs an internet connection; the map loads only when the
  window is opened.

## How a search is scored (`engine.py`)

- Each recipe has a photo vector and a text vector per model (part 3). The query is encoded by the same model.
- Text query: cosine with recipe photos (cross-modal) and with recipe texts. Photo query: cosine with recipe
  photos and recipe texts (80/20). The four lists sit on different scales (text↔text cosines are around 0.6,
  text↔photo around 0.4), so each is turned into z-scores over the 303 recipes before mixing.
- Text and photo together: `w · text side + (1 − w) · photo side`, `w` = 0.5.
- Structured data (`parse_query`): ingredients named in the query (雞肉, 蚵仔, 醬油…, matched through ingredient
  groups built from TFDA categories) add up to +0.8 z; limits (time, people, calories per serving, protein,
  seafood, excluded ingredients, dessert/drink/breakfast…) filter. The words that set limits are removed
  from the text CLIP reads. The calorie limit uses the per-serving number shown on the card.
- Leaving an ingredient out (不要香菜, "without pork", a peanut allergy) also leaves out what is made with it
  (sausages and lard for pork) and dishes named after it.
- Model: "auto" reads Chinese text and photos with Chinese-CLIP and English text with OpenAI CLIP, which is
  what the evaluation found best for each language. Choosing a model on the page uses it for both.

## Evaluation (`evaluate.py`)

`dataset/.venv/bin/python -m explorer.evaluate` writes [eval_results.md](eval_results.md):

- **Text:** 60 labelled queries (`eval_queries.json`, 50 Chinese and 10 English descriptions that avoid the dish
  name), against BM25 keyword search as the baseline without a model.
- **Photo:** leave-one-out over 301 photos, and photo → dish name accuracy.
- **Hybrid:** 48 of the Chinese descriptions, each with every photo of a dish it describes (304 pairs).

Metrics are Hit@1, P@5, MRR and nDCG@10.

Headline numbers (site settings):

| | Hit@1 | MRR | nDCG@10 |
| --- | --- | --- | --- |
| Chinese descriptions | 0.940 | 0.965 | 0.887 |
| – BM25 baseline | 0.520 | 0.651 | 0.522 |
| English descriptions | 0.900 | 0.925 | 0.890 |
| – BM25 baseline | 0.800 | 0.858 | 0.737 |
| Photo → recipes of the same dish | 0.817 | 0.864 | 0.724 |
| Hybrid, description + photo | 0.955 | 0.972 | 0.912 |
| – the same descriptions without the photo | 0.944 | 0.961 | 0.884 |
| – the same photos without the description | 0.805 | 0.855 | 0.734 |
| Photo → dish name, top-1 | 0.795 | | |

What it shows: mixing the photo and text sides beats either alone (Chinese queries: Hit@1 0.82 photos only,
0.78 texts only, 0.92 both); the structured data adds a little more (0.94); OpenAI CLIP is close to useless on
Chinese text (Hit@1 0.02) but best on English, and Chinese-CLIP is better on photos. Keyword search puts a right
recipe first for only half of the Chinese descriptions, since they use other words than the recipes, and adding
it to the site's score doesn't help there (nDCG@10 0.870). A description with a photo does better than either
alone. Ten English queries are too few to read much into small differences.

`dataset/.venv/bin/python -m unittest explorer.test_engine` checks how sentences are read, what is left out, and
the numbers per serving; `npm test` in `explorer/web` checks the page's own logic (amounts, the address, the two
languages, which dish a search is about).

## Files

| File | |
| --- | --- |
| `engine.py` | Retrieval, query parsing, explanations, fridge recommendation |
| `server.py` | FastAPI: `/api/search`, `/api/recipe/{id}`, `/api/dish/{id}`, `/api/fridge`, `/api/meta`, `/api/eval`, `/api/space`, `/api/space/atlas.jpg`, `/photos/…`, the page |
| `static/` | The page, built from `web/` (React, Tailwind): `npm install && npm run build` in `explorer/web` |
| `evaluate.py`, `eval_queries.json`, `eval_results.md` | Evaluation |
| `test_engine.py` | Tests |

Nutrition per recipe comes from `dataset/scripts/nutrition.py` (part 5), see `dataset/README.md`.
