# Taiwanese Street Food Explorer: web search

Parts 4 to 6 of the final project: multimodal retrieval, nutrition, and the search page. Runs on this Mac.

```bash
# once
dataset/.venv/bin/pip install -r requirements.txt
# start (from the repository root), then open http://localhost:8000
dataset/.venv/bin/python -m uvicorn explorer.server:app --port 8000
```

The chat box needs credentials for the Claude API in the server's environment: `ant auth login` (a Claude
Console account), or an API key in `ANTHROPIC_API_KEY`. Without them it answers that it is not set up, and the
rest of the site works the same.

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
| Bonus 4. Explainable retrieval | Each result lists why: photo/text similarity (cosine and percentile), shared ingredients, conditions met, and the sentence that calls the dish crispy, sweet… with its source |
| Vegetarian | 素食, 全素, 五辛素 (no onion, garlic, scallion, chives) in a sentence or from the 素食 filter; each card says 全素 or 蛋奶素 |
| Chat | The button at the bottom right: ask in Chinese or English; answered by Claude from this site's search results (below) |
| Where to eat | On a dish page: a Google Maps search for the dish in Tainan, Taipei, Taichung or Kaohsiung, loaded only when asked, or near you in Google Maps |
| Keep and share | Save a dish (kept in this browser), share or print its page, copy or share a shopping list of its ingredients, or let "今晚吃什麼？" pick one at random |
| Cook mode | 開始料理 on a dish page: one step at a time in large type, big buttons (or swipe, or the arrow keys), the screen kept on where the browser allows it, a timer for each time a step names (a range times its shorter end), and the amounts of the ingredients the step names. The step is in the address (`?cook=3`), so back leaves cook mode; timers keep running after it is closed |
| Not street food | "義大利披薩" or "咖啡": the page says what the sentence looks like instead, and that the results are only the nearest there are; a photo that isn't food (a car, a cat) gets the "Not food?" warning below |

Also on the page:

- **全部 58 道小吃 / All 58 dishes:** the home page lists every dish by category (小吃 13, 麵類 9, 飯類 8, 飲料 8, …), each with its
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
  warning says the results may mean little. On the 335 recipe photos the lowest food probability is 0.97 with
  Chinese-CLIP and 0.83 with OpenAI CLIP (甘草酸梅湯), and 4 other food photos scored at least 0.96 and 0.86; 39 pictures of animals, flowers, landscapes,
  sport and objects were all flagged (highest 0.35 and 0.43).
- **評估 / Evaluation:** the numbers of `eval_results.json` as bar charts per task, with a table view.
- **向量空間 / Embedding map:** every recipe photo and text placed by t-SNE (`dataset/scripts/space.py`), in 3D or
  flat in 2D; hover a point for its recipe, or pick a dish to join its photos to their texts. In 3D each photo is
  drawn as itself: drag to turn the space, pinch, Ctrl + scroll or the buttons to zoom, the arrow keys and + − work
  too. It turns slowly by itself until touched, with a pause button, and not at all for visitors who ask for reduced
  motion. The photos come from one image of all 335 (`/api/space/atlas.jpg`), which the server makes from the
  photos when it starts and never stores, so it is not in the repository either.
- **Google Maps:** 在地圖上找店家 / Find shops on the map, on a dish page and on the dish card above search results,
  opens Google's map of the places that sell the dish in a window over the page: Google's embedded map (no key needed) searching for the dish's Chinese name,
  which Google answers around where the visitor is. It needs an internet connection; the map loads only when the
  window is opened.

## How a search is scored (`engine.py`)

- Each recipe has a photo vector and a text vector per model (part 3). The query is encoded by the same model.
- Text query: cosine with recipe photos (cross-modal) and with recipe texts. Photo query: cosine with recipe
  photos and recipe texts (80/20). The four lists sit on different scales (text↔text cosines are around 0.6,
  text↔photo around 0.4), so each is turned into z-scores over the 335 recipes before mixing.
- Text and photo together: `w · text side + (1 − w) · photo side`, `w` = 0.5.
- Structured data (`parse_query`): ingredients named in the query (雞肉, 蚵仔, 醬油…, matched through ingredient
  groups built from TFDA categories) add up to +0.8 z; taste and texture words (酥脆, 甜, Q彈, 冰涼…) add up to
  +0.5 z to the dishes `dataset/taste.json` describes so (fixed beforehand, not tuned; 0.8 scored higher on the
  taste queries but lower on the Chinese descriptions); limits (time, people, calories per serving, protein,
  seafood, excluded ingredients, dessert/drink/breakfast…) filter. The words that set limits are removed
  from the text CLIP reads. The calorie limit uses the per-serving number shown on the card.
