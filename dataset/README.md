# Taiwanese street food recipe dataset

Part 1 of the final project (Recipe Dataset Construction): public recipes for 74 everyday Taiwanese dishes,
desserts, drinks and winter tonic dishes (Tainan's first), each with its photo, ingredients and steps, linked to the dish's TFDA nutrition, and what
published sources say about each dish's taste and texture.

## Numbers

| | |
| --- | --- |
| Dishes | 74 (all covered), 8 of them drinks, 5 winter tonic dishes and 4 desserts |
| Recipes | 447, one photo each |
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
- **Drinks:** besides 珍珠奶茶 and 豆漿, six drinks that a published source names as a Taiwanese drink, that
  YTower has recipes for and that TFDA has nutrition for: 木瓜牛奶 and 綠豆湯/紅豆湯 ("民間重要的常見飲品") from
  [交通部觀光署〈小吃飲品〉](https://www.taiwan.net.tw/m1.aspx?sNo=0000072); 冬瓜茶, 酸梅湯 and 仙草茶 from
  [Taipei Times, "Cool off with some summer drinks" (2001)](https://www.taipeitimes.com/News/feat/archives/2001/08/02/96817).
  Left out: 楊桃湯 (2 recipes), 甘蔗汁, 擂茶 and 苦茶 (no recipes), 青草茶, 杏仁茶 and 米漿 (no source calls them a
  drink), 愛玉 and 燒仙草 (觀光署 calls them desserts).
- **Winter tonic dishes (冬令進補):** five dishes that a published source names as eaten in Taiwan in winter or as a
  tonic, with enough YTower recipes: 薑母鴨 ("被當地民眾公認為嚴冬祛寒的食補料理優選", Chinese Wikipedia 薑母鴨), 羊肉爐
  ("羊肉爐常見於冬令進補料理", Wikipedia; "溫補養身", 觀光署; "Mutton hot pots fortified with Chinese herbs, which are
  especially popular in Taiwan on cold winter days", [Taipei Times, 2010-11-08](https://www.taipeitimes.com/News/taiwan/archives/2010/11/08/2003488015)),
  麻油雞 ("屬於熱補的油品…為剛生產完的孕婦進補", 觀光署; "Tonic hot pot, such as chicken soups with sesame oil",
  [Taipei Times, 2026-12-22](https://www.taipeitimes.com/News/taiwan/archives/2026/12/22/2003869905)), 燒酒雞
  ("燒酒雞是台灣常見的冬令進補食品", Wikipedia) and 藥燉排骨 ("普及於台灣市集販售的冬天豬肉進補製品", Wikipedia;
  觀光署 has a paragraph on it). Left out: 四神湯 (觀光署 names it only as what 刈包 stalls also sell; no source read
  calls it winter food) and 當歸鴨 (no source).
- **Night-market dishes and desserts:** eleven more that a published source names as a Taiwanese snack, with at
  least 3 YTower recipes: 胡椒餅, 小籠包, 豬血糕, 鹹水雞 (鹽水雞), 滷味, 油飯, 芋圓, 愛玉 and 燒仙草 from
  [交通部觀光署〈小吃飲品〉](https://www.taiwan.net.tw/m1.aspx?sNo=0000072), 地瓜球 from the list in Chinese Wikipedia's
  台灣小吃 article, and 米苔目 ("在台灣地區…普遍食用的傳統米食", Chinese Wikipedia 米篩目). Five photos were left out
  after looking at them (a 小籠包 photo of big 包子, black 小籠包, 地瓜球 rolled in seeds, plain 米苔目 noodles, grilled
  芋圓 on skewers), and 羊肉麻油飯 is not 油飯. Left out: 大腸麵線, whose YTower recipes are all 大腸蚵仔麵線 (they
  count as 蚵仔麵線, and Wikipedia treats it as a kind of 蚵仔麵線).
- **Not used:** icook and Cookpad, whose robots.txt disallows AI crawlers.
- **Polite crawling:** only paths robots.txt allows (`/recipe/`, `/img/`, sitemaps; never `/api/`), one request
  per second, every page cached so a rerun fetches nothing twice.

## Files

| File | |
| --- | --- |
| `dishes.json` | The 74 dishes: Chinese and English names, the names a recipe title may use, exclusions |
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

`source/` holds the inputs that are not crawled: the TFDA food composition database (`tfda-foods.json`), the 74
dishes with the TFDA foods in a serving as sold (`dishes-src.json`), and that serving's nutrition
(`dish-nutrition.json`), all under the same dish ids. The drinks' servings: a 700 ml cup of TFDA's 冬瓜茶, 木瓜牛奶,
烏梅汁 (for 酸梅湯) and 仙草蜜 (for 仙草茶); a 350 g bowl of 綠豆湯 or 紅豆湯 as 35–40 g dry beans, 25 g sugar and water
(water has no TFDA food and counts as nothing).
The winter tonic dishes: a bowl of 200 g duck (番鴨), goat meat with skin or chicken leg with bone, or 150 g pork
ribs, with their black sesame oil (15 g), mature ginger, jujubes, goji, tofu or greens, and 300 g of broth counted as
water; rice wine is not counted in a serving as sold (TFDA has no 米酒, and most of the alcohol cooks off).
The night-market dishes: TFDA's own 小籠包 (10 pieces, 220 g), 豬血糕 (with peanut powder and soy paste), 米苔目 (a
bowl with braised pork and sprouts), 芋圓 (with brown sugar syrup) and 檸檬愛玉凍 (a 700 ml cup); the rest from raw
parts: 胡椒餅 as dough, pork mince, scallion and lard (one bun, 367 kcal), 地瓜球 as sweet potato, its starch, sugar and
the oil it takes up (10 balls), 鹹水雞 as a drumstick with cauliflower and baby corn, 滷味 as dried tofu, kelp, blood
cake, bai ye tofu, an egg and cabbage, 油飯 as 80 g raw glutinous rice with pork, shiitake, dried shrimp and sesame
oil, and 燒仙草 as grass jelly with taro balls, peanuts and tapioca. Nothing outside `dataset/` and `explorer/` is needed.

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
| Ingredient lines | 4,116 free text | 4,116 parsed: name, quantity, unit, grams, role, English name |
| Lines with grams | – | 3,309 (80%); 565 give no amount (少許, 適量), the rest mostly count pieces with no known weight |
| Distinct ingredient names | 894 | 577 |
| Servings | none | estimated for 360 of 447 recipes (median 3) |
| Cooking time | none | estimated for all (median 32 min), waiting time apart |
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

Limits: the estimates are rough (gram weights of pieces and cups are typical values, not measured); 87 recipes
have no servings estimate because too few of their main ingredients have amounts.

## Part 3: CLIP representation (`embeddings/`)

`dataset/.venv/bin/python dataset/scripts/embed.py` encodes every photo and every recipe's short text with two
models of the same size (ViT-B/16, 512-d vectors, L2-normalised so a dot product is the cosine similarity):

| Key | Model | Text it reads |
| --- | --- | --- |
| `clip` | OpenAI CLIP ViT-B/16 (`openai/clip-vit-base-patch16` @ 57c2164) | `clip_text_en` |
| `cnclip` | Chinese-CLIP ViT-B/16 (`OFA-Sys/chinese-clip-vit-base-patch16` @ 36e679e) | `clip_text_zh` |

`embeddings/<key>.npz` holds `ids`, `image` (447×512), `text` (447×512), `dish_ids` and `dish_text` (one vector
per dish from a prompt: `a photo of Oyster omelette, a Taiwanese dish` / `一張蚵仔煎的照片，台灣小吃`).
Runs on an M2 with the Apple GPU (MPS) in about a minute once the models (about 1.4 GB) are downloaded, and on a
laptop CPU in a few minutes.
The environment is `dataset/.venv` (torch, transformers, pillow, numpy; not in git).

First comparison (447 photos):

| | CLIP (English) | Chinese-CLIP |
| --- | --- | --- |
| Photo → its own recipe's text, R@1 | 0.168 | **0.286** |
| R@5 | 0.470 | **0.698** |
| R@10 | 0.640 | **0.834** |
| Photo → dish name, zero-shot over 74 dishes, top-1 | 0.447 | **0.680** |
| top-5 | 0.783 | **0.915** |

(With the first 52 dishes and 303 photos: 0.548 and 0.749 top-1; with 58 dishes and 335 photos: 0.543 and 0.740;
with 63 dishes and 371 photos: 0.501 and 0.706.
The vectors of the earlier recipes did not change.)

"Own recipe" is strict: several recipes of the same dish look alike, so a photo matching another 蚵仔煎 recipe
counts as a miss. Chinese-CLIP is better on every measure, as expected for local dishes named in Chinese; the full
evaluation per search mode comes in part 4.

## Part 5: nutrition per recipe (`processed/nutrition.json`)

`python3 dataset/scripts/nutrition.py` counts every ingredient line with grams as a food in the TFDA food
composition database (`source/tfda-foods.json`, 2,213 foods): by exact TFDA name or alias (171 of 577
names), else through the hand-made table `ingredient_tfda.json` (224 names: 五花肉 → 豬帶皮腹脇肉, 糖 → 方糖,
doughs as 62% flour, cooked sticky rice as 45% raw rice…; water, ice, bones and tools count as nothing, and so do
the herbs, dried fruit and peel a drink is steeped in and strained from: 仙草乾, 山楂, 洛神花, 烏梅).
Nutrients are the food's per-100 g values times the grams; the recipe total ÷ its estimated servings gives a
serving. A recipe for the topping only (21 of them: 滷肉飯's pork, a bento's chicken leg) gets the rice of the dish
as sold added to each serving, and the page says so. Deep-frying oil (a line of more than 150 g of oil) is counted
at 10%, roughly what the food absorbs.

| | |
| --- | --- |
| Recipes with ≥ 80% of ingredient grams counted | 430 of 447 (median 100%) |
| Recipes with a per-serving value | 360 (the ones with a servings estimate) |
| kcal per serving, median | 427 |

Each dish also has its serving as sold (TFDA per ingredient, `source/dishes-src.json`). The site
shows the recipe's own serving when it has servings, ≥ 80% coverage and a value between half and twice the
dish's serving as sold (outside that, the servings estimate is most likely wrong: 鹽酥雞 at 249 or 1,333 kcal),
else the dish's serving. Limits: lines with no amount (少許, 適量) add nothing; brand sauces (牛頭牌燒烤醬)
and a few others have no TFDA match; serving counts are estimates. Rice wine counts as 紹興酒 in every recipe,
which makes the winter tonic recipes (燒酒雞 uses up to 2,200 cc) come out at 816 to 2,242 kcal a serving; 24 of the
27 with a servings estimate are then outside twice the serving as sold, and the site shows the dish's serving instead.

## Taste and texture (`taste.json`)

The recipes say little about how a dish tastes (甜 is in 14 of 303 recipe texts, mostly as a step: 炸至酥脆), so
`scripts/crawl_taste.py` reads what others wrote about each dish: the paragraph on it in
[交通部觀光署〈小吃飲品〉](https://www.taiwan.net.tw/m1.aspx?sNo=0000072) (38 of the dishes) and its Chinese Wikipedia
article in the Taiwan variant (69 dishes). Every sentence with one of the taste or texture words (甜, 鹹, 酸, 辣, 酥脆,
Q彈, 軟嫩, 綿密, 冰涼, 熱食, 清爽, 濃郁 and their variants) is a candidate: 519 of them.

Each candidate was then read by hand (`scripts/taste_reviewed.py` lists the ones kept). A sentence is kept only when
it says the dish as eaten in Taiwan has that taste or texture. Most were dropped: Wikipedia's 粽 and 水餃 articles
describe every region of China and beyond, 酸 is often 葡萄糖酸 or 硫酸鈣, and 甜 or 辣 often belongs to a sauce
(淋上甜辣醬). Two that looked right were about something else (外皮酥脆、內裡鬆軟 is grilled stinky tofu; 通常為熱食 is
Hong Kong's 紅豆沙). For the night-market dishes, 鮮甜 of meat is not sweet, the 小籠包 of 無錫 and 嵊州 are not
Taiwan's, and 米苔目 has none: its sources describe a soup and a shaved ice, its recipes here are mostly fried.
**65 tags for 33 dishes** are left, each with its sentence and source URL.

The search boosts dishes with a tag the query names (`酥脆的炸物`, `a sweet cold drink`) and the page shows the
sentence. The tags only add, never filter: 41 dishes have no tag at all and 蝦捲 and 蔥油餅 are crispy without any
source saying so here, so a missing tag says nothing. Wikipedia text is CC BY-SA 4.0; only single sentences are
quoted, with their source.

## English cooking steps (`processed/steps_en.json`)

The 1,807 steps of the 447 recipes, translated into English with Claude (an AI model) so the English page can
show the method: one English step for each Chinese step, in the same order, with amounts, temperatures and
times as written and the same English ingredient names as the page (油麵 → yellow noodles, 海山醬 → sweet red
sauce). Where the source is broken it says so (step 2 of `ytower-A03-0989` is only `甲、` and reads
"This step is missing from the original recipe"). A script checked that every recipe is there with the same
number of steps as `processed/recipes.json` and that no Chinese is left; no person has read every translation.
The 1,244 steps of the first 303 recipes were translated first; the 114 steps of the six drinks added later
(冬瓜茶, 木瓜牛奶, 酸梅湯, 仙草茶, 綠豆湯, 紅豆湯) the same way, with the page's English ingredient names, and so were
the 133 steps of the five winter tonic dishes and the 316 steps of the eleven night-market dishes.
The page falls back to the Chinese steps for any recipe whose counts don't match.

## Embedding map (`processed/space.json`)

`dataset/.venv/bin/python dataset/scripts/space.py` puts the 894 vectors of each model (447 photos and 447
texts together) on one 2-D map with t-SNE, and once more in 3-D (exact t-SNE, written in numpy: perplexity 30,
1,000 iterations, seed 0; under a minute for both models), for the page's 向量空間 / Embedding map. The 3-D
layout is turned so its widest spread runs left to right with the photos on the left, the view the page opens
on; turning changes no distance. Recipes of the same dish gather together, and photos and texts sit in two
separate regions (the "modality gap"): on both maps the 10 nearest points of every point are all the same kind
(photo or text), and about half are the same dish (2-D 0.48 Chinese-CLIP and 0.44 OpenAI CLIP, 3-D 0.49 and
0.45). It also records the mean cosines:

| | Photo · its own text | Photo · another recipe's text | Photo · another photo |
| --- | --- | --- | --- |
| Chinese-CLIP | 0.422 | 0.293 | 0.711 |
| OpenAI CLIP | 0.317 | 0.237 | 0.731 |

A photo is closer to any other photo than to its own recipe's text, which is why the search turns each list of
cosines into z-scores before mixing photo and text similarities.

## Known gaps

- Servings and cooking time aren't in the source's data; part 2 estimates them.
- Taste and texture are known for 33 of 74 dishes, from two sources.
- One photo per recipe; six dishes have fewer than 3 recipes. More photos per dish (e.g. CC-licensed ones from
  Wikimedia Commons) would help image search.

## Rights

Recipe text and photos belong to 楊桃文化 (YTower). They are used here only for this course project, are kept in
a private repository, and photos and pages are not committed. Every record keeps its source URL.

Rebuild: `python3 dataset/scripts/crawl_ytower.py` (about 10 minutes from scratch, seconds when cached), then
`preprocess.py`, `nutrition.py`, `embed.py`; and `crawl_taste.py` then `taste_reviewed.py` for `taste.json`.
