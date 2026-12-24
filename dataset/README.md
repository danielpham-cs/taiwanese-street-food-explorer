# Taiwanese street food recipe dataset

Part 1 of the final project (Recipe Dataset Construction): public recipes for 52 everyday Taiwanese dishes
(Tainan's first), each with its photo, ingredients and steps, linked to the dish's TFDA nutrition.

## Numbers

| | |
| --- | --- |
| Dishes | 52 (all covered) |
| Recipes | 303, one photo each |
| Recipes per dish | 1–8, median 7.5 |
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
- **Not used:** icook and Cookpad, whose robots.txt disallows AI crawlers.
- **Polite crawling:** only paths robots.txt allows (`/recipe/`, `/img/`, sitemaps; never `/api/`), one request
  per second, every page cached so a rerun fetches nothing twice.

## Files

| File | |
| --- | --- |
| `dishes.json` | The 52 dishes: Chinese and English names, the names a recipe title may use, exclusions |
| `recipes.json` | One record per recipe (below) |
| `scripts/crawl_ytower.py` | Sitemaps → selection → pages → photos → `recipes.json` |
| `scripts/stats.py` | The numbers above |
| `scripts/embed.py` | Part 3: `embeddings/clip.npz`, `embeddings/cnclip.npz` |
| `scripts/nutrition.py`, `ingredient_tfda.json` | Part 5: `processed/nutrition.json` |
| `scripts/preprocess.py` | Part 2: `processed/recipes.json`, `processed/report.json`, `processed/images/` |
| `processed/steps_en.json` | The cooking steps in English, for the English page (below) |
| `scripts/space.py` | The embedding map: `processed/space.json` (below) |
| `images/` | Recipe photos, `<recipe>.webp`, 800 px (not in git) |
| `raw/` | Cached sitemaps and pages (not in git) |

`source/` holds the inputs that are not crawled: the TFDA food composition database (`tfda-foods.json`), the 52
dishes with the TFDA foods in a serving as sold (`dishes-src.json`), and that serving's nutrition
(`dish-nutrition.json`), all under the same dish ids. Nothing outside `dataset/` and `explorer/` is needed.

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
| Ingredient lines | 3,039 free text | 3,039 parsed: name, quantity, unit, grams, role, English name |
| Lines with grams | – | 2,456 (81%); 444 give no amount (少許, 適量), the rest mostly count pieces with no known weight |
| Distinct ingredient names | 685 | 435 |
| Servings | none | estimated for 249 of 303 recipes (median 3) |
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

Limits: the estimates are rough (gram weights of pieces and cups are typical values, not measured); 54 recipes
have no servings estimate because too few of their main ingredients have amounts.

## Part 3: CLIP representation (`embeddings/`)

`dataset/.venv/bin/python dataset/scripts/embed.py` encodes every photo and every recipe's short text with two
models of the same size (ViT-B/16, 512-d vectors, L2-normalised so a dot product is the cosine similarity):

| Key | Model | Text it reads |
| --- | --- | --- |
| `clip` | OpenAI CLIP ViT-B/16 (`openai/clip-vit-base-patch16` @ 57c2164) | `clip_text_en` |
| `cnclip` | Chinese-CLIP ViT-B/16 (`OFA-Sys/chinese-clip-vit-base-patch16` @ 36e679e) | `clip_text_zh` |

`embeddings/<key>.npz` holds `ids`, `image` (303×512), `text` (303×512), `dish_ids` and `dish_text` (one vector
per dish from a prompt: `a photo of Oyster omelette, a Taiwanese dish` / `一張蚵仔煎的照片，台灣小吃`).
Runs on an M2 with the Apple GPU (MPS) in about a minute once the models (about 1.4 GB) are downloaded.
The environment is `dataset/.venv` (torch, transformers, pillow, numpy; not in git).

First comparison (303 photos):

| | CLIP (English) | Chinese-CLIP |
| --- | --- | --- |
| Photo → its own recipe's text, R@1 | 0.165 | **0.287** |
| R@5 | 0.528 | **0.739** |
| R@10 | 0.719 | **0.875** |
| Photo → dish name, zero-shot over 52 dishes, top-1 | 0.548 | **0.749** |
| top-5 | 0.828 | **0.941** |

"Own recipe" is strict: several recipes of the same dish look alike, so a photo matching another 蚵仔煎 recipe
counts as a miss. Chinese-CLIP is better on every measure, as expected for local dishes named in Chinese; the full
evaluation per search mode comes in part 4.

## Part 5: nutrition per recipe (`processed/nutrition.json`)

`python3 dataset/scripts/nutrition.py` counts every ingredient line with grams as a food in the TFDA food
composition database (`source/tfda-foods.json`, 2,213 foods): by exact TFDA name or alias (133 of 435
names), else through the hand-made table `ingredient_tfda.json` (172 names: 五花肉 → 豬帶皮腹脇肉, 糖 → 方糖,
doughs as 62% flour, cooked sticky rice as 45% raw rice…; water, ice, bones and tools count as nothing).
Nutrients are the food's per-100 g values times the grams; the recipe total ÷ its estimated servings gives a
serving. A recipe for the topping only (21 of them: 滷肉飯's pork, a bento's chicken leg) gets the rice of the dish
as sold added to each serving, and the page says so. Deep-frying oil (a line of more than 150 g of oil) is counted
at 10%, roughly what the food absorbs.

| | |
| --- | --- |
| Recipes with ≥ 80% of ingredient grams counted | 296 of 303 (median 100%) |
| Recipes with a per-serving value | 249 (the ones with a servings estimate) |
| kcal per serving, median | 423 |

Each dish also has its serving as sold (TFDA per ingredient, `source/dishes-src.json`). The site
shows the recipe's own serving when it has servings and ≥ 80% coverage, else the dish's serving. Limits: lines with no amount (少許, 適量) add nothing; brand sauces (牛頭牌燒烤醬)
and a few others have no TFDA match; serving counts are estimates.

## English cooking steps (`processed/steps_en.json`)

The 1,244 steps of the 303 recipes, translated into English with Claude (an AI model) so the English page can
show the method: one English step for each Chinese step, in the same order, with amounts, temperatures and
times as written and the same English ingredient names as the page (油麵 → yellow noodles, 海山醬 → sweet red
sauce). Where the source is broken it says so (step 2 of `ytower-A03-0989` is only `甲、` and reads
"This step is missing from the original recipe"). A script checked that every recipe is there with the same
number of steps as `processed/recipes.json` and that no Chinese is left; no person has read every translation.
The page falls back to the Chinese steps for any recipe whose counts don't match.

## Embedding map (`processed/space.json`)

`dataset/.venv/bin/python dataset/scripts/space.py` puts the 606 vectors of each model (303 photos and 303
texts together) on one 2-D map with t-SNE, and once more in 3-D (exact t-SNE, written in numpy: perplexity 30,
1,000 iterations, seed 0; about 17 seconds for both models), for the page's 向量空間 / Embedding map. The 3-D
layout is turned so its widest spread runs left to right with the photos on the left, the view the page opens
on; turning changes no distance. Recipes of the same dish gather together, and photos and texts sit in two
separate regions (the "modality gap"): on both maps the 10 nearest points of every point are all the same kind
(photo or text), and about half are the same dish (2-D 0.49 Chinese-CLIP and 0.46 OpenAI CLIP, 3-D 0.50 and
0.47). It also records the mean cosines:

| | Photo · its own text | Photo · another recipe's text | Photo · another photo |
| --- | --- | --- | --- |
| Chinese-CLIP | 0.423 | 0.301 | 0.722 |
| OpenAI CLIP | 0.320 | 0.239 | 0.741 |

A photo is closer to any other photo than to its own recipe's text, which is why the search turns each list of
cosines into z-scores before mixing photo and text similarities.

## Known gaps

- Servings and cooking time aren't in the source's data; part 2 estimates them.
- One photo per recipe; six dishes have fewer than 3 recipes. More photos per dish (e.g. CC-licensed ones from
  Wikimedia Commons) would help image search.

## Rights

Recipe text and photos belong to 楊桃文化 (YTower). They are used here only for this course project, are kept in
a private repository, and photos and pages are not committed. Every record keeps its source URL.

Rebuild: `python3 dataset/scripts/crawl_ytower.py` (about 10 minutes from scratch, seconds when cached).