- Leaving an ingredient out (不要香菜, "without pork", a peanut allergy) also leaves out what is made with it
  (sausages and lard for pork) and dishes named after it.
- Refusals the rules miss (`understand.py`): 香菜不要, 豬肉不吃, 牛肉以外的麵, 免香菜, 蛋就不用了, "minus the egg",
  "hold the pork". The rules left such words in the text CLIP reads, which then looked for the very food refused.
  When a word of refusal is still there, or one was taken away without a food to leave out while a food is still in
  that text, Claude (Opus 5.6, low effort, structured output) is asked which foods are refused and what is left of the
  request. The sentence is then written the way the rules read it (麵，不要牛肉) and read again, so limits, boosts and
  chips work as before; the chip shows a small sparkle. Only foods the site knows are kept, and the rest must use the
  sentence's own words, so Claude can leave a food out but cannot add a wish. Answers are remembered per sentence; any
  failure (no credentials, no network, more than 15 s) keeps the rules' reading. On 14 such sentences in Chinese and
  English, the top 10 recipes held 75 of 140 with the refused food by the rules alone and none with Claude; it takes
  about a second. None of the 80 labelled queries asks Claude, so the evaluation is the rules' alone.
- Model: "auto" reads Chinese text and photos with Chinese-CLIP and English text with OpenAI CLIP, which is
  what the evaluation found best for each language. Choosing a model on the page uses it for both.

### Vegetarian

A recipe is vegetarian when no ingredient line, seasonings and stocks included, is meat or fish: TFDA's meat and
seafood categories, and names such as 高湯, 豬油, 蠔油, 柴魚, 貢丸 or 肉燥 (`FLESH` in `engine.py`). Bought
dumplings, wontons and zongzi count as meat (麻醬水餃 uses bought 水餃). 素 before a name (素肉燥) is the vegetarian
version. Without egg or dairy it is vegan (全素). 五辛 are onion, garlic, scallion, chives and shallots in any form
(油蔥酥, 蒜酥). 88 of the 335 recipes are vegetarian, 66 of them vegan; 56 vegan recipes have no 五辛. This reads the
ingredient list only, and the page says so: a bought stinky tofu brine or sauce may still not be vegetarian.

### Chat (`chat.py`)

Each message is first searched with the engine above (`engine.search`, one result per dish), and on a dish page
the dish and recipe being read are added. Those results, with their numbers and why each was found, go to
Claude (Claude Opus 5.5, `claude-opus-5-5`, effort `low`) with the question; the system prompt is a catalog of
the 58 dishes (kcal, ingredients most recipes use, taste tags, vegetarian recipes), cached between requests.
Claude gets no tools: the site decides what to look up, so an answer is one request, and the prompt tells it to
answer from this data and to say when the site doesn't know (restaurants, prices, medical advice). The reply
streams to the page as server-sent events; the dishes found are shown as links under it. The last 6 exchanges
are sent back for follow-up questions; nothing is stored on the server. If Claude Opus 5.5 declines a question,
the API retries it on a fallback model (`fallbacks: "default"`).

Each question costs a few cents at most: about 2,000 tokens of search results plus the cached catalog, and a
short reply. Questions go to Anthropic; the chat box says so.

### Is the query about street food at all?

Some recipe always comes first, even for "pizza", and raw cosines don't tell: CLIP puts any food near any other
(墨西哥捲餅 scores higher than half the real street food queries). So a text query is also compared, zero-shot, with
"一張X的照片" / "a photo of X" for the 58 dishes and for 39 other things (pizza, sushi, ramen, coffee, beer, a car, a
cat…, `OTHER_THINGS`). When one of those is closer than every dish by more than 0.03, the page says what the
query looks like and that the results are only the nearest ones; similarity is then not given as a reason. A query that names one of the site's
categories (飲料, 甜點, 早餐…) or is part of a dish's name (茶, "tea") is not asked: "飲料" alone is otherwise closer to
"a photo of coffee" than to any one drink.

| Checked on | Called not street food |
| --- | --- |
| 87 street food queries (the 68 labelled ones and short ones like 牛肉麵, 甜的, 便宜的早餐) | 4: 甜的, 酥脆的點心, 適合冬天吃的, something crispy |
| 22 drink queries (飲料, 冰涼的飲料, tea, 冬瓜茶, papaya milk…) | 0 |
| 15 other foods and things named in the list (pizza, sushi, a cute cat…) | 15 |
| 32 others not in the list (lasagna, macaron, piano, coffee, orange juice…) | 28; missed 提拉米蘇 and tiramisu, naan bread and thai green curry just under the margin |

Photos were checked the same way at first (margin 0), but that flagged 10 of the 335 recipe photos and let 5 of
18 Wikimedia Commons photos of other foods through (fish and chips, naan, ramen), so an uploaded photo now gets the
"Not food?" check instead, which flags none of the 335. The Commons photos also show how much harder real photos are: the dish was guessed right for 24 of the 33
(0.73), against 0.78 for the site's own photos left out one at a time (below). No Commons photos of the new drinks
were found to test with.

