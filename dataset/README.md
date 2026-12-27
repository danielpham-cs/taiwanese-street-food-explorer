# Taiwanese street food recipe dataset

Part 1 of the final project (Recipe Dataset Construction): public recipes for 58 everyday Taiwanese dishes and
drinks (Tainan's first), each with its photo, ingredients and steps, linked to the dish's TFDA nutrition, and what
published sources say about each dish's taste and texture.

## Numbers

| | |
| --- | --- |
| Dishes | 58 (all covered), 8 of them drinks |
| Recipes | 335, one photo each |
| Recipes per dish | 1–8, median 6.5 |
| Ingredients per recipe | 1–25, median 9 |
| Steps per recipe | 1–9, median 4 |

Dishes with fewer than 3 recipes: 菜粽 (2), 鍋燒意麵 (1), 陽春麵 (2), 乾麵 (1), 肉羹麵 (2), 大腸包小腸 (2).
Run `python3 dataset/scripts/stats.py` for the current numbers.

## Source and how it was collected

- **Source:** 楊桃美食網 YTower (ytower.com.tw), a public recipe site with about 27,000 recipes. Each recipe page
  carries schema.org `Recipe` data (name, photo, ingredients, steps, cuisine, category), so nothing is parsed out
  of the page layout.
- **Finding the recipes:** the site's sitemaps list every recipe with its title and photo. A recipe counts as a
  dish when its title, without the site's version number (`蚵仔煎(5)` → `蚵仔煎`), ends with one of the dish's
  names and has at most 4 characters before it (`台南蝦捲`, `香菇肉羹湯`). Titles with foreign-style words
  (`日式`, `義式`, `咖哩`…) or dish-specific ones (`甜`, `桂圓` for savoury 米糕) are left out. Exact titles come
  first, then regional ones (`台南`, `台式`, `傳統`), up to 8 per dish. A recipe belongs to one dish only.
  The rules are in `dishes.json`.
- **Checked by eye:** every photo was looked at on contact sheets. Recipes whose photo shows only the filling,
  or another dish (Japanese onigiri for 飯糰, 脆皮蛋豆腐 for 皮蛋豆腐), were removed (`drop` and `exclude`).
- **Drinks:** besides 珍珠奶茶 and 豆漿, six drinks that a published source names as a Taiwanese drink, that
  YTower has recipes for and that TFDA has nutrition for: 木瓜牛奶 and 綠豆湯/紅豆湯 ("民間重要的常見飲品") from
  [交通部觀光署〈小吃飲品〉](https://www.taiwan.net.tw/m1.aspx?sNo=0000072); 冬瓜茶, 酸梅湯 and 仙草茶 from
  [Taipei Times, "Cool off with some summer drinks" (2001)](https://www.taipeitimes.com/News/feat/archives/2001/08/02/96817).
  Left out: 楊桃湯 (2 recipes), 甘蔗汁, 擂茶 and 苦茶 (no recipes), 青草茶, 杏仁茶 and 米漿 (no source calls them a
  drink), 愛玉 and 燒仙草 (觀光署 calls them desserts).
- **Not used:** icook and Cookpad, whose robots.txt disallows AI crawlers.
- **Polite crawling:** only paths robots.txt allows (`/recipe/`, `/img/`, sitemaps; never `/api/`), one request
  per second, every page cached so a rerun fetches nothing twice.

## Files

| File | |
| --- | --- |
| `dishes.json` | The 58 dishes: Chinese and English names, the names a recipe title may use, exclusions |
| `recipes.json` | One record per recipe (below) |
| `scripts/crawl_ytower.py` | Sitemaps → selection → pages → photos → `recipes.json` |
| `scripts/stats.py` | The numbers above |
| `scripts/embed.py` | Part 3: `embeddings/clip.npz`, `embeddings/cnclip.npz` |
| `scripts/nutrition.py`, `ingredient_tfda.json` | Part 5: `processed/nutrition.json` |
| `scripts/preprocess.py` | Part 2: `processed/recipes.json`, `processed/report.json`, `processed/images/` |
| `scripts/crawl_taste.py`, `scripts/taste_reviewed.py` | `taste.json`: taste and texture tags with their sources (below) |

| `processed/steps_en.json` | The cooking steps in English, for the English page (below) |
| `scripts/space.py` | The embedding map: `processed/space.json` (below) |
| `images/` | Recipe photos, `<recipe>.webp`, 800 px (not in git) |
| `raw/` | Cached sitemaps and pages (not in git) |

`source/` holds the inputs that are not crawled: the TFDA food composition database (`tfda-foods.json`), the 58
dishes with the TFDA foods in a serving as sold (`dishes-src.json`), and that serving's nutrition
(`dish-nutrition.json`), all under the same dish ids. The drinks' servings: a 700 ml cup of TFDA's 冬瓜茶, 木瓜牛奶,
烏梅汁 (for 酸梅湯) and 仙草蜜 (for 仙草茶); a 350 g bowl of 綠豆湯 or 紅豆湯 as 35–40 g dry beans, 25 g sugar and water
(water has no TFDA food and counts as nothing). Nothing outside `dataset/` and `explorer/` is needed.

### Recipe record

```json
{
  "id": "ytower-B02-0168",          // source + recipe id
  "dish": "oyster-omelette",        // dish id in dishes.json
  "title": "蚵仔煎(5)",
  "url": "https://www.ytower.com.tw/recipe/B02-0168",
  "source": "楊桃美食網 YTower",
  "published": "2007-05-20",
  "cuisine": "中式", "category": "主菜", "keywords": "貝類",
  "description": "…",               // often the sauce or a tip
  "ingredients": ["鮮蚵 200公克", "小白菜 100公克", "蛋 2個", "地瓜粉 100公克", "…"],
  "steps": ["鮮蚵洗淨瀝乾水份備用。", "…"],
  "servings": null, "total_time": null,  // not published by the source
  "image": "images/B02-0168.webp",
  "image_url": "https://www.ytower.com.tw/img/recipe/bk115-011-w800.webp"
}
```

## Part 2: preprocessing (`processed/`)

`python3 dataset/scripts/preprocess.py` turns `recipes.json` into `processed/recipes.json` and
`processed/report.json`, and the photos into `processed/images/` (not in git).

| | Before | After |
| --- | --- | --- |
| Ingredient lines | 3,161 free text | 3,161 parsed: name, quantity, unit, grams, role, English name |
| Lines with grams | – | 2,557 (81%); 456 give no amount (少許, 適量), the rest mostly count pieces with no known weight |
| Distinct ingredient names | 722 | 461 |
| Servings | none | estimated for 277 of 335 recipes (median 3) |
| Cooking time | none | estimated for all (median 31 min), waiting time apart |
| Photos | WebP, various sizes | RGB JPEG, longest side 512 px, perceptual hash (no photo used twice) |

**Text**
- Full-width characters made half-width (NFKC: `㏄` → `cc`, `１` → `1`); the site's version numbers dropped from
  titles (`蚵仔煎(5)` → `蚵仔煎`); group labels dropped (`A 蛋` → `蛋`).
- **Amounts:** `200公克`, `1/2碗`, `1又1/2大匙`, `4～5碗` (mean), `半`, `1茶匙半`. Grams from weights (公克, 公斤, 斤 =
  600 g, 兩 = 37.5 g), volumes (大匙 15, 小匙/茶匙 5, 杯 240, 碗 250, cc; dry ingredients by the cup at half the
  weight of water), and pieces through typical weights (顆 egg 55 g, 瓣 garlic 5 g…).
- **Names:** cuts and variants merged (`蒜末`, `蒜泥`, `蒜頭`, `蒜仁` → `蒜`; `鮮蚵` → `蚵仔`; `沙拉油`, `炸油` → `食用油`),
  each with an English name for the English CLIP model.
- **Roles:** main, seasoning, liquid (water, stock), coating (starch the food is dredged in, found in the steps:
  `沾上地瓜粉`), tool (`蒸籠`, `棉繩`).
- **Servings (estimate):** grams of the main ingredients ÷ grams of one serving of the dish from its TFDA recipe,
  solids only (a soup is compared by its meat and noodles, not the broth); a recipe for the topping only (滷肉飯's
  pork, no rice) against the topping's share; 1–12, and only when at least 60% of the main ingredients have grams.
  Each estimate keeps its basis (`600 g of main ingredients / 40 g per serving`).
- **Time (estimate):** durations stated in the steps (`約20分鐘`, `1小時`, `隔夜` = 8 h) plus 2 minutes per main
  ingredient and per step; soaking, marinating and chilling counted as waiting time.
- **CLIP texts:** `clip_text_zh` (`蚵仔煎，台灣蚵仔煎，主要食材：蚵仔、小白菜、蔥、雞蛋、地瓜粉`, at most 40 characters,
  within Chinese-CLIP's 52 tokens) and `clip_text_en` (`Oyster omelette, a Taiwanese dish with oyster, bok choy,
  scallion, egg, sweet potato starch`, within CLIP's 77).

**Images:** opened and checked, made RGB, longest side 512 px (CLIP crops 224 px itself), JPEG; an 8×8 average hash
finds a photo used for two recipes (none here).

Limits: the estimates are rough (gram weights of pieces and cups are typical values, not measured); 58 recipes
have no servings estimate because too few of their main ingredients have amounts.

## Part 3: CLIP representation (`embeddings/`)

`dataset/.venv/bin/python dataset/scripts/embed.py` encodes every photo and every recipe's short text with two
models of the same size (ViT-B/16, 512-d vectors, L2-normalised so a dot product is the cosine similarity):

| Key | Model | Text it reads |
| --- | --- | --- |
| `clip` | OpenAI CLIP ViT-B/16 (`openai/clip-vit-base-patch16` @ 57c2164) | `clip_text_en` |
| `cnclip` | Chinese-CLIP ViT-B/16 (`OFA-Sys/chinese-clip-vit-base-patch16` @ 36e679e) | `clip_text_zh` |

`embeddings/<key>.npz` holds `ids`, `image` (335×512), `text` (335×512), `dish_ids` and `dish_text` (one vector
per dish from a prompt: `a photo of Oyster omelette, a Taiwanese dish` / `一張蚵仔煎的照片，台灣小吃`).
Runs on an M2 with the Apple GPU (MPS) in about a minute once the models (about 1.4 GB) are downloaded, and on a
laptop CPU in a few minutes.
The environment is `dataset/.venv` (torch, transformers, pillow, numpy; not in git).

First comparison (335 photos):

| | CLIP (English) | Chinese-CLIP |
| --- | --- | --- |
| Photo → its own recipe's text, R@1 | 0.161 | **0.284** |
| R@5 | 0.534 | **0.740** |
| R@10 | 0.728 | **0.860** |
| Photo → dish name, zero-shot over 58 dishes, top-1 | 0.543 | **0.740** |
| top-5 | 0.839 | **0.937** |

(With the first 52 dishes and 303 photos: 0.548 and 0.749 top-1. The vectors of those 303 did not change.)

"Own recipe" is strict: several recipes of the same dish look alike, so a photo matching another 蚵仔煎 recipe
counts as a miss. Chinese-CLIP is better on every measure, as expected for local dishes named in Chinese; the full
evaluation per search mode comes in part 4.

## Part 5: nutrition per recipe (`processed/nutrition.json`)

`python3 dataset/scripts/nutrition.py` counts every ingredient line with grams as a food in the TFDA food
composition database (`source/tfda-foods.json`, 2,213 foods): by exact TFDA name or alias (132 of 461
names), else through the hand-made table `ingredient_tfda.json` (189 names: 五花肉 → 豬帶皮腹脇肉, 糖 → 方糖,
doughs as 62% flour, cooked sticky rice as 45% raw rice…; water, ice, bones and tools count as nothing, and so do
the herbs, dried fruit and peel a drink is steeped in and strained from: 仙草乾, 山楂, 洛神花, 烏梅).
Nutrients are the food's per-100 g values times the grams; the recipe total ÷ its estimated servings gives a
serving. A recipe for the topping only (21 of them: 滷肉飯's pork, a bento's chicken leg) gets the rice of the dish
as sold added to each serving, and the page says so. Deep-frying oil (a line of more than 150 g of oil) is counted
at 10%, roughly what the food absorbs.

| | |
| --- | --- |
| Recipes with ≥ 80% of ingredient grams counted | 323 of 335 (median 100%) |
| Recipes with a per-serving value | 277 (the ones with a servings estimate) |
| kcal per serving, median | 388 |

Each dish also has its serving as sold (TFDA per ingredient, `source/dishes-src.json`). The site
shows the recipe's own serving when it has servings, ≥ 80% coverage and a value between half and twice the
dish's serving as sold (outside that, the servings estimate is most likely wrong: 鹽酥雞 at 249 or 1,333 kcal),
else the dish's serving. Limits: lines with no amount (少許, 適量) add nothing; brand sauces (牛頭牌燒烤醬)
and a few others have no TFDA match; serving counts are estimates.

## Taste and texture (`taste.json`)

The recipes say little about how a dish tastes (甜 is in 14 of 303 recipe texts, mostly as a step: 炸至酥脆), so
`scripts/crawl_taste.py` reads what others wrote about each dish: the paragraph on it in
[交通部觀光署〈小吃飲品〉](https://www.taiwan.net.tw/m1.aspx?sNo=0000072) (26 of the dishes) and its Chinese Wikipedia
article in the Taiwan variant (54 dishes). Every sentence with one of the taste or texture words (甜, 鹹, 酸, 辣, 酥脆,
Q彈, 軟嫩, 綿密, 冰涼, 熱食, 清爽, 濃郁 and their variants) is a candidate: 442 of them.

Each candidate was then read by hand (`scripts/taste_reviewed.py` lists the ones kept). A sentence is kept only when
it says the dish as eaten in Taiwan has that taste or texture. Most were dropped: Wikipedia's 粽 and 水餃 articles
describe every region of China and beyond, 酸 is often 葡萄糖酸 or 硫酸鈣, and 甜 or 辣 often belongs to a sauce
(淋上甜辣醬). Two that looked right were about something else (外皮酥脆、內裡鬆軟 is grilled stinky tofu; 通常為熱食 is
Hong Kong's 紅豆沙). **48 tags for 26 dishes** are left, each with its sentence and source URL.

The search boosts dishes with a tag the query names (`酥脆的炸物`, `a sweet cold drink`) and the page shows the
sentence. The tags only add, never filter: 32 dishes have no tag at all and 蝦捲 and 蔥油餅 are crispy without any
source saying so here, so a missing tag says nothing. Wikipedia text is CC BY-SA 4.0; only single sentences are
quoted, with their source.

## English cooking steps (`processed/steps_en.json`)

The 1,358 steps of the 335 recipes, translated into English with Claude (an AI model) so the English page can
show the method: one English step for each Chinese step, in the same order, with amounts, temperatures and
times as written and the same English ingredient names as the page (油麵 → yellow noodles, 海山醬 → sweet red
sauce). Where the source is broken it says so (step 2 of `ytower-A03-0989` is only `甲、` and reads
"This step is missing from the original recipe"). A script checked that every recipe is there with the same
number of steps as `processed/recipes.json` and that no Chinese is left; no person has read every translation.
The 1,244 steps of the first 303 recipes were translated first; the 114 steps of the six drinks added later
(冬瓜茶, 木瓜牛奶, 酸梅湯, 仙草茶, 綠豆湯, 紅豆湯) the same way, with the page's English ingredient names.
The page falls back to the Chinese steps for any recipe whose counts don't match.

## Embedding map (`processed/space.json`)

`dataset/.venv/bin/python dataset/scripts/space.py` puts the 670 vectors of each model (335 photos and 335
texts together) on one 2-D map with t-SNE, and once more in 3-D (exact t-SNE, written in numpy: perplexity 30,
1,000 iterations, seed 0; under a minute for both models), for the page's 向量空間 / Embedding map. The 3-D
layout is turned so its widest spread runs left to right with the photos on the left, the view the page opens
on; turning changes no distance. Recipes of the same dish gather together, and photos and texts sit in two
separate regions (the "modality gap"): on both maps the 10 nearest points of every point are all the same kind
(photo or text), and about half are the same dish (2-D 0.48 Chinese-CLIP and 0.44 OpenAI CLIP, 3-D 0.49 and
0.46). It also records the mean cosines:

| | Photo · its own text | Photo · another recipe's text | Photo · another photo |
| --- | --- | --- | --- |
| Chinese-CLIP | 0.423 | 0.297 | 0.714 |
| OpenAI CLIP | 0.319 | 0.235 | 0.734 |

A photo is closer to any other photo than to its own recipe's text, which is why the search turns each list of
cosines into z-scores before mixing photo and text similarities.

## Known gaps

- Servings and cooking time aren't in the source's data; part 2 estimates them.
- Taste and texture are known for 26 of 58 dishes, from two sources.
- One photo per recipe; six dishes have fewer than 3 recipes. More photos per dish (e.g. CC-licensed ones from
  Wikimedia Commons) would help image search.

## Rights

Recipe text and photos belong to 楊桃文化 (YTower). They are used here only for this course project, are kept in
a private repository, and photos and pages are not committed. Every record keeps its source URL.

Rebuild: `python3 dataset/scripts/crawl_ytower.py` (about 10 minutes from scratch, seconds when cached), then
`preprocess.py`, `nutrition.py`, `embed.py`; and `crawl_taste.py` then `taste_reviewed.py` for `taste.json`.