## Evaluation (`evaluate.py`)

`dataset/.venv/bin/python -m explorer.evaluate` writes [eval_results.md](eval_results.md):

- **Text:** 68 labelled queries (`eval_queries.json`, 56 Chinese and 12 English descriptions that avoid the dish
  name; 8 of them for the drinks, written after the drinks were added), against BM25 keyword search as the
  baseline without a model.
- **Taste:** 12 queries asking for a taste or texture (`eval_taste_queries.json`), with and without the tags. Their
  answers were written from what the dishes are like, not from the tags.
- **Photo:** leave-one-out over 333 photos, and photo → dish name accuracy.
- **Hybrid:** 54 of the Chinese descriptions, each with every photo of a dish it describes (336 pairs).

Metrics are Hit@1, P@5, MRR and nDCG@10.

Headline numbers (site settings):

| | Hit@1 | MRR | nDCG@10 |
| --- | --- | --- | --- |
| Chinese descriptions | 0.946 | 0.968 | 0.898 |
| – BM25 baseline | 0.571 | 0.687 | 0.573 |
| English descriptions | 1.000 | 1.000 | 0.958 |
| – BM25 baseline | 0.833 | 0.882 | 0.779 |
| Taste and texture queries | 0.917 | 0.924 | 0.721 |
| – without the taste tags | 0.750 | 0.808 | 0.640 |
| Photo → recipes of the same dish | 0.790 | 0.849 | 0.715 |
| Hybrid, description + photo | 0.960 | 0.975 | 0.919 |
| – the same descriptions without the photo | 0.950 | 0.965 | 0.892 |
| – the same photos without the description | 0.780 | 0.841 | 0.726 |
| Photo → dish name, top-1 | 0.779 | | |

Before the drinks (52 dishes, 303 recipes, 60 queries): Chinese 0.940 / 0.965 / 0.887, English 0.900 / 0.925 /
0.890, photo 0.817 / 0.864 / 0.724, photo → dish name 0.795. The 60 old queries score the same against the larger
collection (Chinese nDCG@10 0.886); the photo numbers fall a little because there are more dishes to confuse.

What it shows: mixing the photo and text sides beats either alone (Chinese queries: Hit@1 0.82 photos only,
0.80 texts only, 0.93 both); the structured data adds a little more (0.95); OpenAI CLIP is close to useless on
Chinese text (Hit@1 0.02) but best on English, and Chinese-CLIP is better on photos. Keyword search puts a right
recipe first for only half of the Chinese descriptions, since they use other words than the recipes, and adding
it to the site's score doesn't help there (nDCG@10 0.886). A description with a photo does better than either
alone. The taste tags help where a source describes the dish (辣的湯麵: nDCG@10 0.32 → 0.73) and cannot where none
does (Q彈有嚼勁的 finds no 肉圓). Twelve English and twelve taste queries are too few to read much into small
differences, and the rules were written while looking at these queries, so the numbers are on the kind side.

`dataset/.venv/bin/python -m unittest explorer.test_engine explorer.test_understand` checks how sentences are read, what is left out, the
numbers per serving, vegetarian labels, the English steps, what the chat sends, and when Claude is asked to read a
refusal and what of its answer is kept (all without calling the Claude API);
`npm test` in `explorer/web` checks the page's own logic (amounts, the address, the two languages, which dish a
search is about, and how cook mode reads times and ingredients out of a step, `src/lib/cook.ts`). Of the 1,358
steps, 431 name a time and 1,057 name at least one ingredient; the ingredient match is by text, so it can miss one
or list one an earlier step already used.

## Files

| File | |
| --- | --- |
| `engine.py` | Retrieval, query parsing, explanations, fridge recommendation |
| `chat.py` | The chat box: search, then Claude answers from what was found |
| `understand.py` | Claude reads the refusals the rules miss (香菜不要, "minus the egg") |
| `server.py` | FastAPI: `/api/search`, `/api/recipe/{id}`, `/api/dish/{id}`, `/api/fridge`, `/api/meta`, `/api/eval`, `/api/space`, `/api/space/atlas.jpg`, `/api/chat`, `/photos/…`, the page |
| `static/` | The page, built from `web/` (React, Tailwind): `npm install && npm run build` in `explorer/web` |
| `evaluate.py`, `eval_queries.json`, `eval_taste_queries.json`, `eval_results.md` | Evaluation |
| `test_engine.py`, `test_understand.py` | Tests |

Nutrition per recipe comes from `dataset/scripts/nutrition.py` (part 5), see `dataset/README.md`.
