"""Part 4, multimodal retrieval over the 447 street food recipes, desserts, drinks and winter tonic dishes.

Every recipe has two vectors per model (dataset/embeddings/<model>.npz): its photo and its short text. A query is
encoded by the same model, so text and photos are compared in one space:

  text query   → recipe photos (cross-modal) and recipe texts (same modality)
  photo query  → recipe photos (same modality) and recipe texts (cross-modal)
  text + photo → both of the above, weighted

Cosine similarities from different pairs live on different scales (text↔text is always higher than text↔photo),
so each list of 447 scores is turned into z-scores before they are mixed. Structured data then does what CLIP
cannot: ingredients named in the query give a boost, and limits (time, people, calories, seafood, excluded
ingredients) filter. Every result says why it was found.
"""
from __future__ import annotations

import io
import json
import pathlib
import re
import threading
from dataclasses import dataclass, field
from statistics import median_high

import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATASET = ROOT / "dataset"

MODELS = {
    "cnclip": {"label": "Chinese-CLIP ViT-B/16", "name": "OFA-Sys/chinese-clip-vit-base-patch16",
               "revision": "36e679e65c2a2fead755ae21162091293ad37834", "max_length": 52},
    "clip": {"label": "OpenAI CLIP ViT-B/16", "name": "openai/clip-vit-base-patch16",
             "revision": "57c216476eefef5ab752ec549e440a49ae4ae5f3", "max_length": 77},
}
DEFAULT_MODEL = "auto"
# Is an uploaded photo food at all? CLIP always has a nearest dish, even for a photo of a cat, so the photo is also
# compared zero-shot with a few broad kinds of picture. The share of the probability that goes to the food prompts
# is its food score; under NOT_FOOD_BELOW the page warns that the results are only the closest matches.
FOOD_PROMPTS = {
    "cnclip": (["一張食物的照片", "一盤菜的照片", "一碗湯或麵的照片", "一杯飲料的照片", "一張小吃的照片"],
               ["一張動物的照片", "一張花或植物的照片", "一張人的照片", "一張風景的照片", "一張車子的照片",
                "一張建築物的照片", "一張文件或螢幕截圖", "一張日常用品的照片"]),
    "clip": (["a photo of food", "a photo of a plate of food", "a photo of a bowl of soup or noodles", "a photo of a drink",
              "a photo of a snack"],
             ["a photo of an animal", "a photo of a flower or a plant", "a photo of a person", "a photo of a landscape",
              "a photo of a car", "a photo of a building", "a photo of a document or a screenshot", "a photo of an everyday object"]),
}
NOT_FOOD_BELOW = 0.5
# The food diary takes a photo for one of the site's dishes when its guess (guess_dish's score) is at least this;
# under it, or when the photo is not food, Claude estimates the meal instead (estimate.py). Measured: see README.
SURE_DISH = 0.5
LOW_KCAL = 450          # a serving at or under this counts as "not too many calories"
HIGH_PROTEIN = 20       # grams per serving
INGREDIENT_BOOST = 0.8  # in z-score units, for a recipe that has every ingredient the query names
TASTE_BOOST = 0.5       # in z-score units, for a recipe whose dish has every taste or texture the query names
PLAUSIBLE = (0.5, 2.0)  # a recipe's kcal per serving, as a share of the dish's serving as sold, that is believed

# Is a text query about something the collection has at all? Scores are z-scores over the 447 recipes, so some recipe
# always comes first, even for "pizza". Raw cosines don't tell either: CLIP puts any food near any other food (墨西哥捲餅
# scored higher than half the real street food queries). So the query is compared, zero-shot, with "a photo of X"
# for the dishes here and for these other things; when one of them is clearly closer, the page says so. A query that
# names one of the collection's own categories (飲料, 甜點, 早餐…) or is part of a dish's name (茶, "tea") is about the
# collection, and is not asked: short ones like "飲料" or "a cold drink" are otherwise closer to "a photo of coffee"
# or "of a person" than to any one drink. Measured on 109 street food and drink queries and 47 others: see README.
# An uploaded photo is not asked this; food_score asks whether it is food at all (FOOD_PROMPTS).
OTHER_THINGS = [
    ("披薩", "pizza"), ("壽司", "sushi"), ("生魚片", "sashimi"), ("漢堡", "hamburger"), ("薯條", "french fries"), ("牛排", "steak"),
    ("義大利麵", "spaghetti"), ("蛋糕", "cake"), ("冰淇淋", "ice cream"), ("韓式泡菜鍋", "kimchi stew"), ("韓式拌飯", "bibimbap"),
    ("墨西哥塔可", "tacos"), ("沙拉", "salad"), ("咖哩飯", "curry rice"), ("日式拉麵", "ramen"), ("越南河粉", "pho"), ("可頌麵包", "croissant"),
    ("甜甜圈", "donut"), ("三明治", "sandwich"), ("天婦羅", "tempura"), ("西班牙海鮮燉飯", "paella"), ("餅乾", "cookies"), ("烤雞", "roast chicken"),
    ("貓", "cat"), ("狗", "dog"), ("人", "person"), ("汽車", "car"), ("手機", "mobile phone"), ("電腦", "computer"), ("建築物", "building"),
    ("風景", "landscape"), ("文件", "document"), ("花", "flower"), ("運動", "sports"),
    ("咖啡", "coffee"), ("啤酒", "beer"), ("果汁", "fruit juice"), ("紅酒", "red wine"), ("可樂", "cola"),
]
OFF_TOPIC_MARGIN = {"text": 0.03}  # how much closer another thing must be
NEUTRAL_TEXT = ("台灣小吃", "Taiwanese street food")  # what CLIP reads when a query has only limits

# ------------------------------------------------------------------------------------------------ ingredients

AROMATICS = {"蔥", "蒜", "薑", "辣椒", "紅蔥頭", "香菜", "九層塔", "蒜苗", "蔥白", "乾辣椒", "青蔥", "芹菜"}
SEAFOOD_WORDS = ("蚵", "蝦", "魚", "鱔", "花枝", "魷", "鎖管", "小卷", "蟹", "蛤", "干貝", "海鮮", "甜不辣", "魩")
# Stock powders and sauces made from fish: they count when someone says "no seafood", but don't make a seafood dish.
FISH_SEASONINGS = {"柴魚片", "柴魚精", "鰹魚粉", "魚露"}
# Pork without 豬 in its name. TFDA files sausages, meatballs and braised mince outside its meat category.
PORK_CUTS = {"五花肉", "五花肉排", "排骨", "大腸", "帶骨里肌排"}
PORK_PRODUCTS = {"香腸", "臘腸", "臘肉", "貢丸", "貢丸湯", "肉羹", "赤肉羹", "肉燥", "五香肉燥", "魚香肉燥", "紅燒肉", "紅糟肉片",
                 "肉鬆", "海苔芝麻肉鬆", "火腿丁", "培根末", "培根片", "辣肉醬罐"}
GROUPS = {
    # group: (words in a query that mean it, test on an ingredient name and its TFDA category)
    "chicken": (("雞肉", "雞腿", "雞胸", "chicken"), lambda n, c: "雞" in n and c == "肉類"),
    "pork": (("豬肉", "豬", "pork"), lambda n, c: n in PORK_CUTS | PORK_PRODUCTS or ("豬" in n and n != "豬油")),
    "beef": (("牛肉", "beef"), lambda n, c: "牛" in n and c == "肉類"),
    "seafood": (("海鮮", "海產", "seafood"), lambda n, c: n != "魚香肉燥" and (c == "魚貝類" or any(w in n for w in SEAFOOD_WORDS))),
    "fish": (("魚", "fish"), lambda n, c: "魚" in n and n != "魚香肉燥"),
    "shrimp": (("蝦", "shrimp", "prawn"), lambda n, c: "蝦" in n),
    "oyster": (("蚵仔", "蚵", "牡蠣", "oyster"), lambda n, c: "蚵" in n or "牡蠣" in n),
    "egg": (("雞蛋", "蛋", "egg"), lambda n, c: c == "蛋類" or n in ("雞蛋", "水煮蛋", "滷蛋", "皮蛋", "鹹蛋", "鹹蛋黃", "蛋黃", "蛋白")),
    "vegetable": (("蔬菜", "青菜", "菜", "vegetable", "veggie", "greens"), lambda n, c: c in ("蔬菜類", "菇類", "藻類") and n not in AROMATICS | {"枸杞", "茴香", "小茴香"}),
    "rice": (("米飯", "米", "飯", "rice"), lambda n, c: re.search("飯|粥|(?<![玉蝦])米(?![酒醋醬腸])", n)),
    "noodle": (("麵條", "麵", "noodle", "noodles"), lambda n, c: re.search("麵(?![麵粉糰包糊])", n)),
    "tofu": (("豆腐", "豆干", "tofu"), lambda n, c: "豆腐" in n or "豆干" in n or n == "豆花"),
    "soy sauce": (("醬油", "soy sauce"), lambda n, c: "醬油" in n),
}
# Made with a group, but not what someone looking for it means: these only count when it is to be left out.
MADE_WITH = {
    "pork": {"豬油", "滷肉汁", "蒜香滷肉汁", "大骨湯", "大骨高湯", "糯米腸", "餛飩", "水餃", "肉粽"},
    "beef": {"牛脂肪"},
    "chicken": {"雞粉", "雞油", "生雞油", "雞骨"},
    "seafood": {"蠔油"}, "oyster": {"蠔油"},
    "egg": {"美乃滋", "沙拉醬", "千島醬", "千島沙拉醬"},
    "rice": {"白飯", "糯米腸", "肉粽"},  # 白飯: see `written` in Engine
    "noodle": {"板條"},
}
MEAT = {"肉", "肉類", "meat"}

# Vegetarian or not, from every ingredient line (seasonings and stocks too: 高湯, 豬油, 蠔油 and 柴魚 make a dish not
# vegetarian). 素 before a name (素肉燥) is the vegetarian version. 五辛 are the five pungent plants that Buddhist
# vegetarians in Taiwan also leave out: onion, garlic, scallion, chives and shallots, in any form. Bought dumplings,
# wontons and zongzi (水餃 in 麻醬水餃) count as meat. Only the recipe's ingredient list is read: a bought stinky tofu
# brine or sauce may still not be vegetarian, and the page says so.
# The labels are those of the Ministry of Health and Welfare's rules for food sold as vegetarian (包裝食品宣稱為素食之
# 標示規定): 全素 (vegan) is plant food without 五辛; 蛋素, 奶素 and 奶蛋素 add eggs, dairy or both, still without 五辛;
# 植物五辛素 is meatless food with 五辛. A filter takes its own label and the stricter ones.
DIETS = ("vegan", "egg", "dairy", "vegetarian", "pungent")  # 全素, 蛋素, 奶素, 奶蛋素, 五辛素: strictest first
ACCEPTS = {"vegan": {"vegan"}, "egg": {"vegan", "egg"}, "dairy": {"vegan", "dairy"},
           "vegetarian": {"vegan", "egg", "dairy", "vegetarian"}, "pungent": set(DIETS)}
FLESH = re.compile(r"肉(?!桂|豆蔻)|雞(?!蛋)|豬|牛(?!奶|乳)|羊|鴨(?!蛋)|魚|蝦|蚵|蟹|蛤|鱔|魷|中卷|干貝|高湯|湯頭|滷汁|羹|貢丸|香腸|臘|培根|火腿|甜不辣|蠔油|水餃(?!皮)|餛飩(?!皮)|粽(?![葉繩])|糯米腸")
EGG = re.compile(r"蛋(?!白質)|美乃滋|沙拉醬|千島")
DAIRY = re.compile(r"(?<![豆椰])奶(?!精|茶專用)|(?<![腐豆])乳|起司|起士|乾酪|青醬")  # 青醬: basil pesto, with cheese and garlic
PUNGENT = re.compile(r"蔥|蒜|韭|蕎(?!麥)|興渠|青醬")  # 蕎 is 蕎頭 (Chinese onion), not buckwheat (蕎麥)
# What the query says, in this order (五辛素 first: 素的 in 五辛素的 is no other word; 蛋奶素 before 奶素); the strictest
# that matches wins. English words take Taiwan's meaning too: vegan is 全素, vegetarian 奶蛋素, both without 五辛.
DIET_WORDS = [
    ("pungent", r"(?:植物)?五辛素"),
    ("vegan", r"全素|純素|(?<![a-z])vegan(?![a-z])"),
    ("vegetarian", r"蛋奶素|奶蛋素|(?<![a-z])(?:lacto[- ]?ovo|ovo[- ]?lacto)[- ]vegetarian(?![a-z])"),
    ("egg", r"蛋素|(?<![a-z])ovo[- ]vegetarian(?![a-z])"),
    ("dairy", r"奶素|(?<![a-z])lacto[- ]vegetarian(?![a-z])"),
    ("vegetarian", r"素食|吃素|素的|(?<![a-z])(?:vegetarian|veggie)(?![a-z])"),
]
# What a bought ingredient of a meatless recipe may hide, which its name doesn't say
CAUTIONS = {
    "creamer": r"奶精",                          # non-dairy creamer often has sodium caseinate, from milk
    "turnip_cake": r"^蘿蔔糕$",                   # bought turnip cake often has dried shrimp, pork or fried shallots
    "lard": r"紅蔥油|紅蔥頭?酥|油蔥酥|燒餅麵糰",    # fried shallots and flaky dough are often made with lard
    "gelatin": r"膠凍粉",                         # jelly powder may be gelatin
    "garlic_sauce": r"甜辣醬|辣椒醬",              # often made with garlic
    "rennet": r"乾酪|起司|起士",                  # cheese may be made with animal rennet
    "brine": r"^臭豆腐$",                         # the brine of bought stinky tofu may have shrimp or meat
    "alcohol": r"酒|味醂",                        # strict Buddhist vegetarians leave out alcohol too
}
NO_PUNGENT = r"不(?:吃|要|含|加)?五辛|沒有五辛|(?<![a-z])(?:no|without) (?:onions? (?:or|and) garlic|garlic (?:or|and) onions?|pungent)(?![a-z])"
# Other words for an ingredient that no recipe uses.
SHORT_FOR = {"牛": "牛肉", "雞": "雞肉", "羊": "羊肉", "蝦子": "蝦", "白米飯": "白飯"}
IN_CHINESE = {"cilantro": "香菜", "sesame": "芝麻", "green onion": "蔥", "spring onion": "蔥", "chilli": "辣椒",
              "spicy": "辣", "white rice": "白飯"}
# Names with another food's name in them: onions and shallots are not scallions, soy milk is not milk.
LOOK_ALIKES = {"蔥": "洋蔥|紅蔥|油蔥", "糖": "無糖", "milk": "soy milk"}
# Taste and texture words in a query (dataset/taste.json has which dishes are described so, and by whom). Not 酸菜,
# 甜辣醬, 冰糖, 熱量 or 甜不辣, which are things, not tastes.
TASTE_WORDS = {
    "sweet": r"(?<!不)甜(?![辣椒不])|(?<![a-z])sweet(?![a-z])",
    "salty": r"(?<!不)鹹|(?<![a-z])(?:salty|savou?ry)(?![a-z])",
    "sour": r"(?<!不)酸(?!菜|辣湯)|(?<![a-z])(?:sour|tangy)(?![a-z])",
    "spicy": r"(?<![不甜])辣(?!椒醬)|(?<![a-z])spicy(?![a-z])",
    "crispy": r"酥脆|香酥|(?<![a-z])(?:crispy|crunchy|crisp)(?![a-z])|[酥脆](?![皮餅])",
    "chewy": r"[QＱ]彈?|彈牙|嚼勁|咬勁|(?<![a-z])(?:chewy|springy|bouncy)(?![a-z])",
    "tender": r"軟嫩|滑嫩|鮮嫩|嫩|(?<![a-z])tender(?![a-z])",
    "smooth": r"綿密|滑順|濃稠|(?<![a-z])(?:smooth|creamy|silky)(?![a-z])",
    "cold": r"冰涼|冰鎮|冰的|冰(?![糖塊箱淇])|涼(?!拌)|消暑|解渴|夏天|(?<![a-z])(?:cold|iced|chilled|cool(?:ing)?|summer)(?![a-z])",
    "hot": r"熱騰騰|熱呼呼|熱(?!量|狗)|暖|冬天|(?<![a-z])(?:hot(?! dog)|warm(?:ing)?|winter)(?![a-z])",
    "light": r"清爽|爽口",
    "rich": r"濃郁|濃厚|香濃|重口味|(?<![a-z])(?:rich|hearty)(?![a-z])",
}

CATEGORY_WORDS = {
    "soup": ("湯", "soup"), "noodles": ("麵食",), "rice": ("飯類",), "breakfast": ("早餐", "breakfast"),
    "dessert": ("甜點", "甜品", "dessert"), "drink": ("飲料", "飲品", "熱飲", "冷飲", "drink", "beverage"), "snack": ("點心", "小點", "snack"),
    "congee": ("粥", "congee", "porridge"), "dumplings": ("餃", "dumpling"), "bento": ("便當", "bento"),
}


def singular(word: str) -> str:
    """eggs → egg, tomatoes → tomato, anchovies → anchovy; of several words, the last one."""
    return re.sub(r"(?<=[osxh])es$|(?<=[^s])s$", "", re.sub(r"ies$", "y", word))


def mentions(word: str) -> str:
    """A pattern for a word in a sentence. English words count whole, so that "eggplant" doesn't ask for egg."""
    return rf"(?<![a-z]){re.escape(word)}(?:e?s)?(?![a-z])" if word.isascii() else re.escape(word)


# ------------------------------------------------------------------------------------------------ reading a request

ZH_DIGITS = {char: value for value, char in enumerate("零一二三四五六七八九")} | {"兩": 2}
ZH_UNITS = {"十": 10, "百": 100, "千": 1000}
EN_NUMBERS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "ten": 10, "fifteen": 15, "twenty": 20,
              "thirty": 30, "forty": 40, "sixty": 60, "ninety": 90}
NUMBER = rf"(?:\d+(?:\.\d+)?|[零一二兩三四五六七八九十百千]+|(?<![a-z])(?:{'|'.join(EN_NUMBERS)})(?![a-z]))"

# What makes a number a limit. "不超過 30 分鐘" and "30 分鐘以內" are at most, "30 分鐘以上" is at least.
AT_MOST = (r"不(?:要|能|會|可以?)?超過|別超過|不到|不[高大多]於|[少低小]於|最多|至多|頂多|在|(?<![a-z])(?:"
           r"(?:no|not|\w*n['’]t)(?: \w+)?? (?:more|longer|higher) than|at most|(?:in )?(?:less|fewer) than|(?:in )?under|"
           r"below|within|up to|max(?:imum)?(?: of)?|in)(?![a-z])")
AT_LEAST = (r"不[少低小]於|超過|[多高大]於|至少|最少|起碼|(?<![a-z])(?:"
            r"(?:no|not) (?:less|fewer) than|at least|(?:more|longer|higher) than|over|above|min(?:imum)?(?: of)?)(?![a-z])")
OR_LESS = r"以內|之內|以下|之下|左右|內|(?:or|and) (?:less|fewer|under|below)(?![a-z])|max(?![a-z])"
OR_MORE = r"以上|起跳|(?:or|and) (?:more|over|above|longer|up)(?![a-z])|\+"

WITHOUT_ZH = (r"(?:不太?(?:要|想要?|能|敢|可以|喜歡|愛)?(?:加|放|吃|含有?|有)|不想?要|不太?喜歡|不愛|討厭|別[加放]|沒[有加放]|避開|避免"
              r"|不會?(?=辣))(?:任何)?")
WITHOUT = (rf"(?:{WITHOUT_ZH}|(?<![a-z])(?:without|no|not containing|(?:not|non)(?=[ -]spicy)|avoid(?:ing)?|exclud(?:e|ing)|"
           r"except(?: for)?|(?:any|every)thing but|free of|(?:i )?(?:hate|dislike|(?:(?:do|does)(?: not|n['’]?t)|can(?:not|['’]?t)) "
           r"(?:eat|want|like|have|contain|include)(?: to eat)?))(?![a-z])(?: (?:any|the)(?![a-z]))?)[\s-]*"
           r"(?:(?!(?:and|or|but|with|for|in)(?![a-z]))[a-z-]+ )??")  # one word may come between: no fried chicken
WORD_ENDS = (r"(?=\s*(?:$|[，,。、.！!？?；;]|以及|還有|料理|食物|菜色|過敏)|[的和跟與及或但而也都類味子喔啦嗎呢]|(?<![a-z])\s"
             r"|\s+(?:and|or|nor|but|for|with|that|which|please|in)(?![a-z]))")
AND = (r"(?:(?:類|子)?\s*(?:、|以及|還有|和|跟|與|及|或者?)\s*"
       r"|(?<=[a-z])(?:\s*,\s*(?:(?:and|or|nor)\s+)?|\s+(?:and|or|nor)\s+)(?:any |no )?)")
# Everyday words with a food's character in them: 一道菜 doesn't ask for vegetables, nor 晚飯 for rice.
NOT_FOOD = r"蛋白質|(?:道|台灣|家常|客家)菜|的菜(?![\u4e00-\u9fff])|菜[色單餚]|[早午晚吃]飯|飯後"


def to_number(text: str) -> int | None:
    """30, 三十五, 一百二十, thirty."""
    if text[0].isdigit():
        return round(float(text)) or None
    if text.lower() in EN_NUMBERS:
        return EN_NUMBERS[text.lower()]
    total = digit = 0
    for char in text:
        if char in ZH_UNITS:
            total, digit = total + (digit or 1) * ZH_UNITS[char], 0
        else:
            digit = ZH_DIGITS[char]
    return total + digit or None


def in_minutes(text: str) -> str:
    """The text with each duration as "N 分鐘", so that one rule reads the limit: 半小時, 一個半小時, 1 小時 30 分, an hour."""
    def write(match: re.Match) -> str:
        hours = match["hours"]
        hours = 1 if hours.lower() in ("a", "an") else float(hours) if hours[0].isdigit() else to_number(hours) or 0
        minutes = 30 if match["half"] or match["and_half"] else to_number(match["rest"]) or 0 if match["rest"] else 0
        return f"{round(hours * 60) + minutes} 分鐘"

    text = re.sub(r"(?<![a-z])half(?: an |[- ])hour(?![a-z])", "30 分鐘", text, flags=re.I)
    text = re.sub(rf"(?P<hours>{NUMBER}|(?<![a-z])an?(?= ))[\s-]*個?(?P<half>半)?\s*(?:小時|鐘頭|(?:hours?|hrs?)(?![a-z]))"
                  rf"(?:(?P<and_half>半)|\s*(?P<rest>{NUMBER})\s*分鐘?)?", write, text, flags=re.I)
    text = re.sub(r"半個?(?:小時|鐘頭)", "30 分鐘", text)
    # 分 on its own only after digits or before 內: 十分酥脆 is "very crispy"
    return re.sub(rf"(\d\d+|{NUMBER}(?=\s*分[以之]?內))\s*分(?!鐘|之[^內]|熟|飽)", r"\1 分鐘", text, flags=re.I)


def food_list(names: list[str], other_words: set[str]) -> str:
    """A pattern for what follows 不要 or "without": a food, or several (牛肉、豬肉和蝦, "pork, beef or shrimp"). Part of
    a Chinese name will do (芝麻 for 白芝麻), but like a single character only where the word ends: 不要油炸 doesn't
    rule out oil."""
    def either(words) -> str:
        return "|".join(re.escape(word) for word in sorted(words, key=lambda word: (-len(word), word)))

    known = other_words | set(names)
    parts = {name[i:j] for name in names for i in range(len(name)) for j in range(i + 2, len(name) + 1)}
    parts |= {word for word in known if len(word) == 1} | set("辣奶豆湯菇筍茶")
    food = (rf"(?:{either(w for w in known if not w.isascii() and len(w) > 1)}|(?:{either(parts)}){WORD_ENDS}"
            rf"|(?<![a-z])(?:{either(w for w in known if w.isascii())})(?:e?s)?(?![a-z]))")
    return rf"{food}(?:{AND}{food}{WORD_ENDS})*"


@dataclass
class Parsed:
    """What the query says beyond what CLIP reads: ingredients, limits, and the text left for CLIP."""
    clip_text: str
    groups: list[str] = field(default_factory=list)        # ingredient groups to boost
    ingredients: list[str] = field(default_factory=list)   # exact ingredient names to boost
    exclude: list[str] = field(default_factory=list)       # ingredient words to filter out
    max_minutes: int | None = None
    people: int | None = None
    max_kcal: int | None = None
    min_protein: int | None = None
    seafood: bool | None = None
    category: str | None = None
    diet: str | None = None                                  # one of DIETS
    no_pungent: bool | None = None                           # no onion, garlic, scallion, chives, shallots (old links)
    tastes: list[str] = field(default_factory=list)        # taste and texture tags to boost
    by_claude: list[str] = field(default_factory=list)     # excluded words Claude read and the rules had missed

    def chips(self, name=lambda zh: {"zh": zh, "en": zh}) -> list[dict]:
        """Language-neutral: the page writes the label. `name` gives an ingredient's Chinese and English names."""
        out = [{"key": f"group:{g}", "kind": "boost", "type": "group", "value": g} for g in self.groups]
        out += [{"key": f"ing:{n}", "kind": "boost", "type": "ing", "value": name(n)} for n in self.ingredients]
        out += [{"key": f"taste:{tag}", "kind": "boost", "type": "taste", "value": tag} for tag in self.tastes]
        for key in ("max_minutes", "people", "max_kcal", "min_protein", "seafood", "category", "diet", "no_pungent"):
            if getattr(self, key):
                out.append({"key": key, "kind": "filter", "type": key, "value": getattr(self, key)})
        out += [{"key": f"exclude:{w}", "kind": "filter", "type": "exclude", "value": w,
                 **({"by": "claude"} if w in self.by_claude else {})} for w in self.exclude]
        return out


def parse_query(text: str, ingredient_names: list[str], foods: str) -> Parsed:
    """Rule-based reading of the limits in a Chinese or English request. The matched phrases are removed from the
    text CLIP reads, since CLIP has no idea what "30 分鐘以內" means but is distracted by it. `foods` is the pattern
    from `food_list`."""
    parsed = Parsed(clip_text=text)
    # other ways to say the same: 有沒有 and 要不要 only ask, an allergy and 除了…以外 are a "without"
    rest = re.sub(r"有沒有|(.)不\1以?", " ", text)
    rest = re.sub(rf"對?({foods})過敏", r"不吃\1，", rest, flags=re.I)
    rest = re.sub(rf"除了?((?>{foods}))(?!(?:[以之]?外)?的?[，,\s]*(?:還|也))(?:[以之]?外)?的?", r"不吃\1，", rest, flags=re.I)
    rest = re.sub(r"(?<![a-z])(?:(?:i['’]?m |i am )?allerg(?:ic|y|ies) to(?![a-z])|(?:(?:i )?have an? )?([a-z]+)(?:[- ]free(?! of)| allerg(?:y|ies))(?![a-z]))",
                  lambda match: f"without {match[1] or ''} ", rest, flags=re.I)
    rest = in_minutes(rest)

    def cut(pattern: str) -> re.Match | None:
        nonlocal rest
        match = re.search(pattern, rest, re.I)
        if match:
            rest = rest[:match.start()] + " " + rest[match.end():]
        return match

    def limit(before: str, unit: str, after: str = "", said: bool = False) -> tuple[int | None, str] | None:
        """Cuts the first number with this unit, with the words around it that make it a limit. Returns the number,
        and "most", "least" or "" when nothing says which. With `said`, only a number with such a word counts."""
        nonlocal rest
        for match in re.finditer(rf"{before}\s*(?:(?:(?P<least>{AT_LEAST})|(?P<most>{AT_MOST}))\s*)?(?:大?約|大概)?\s*(?P<number>{NUMBER})[\s-]*{unit}"
                                 rf"(?:\s*(?:(?P<more>{OR_MORE})|(?P<less>{OR_LESS})))?{after}", rest, re.I):
            way = "least" if match["least"] or match["more"] else "most" if match["most"] or match["less"] else ""
            if way or not said:
                rest = rest[:match.start()] + " " + rest[match.end():]
                return to_number(match["number"]), way
        return None

    # time: 30 分鐘內, 不超過半小時, no more than 30 minutes. There is no filter for "at least 30 minutes".
    if found := limit(r"(?:(?:製作|烹調|料理|準備|所需)?時間|(?<![a-z])(?:(?:that|which) )?(?:takes?|taking|ready|done|made|cooks?)(?![a-z]))?",
                      r"(?:分鐘|min(?:ute)?s?(?![a-z]))", r"(?:就?[能可]以?(?:完成|做好|煮好|上桌))?"):
        parsed.max_minutes = found[0] if found[1] != "least" else None
    elif cut(r"簡單快速|快速|很快|(?<![a-z])(?:quick(?:ly)?|fast)(?![a-z])(?! food)"):
        parsed.max_minutes = 30

    # calories: 500 大卡以下, 熱量低於 500, under 400 calories, 熱量不要太高
    heat = r"(?:熱量(?:控制)?|卡路里|(?<![a-z])calories?(?![a-z]))"
    if found := (limit(rf"(?:(?:每[份人]|一份)的?)?{heat}?", r"(?:大卡|千卡|卡路里|卡(?!士)|(?:kcal|cal(?:orie)?s?)(?![a-z]))", r"(?: (?:per|a) serving)?")
                 or limit(heat, "", said=True)):
        parsed.max_kcal = found[0] if found[1] != "least" else None
    elif cut(r"(?:熱量|卡路里|calories?)\s*(?:不要太高|不要太多|別太高|不高|低|少|較低)|低(?:熱量|卡|脂)|不要太[油胖]|清淡|健康"
             r"|low(?:er)?[- ](?:in )?cal(?:orie)?s?|not too many calories|fewer calories|(?<![a-z])(?:light|healthy)(?![a-z])(?! soy)"):
        parsed.max_kcal = LOW_KCAL

    # protein: 蛋白質 30 克以上, at least 30 g of protein, 高蛋白. There is no filter for "at most".
    grams = r"(?:公克|克|g(?:rams?)?(?![a-z]))"
    if found := (limit("", rf"{grams}\s*(?:以上)?的?\s*(?:of )?(?:蛋白質|protein)")
                 or limit(r"(?:蛋白質(?:含量)?|protein)", grams)):
        parsed.min_protein = found[0] if found[1] != "most" else None
    elif cut(r"高蛋白質?|蛋白質(?:含量)?[高多]|high[- ](?:in )?protein"):
        parsed.min_protein = HIGH_PROTEIN

    # vegetarian: 全素, 蛋素, 奶素, 奶蛋素, 素食, 五辛素, vegan. 不吃五辛 is at least 奶蛋素, which has no 五辛
    said = ["vegetarian"] if cut(NO_PUNGENT) else []
    for diet, pattern in DIET_WORDS:
        if cut(pattern):
            said.append(diet)
            while cut(pattern):
                pass
    if said:
        parsed.diet = min(said, key=DIETS.index)

    # people: 適合兩個人吃, 2 人份, for two people
    if match := (cut(rf"(?:適合)?(?P<number>{NUMBER})\s*個?(?:人份|人吃|人)(?:吃|食用)?")
                 or cut(rf"(?:(?<![a-z])for\s+)?(?P<number>{NUMBER})[\s-]*(?:people|persons?)(?![a-z])")
                 or cut(rf"(?<![a-z])for\s+(?P<number>{NUMBER})(?![a-z])")):
        parsed.people = to_number(match["number"])

    # excluded ingredients: 不要香菜, 不吃牛肉、豬肉, without pork or shrimp
    while match := cut(rf"{WITHOUT}(?P<foods>{foods})(?:類|子|味)?"):
        parsed.exclude += [word for word in re.split(AND, match["foods"], flags=re.I) if word not in parsed.exclude]
    # 不要油炸, 不要太辣, "without bones": no ingredient to filter on, but CLIP would read it as a wish
    while cut(rf"(?:{WITHOUT_ZH})[一-鿿]{{1,4}}?{WORD_ENDS}|(?<![a-z])(?:without|no) (?!more|less|later|longer|need)[a-z]+"):
        pass

    # seafood as a must-have and dish type
    if re.search(r"海鮮|海產|seafood", rest, re.I) and "海鮮" not in parsed.exclude:
        parsed.seafood = True
    for category, words in CATEGORY_WORDS.items():
        if any(re.search(mentions(word), rest, re.I) for word in words):
            parsed.category = category if category in ("dessert", "drink", "breakfast", "bento", "congee") else None
            if parsed.category:
                break

    # taste and texture: CLIP still reads the words, the tags only add to the dishes described so
    parsed.tastes = [tag for tag, pattern in TASTE_WORDS.items() if re.search(pattern, rest, re.I)]

    # ingredients to boost: exact names from the recipes first (longest first), then groups
    taken = re.sub(NOT_FOOD, " ", rest)
    for name in sorted(ingredient_names, key=len, reverse=True):
        if len(name) >= 2 and name in taken:
            parsed.ingredients.append(name)
            taken = taken.replace(name, " ")
    for group, (words, _) in GROUPS.items():
        for word in sorted(words, key=len, reverse=True):
            if re.search(mentions(word), taken, re.I) and not any(word in e or e in word for e in parsed.exclude):
                if group not in parsed.groups:
                    parsed.groups.append(group)
                taken = re.sub(mentions(word), " ", taken, flags=re.I)
                break
    # an exact name that is also a group word (雞蛋) only needs the group
    parsed.ingredients = [n for n in parsed.ingredients if not any(n in GROUPS[g][0] for g in parsed.groups)]
    # with seafood as a filter every result has it, so boosting it adds nothing
    if parsed.seafood and "seafood" in parsed.groups:
        parsed.groups.remove("seafood")

    pieces = []
    for piece in re.split(r"[，,。、；;！!？?]+|(?<![A-Za-z])\s+|\s+(?![A-Za-z])", rest):
        piece = piece.strip()
        piece = re.sub(r"^(我想找|我想吃|我想要|希望找|希望|想找|想吃|請幫我找|幫我找|找)(一道|一個|一份)?", "", piece)
        piece = re.sub(r"^(而且|並且|且|和|跟|的|又|還有|但是?|要有?)+|(而且|並且|且|和|跟|又|但)+$", "", piece)
        if piece and piece.lower() not in ("的", "吃", "我", "請問", "料理", "製作時間", "時間", "熱量", "please"):
            pieces.append(piece)
    if all(piece.isascii() for piece in pieces):
        clip_text = re.sub(r"^(i want|i'd like|i would like|i'm looking for|looking for|find me|show me|find|do you have|is there|are there)( to eat)?( a| an| some| any)?\s+", "",
                           ", ".join(pieces), flags=re.I)
        clip_text = re.sub(r"(,\s*)?\b(that|which|in|and|with|for)\s*$", "", clip_text, flags=re.I).strip(" ,")
    else:
        clip_text = "，".join(pieces)
    # only limits, nothing to describe: every recipe is street food
    parsed.clip_text = clip_text or NEUTRAL_TEXT[0 if re.search(r"[\u4e00-\u9fff]", text) else 1]
    return parsed


# ------------------------------------------------------------------------------------------------ the engine

def zscore(values: np.ndarray) -> np.ndarray:
    return (values - values.mean()) / (values.std() + 1e-9)


def written(line: dict) -> str:
    """An ingredient as its recipe writes it, without the amount: "鮮蚵 100g" → 鮮蚵."""
    return line["raw"].rsplit(" ", 1)[0]


def bare(name: str, food: str) -> str:
    """The name to look for a food in: without its look-alikes."""
    return re.sub(LOOK_ALIKES[food], "", name) if food in LOOK_ALIKES else name


def percentile_rank(values: np.ndarray) -> np.ndarray:
    """Share of recipes this one beats, 0..1."""
    order = values.argsort().argsort()
    return order / max(len(values) - 1, 1)


class Engine:
    def __init__(self) -> None:
        self.recipes = json.loads((DATASET / "processed/recipes.json").read_text(encoding="utf-8"))
        self.index = {r["id"]: i for i, r in enumerate(self.recipes)}
        self.dishes = {d["id"]: d for d in json.loads((DATASET / "dishes.json").read_text(encoding="utf-8"))["dishes"]}
        nutrition = json.loads((DATASET / "processed/nutrition.json").read_text(encoding="utf-8"))
        self.recipe_nutrition = nutrition["recipes"]
        self.dish_nutrition = nutrition["dishes"]
        tfda = {f["id"]: f for f in json.loads((DATASET / "source/tfda-foods.json").read_text(encoding="utf-8"))}
        taste = json.loads((DATASET / "taste.json").read_text(encoding="utf-8"))
        self.taste_tags, self.taste_sources = taste["tags"], taste["sources"]
        self.taste = {dish: {entry["tag"]: entry for entry in entries} for dish, entries in taste["dishes"].items()}

        # the cooking steps in English, one list per recipe, one step per Chinese step (see dataset/README.md)
        steps_en = DATASET / "processed/steps_en.json"
        self.steps_en = json.loads(steps_en.read_text()) if steps_en.exists() else {}
        self._food_vectors: dict[str, tuple[np.ndarray, int]] = {}

        self.vectors = {}
        for key in MODELS:
            data = np.load(DATASET / f"embeddings/{key}.npz")
            assert list(data["ids"]) == [r["id"] for r in self.recipes], f"{key}.npz is out of date"
            self.vectors[key] = {"image": data["image"], "text": data["text"],
                                 "dish_ids": [str(d) for d in data["dish_ids"]], "dish_text": data["dish_text"]}

        # per recipe: ingredient names, groups, serving numbers
        self.ingredient_names = sorted({line["name"] for r in self.recipes for line in r["ingredients"]})
        self.en_of: dict[str, str] = {}
        for r in self.recipes:
            for line in r["ingredients"]:
                if line.get("en") and line["name"] not in self.en_of:
                    self.en_of[line["name"]] = line["en"]
        self.meta = []
        for recipe in self.recipes:
            items = {item["name"]: item for item in self.recipe_nutrition[recipe["id"]]["items"]}
            lines = [line for line in recipe["ingredients"] if line["role"] != "tool"]
            names = [line["name"] for line in lines]
            real = [line["name"] for line in lines if not written(line).startswith("素")]  # 素肉燥 is a vegetarian 肉燥
            groups: dict[str, list[str]] = {}
            for name in real:
                tfda_id = items.get(name, {}).get("tfda_id")
                category = tfda[tfda_id]["category"] if tfda_id else ""
                for group, (_, test) in GROUPS.items():
                    if test(name, category):
                        groups.setdefault(group, []).append(name)
            # where to look for what is to be left out: the recipe's own wording, and what the dish is called
            wordings = {*names, *map(written, lines)}
            if "飯" in recipe["title"] and "rice" not in groups:
                wordings.add("白飯")  # a recipe for the topping alone doesn't list the rice
            kind = {n: tfda[items[n]["tfda_id"]]["category"] if items.get(n, {}).get("tfda_id") else "" for n in real}
            flesh = any(FLESH.search(n) or kind[n] in ("肉類", "魚貝類") for n in real)
            eggs = any(EGG.search(n) or kind[n] == "蛋類" for n in real)
            dairy = any(DAIRY.search(n) or kind[n] == "乳品類" for n in real)
            # 蔥蛋餅 lists only 攤餅 and 雞蛋: the scallion is in the bought pancake, so the name counts too
            pungent = any(PUNGENT.search(n) for n in real) or bool(PUNGENT.search(recipe["title"]))
            diet = (None if flesh else "pungent" if pungent else "vegetarian" if eggs and dairy
                    else "egg" if eggs else "dairy" if dairy else "vegan")
            caution = []
            if diet:
                for line in lines:
                    if written(line).startswith("素"):
                        continue
                    for why, pattern in CAUTIONS.items():
                        if (why == "creamer" and dairy) or (why == "garlic_sauce" and pungent):
                            continue  # the label says so already
                        if (re.search(pattern, line["name"]) or re.search(pattern, written(line))) \
                                and (why, line["name"]) not in [(c["why"], c["of"]) for c in caution]:
                            caution.append({"why": why, "of": line["name"]})
            self.meta.append({"diet": diet, "pungent": pungent, "eggs": eggs, "dairy": dairy, "caution": caution,
                              "names": names, "en": [singular(self.en_of.get(n, "").lower()) for n in real],
                              "written": wordings, "called": {recipe["title"], recipe["dish_zh"], recipe["dish_en"].lower()},
                              "groups": groups, "serving": self.serving(recipe)})

        # other words for an ingredient: as the recipes write it (大蒜 → 蒜), and in English
        as_written = {written(line): line["name"] for r in self.recipes for line in r["ingredients"]}
        self.name_of = SHORT_FOR | {word: name for word, name in as_written.items()
                                    if not any(word in other for other in self.ingredient_names)}
        self.zh_of: dict[str, set[str]] = {en: {zh} for en, zh in IN_CHINESE.items()}
        for zh, en in self.en_of.items():
            self.zh_of.setdefault(singular(en.lower()), set()).add(zh)
        words = {*self.name_of, *self.zh_of, *MEAT, *(word for words, _ in GROUPS.values() for word in words)}
        words |= {form for en in self.en_of.values() for whole in (en.lower(), en.lower().split()[-1]) for form in (whole, singular(whole))}
        words |= {name for dish in self.dishes.values() for name in dish["names"]}  # 不要牛肉麵 is the dish, not the beef
        self.foods = food_list(self.ingredient_names, words)

        self.by_group: dict[str, set[str]] = {}  # group → every ingredient name in it
        for meta in self.meta:
            for group, members in meta["groups"].items():
                self.by_group.setdefault(group, set()).update(members)

        # each dish's recipes, and its cover photo: the one Chinese-CLIP finds closest to "一張{dish}的照片，台灣小吃"
        # (checked by eye: clearer than the photo nearest the mean of the dish's photos)
        self.dish_members: dict[str, list[int]] = {}
        for i, recipe in enumerate(self.recipes):
            self.dish_members.setdefault(recipe["dish"], []).append(i)
        photos, cn = self.vectors["cnclip"]["image"], self.vectors["cnclip"]
        prompt = {dish: cn["dish_text"][cn["dish_ids"].index(dish)] for dish in self.dish_members}
        self.typical = {dish: members[int(np.argmax(photos[members] @ prompt[dish]))]
                        for dish, members in self.dish_members.items()}

        self.reader = None  # understand.Reader, set by the server: Claude reads the refusals the rules miss
        self._known_food = re.compile(rf"(?:{self.foods})", re.I)

        self._models: dict = {}
        self._open_set: dict = {}
        self._lock = threading.Lock()

    def ready(self) -> dict:
        """Which models are loaded (the first search waits for them)."""
        return {key: key in self._models for key in MODELS}

    # ---------------------------------------------------------------- data for the page

    def name(self, zh: str) -> dict:
        return {"zh": zh, "en": self.en_of.get(zh) or zh}

    def parse(self, text: str) -> Parsed:
        parsed = parse_query(text, self.ingredient_names, self.foods)
        # a word of refusal the rules left in the text for CLIP: ask Claude what is left out (understand.py)
        if self.reader and self.reader.needed(text, parsed.clip_text, parsed.exclude, self._known_food) and (found := self.reader.rewrite(text, self._known_food)):
            again = parse_query(found[0], self.ingredient_names, self.foods)
            if set(found[1]) <= set(again.exclude):
                again.by_claude = [word for word in again.exclude if word not in parsed.exclude]
                return again
        return parsed

    def about_collection(self, parsed: Parsed) -> bool:
        """The query names one of the collection's categories, or is part of a dish's name ("茶", "tea", "麵")."""
        if parsed.category or parsed.clip_text in NEUTRAL_TEXT:
            return True
        text = parsed.clip_text.strip().lower()
        for dish in self.dishes.values():
            if any(text in name for name in [dish["zh"], *dish["names"]]) or re.search(rf"(?<![a-z]){re.escape(text)}(?![a-z])", dish["en"].lower()):
                return True
        return False

    def has_word(self, i: int, word: str, any_form: bool = False) -> bool:
        """Does recipe i have this ingredient? The word may be a group (雞肉, pork), part of a Chinese name, or an
        English name. With `any_form`, for leaving it out, what is made with it counts too (lard for "pork", 花生粉 for
        "peanut"), and so does a dish named after it: 排骨飯 for 排骨, even where the recipe lists 豬大排."""
        meta = self.meta[i]
        if word.lower() in MEAT:
            return any(self.has_word(i, meat, any_form) for meat in ("豬肉", "牛肉", "雞肉", "羊肉"))
        word = self.name_of.get(word, word)
        one = singular(word.lower())
        group = next((g for g, (words, _) in GROUPS.items() if word.lower() in words or one in words), None)
        if group and (group in meta["groups"] or (any_form and MADE_WITH.get(group, set()) & meta["written"])):
            return True
        names = meta["written"] | meta["called"] if any_form else meta["names"]
        if not word.isascii():
            # 米 only means the group, it is not in 米酒 or 蝦米; 菜 does mean 酸菜 and 泡菜 as well
            return not (group and len(word) == 1 and word != "菜") and any(word in bare(name, word) for name in names)
        if any_form and any(zh in bare(name, zh) for zh in self.zh_of.get(one, ()) for name in names):
            return True
        if any_form and any(re.search(mentions(one), bare(name, one)) for name in meta["called"]):
            return True
        # the English name's last word is what it is: "ground pork" is pork, "egg crepe wrapper" is not egg
        return any(f" {bare(en, one)}".endswith(f" {one}") for en in meta["en"])

    def serving(self, recipe: dict) -> dict:
        """The serving the page shows and filters on: the recipe's own estimate when it has servings, most
        ingredients counted, and calories within PLAUSIBLE of the dish's serving as sold; else that serving.

        A recipe's serving rests on an estimated number of servings, so one wrong guess (a recipe for 3 read as 1)
        moves its calories threefold: 鹽酥雞 came out anywhere from 249 to 1333 kcal against 544 as sold. Outside
        half to twice the serving as sold, the estimate is more likely wrong than the recipe unusual."""
        own = self.recipe_nutrition[recipe["id"]]
        sold = self.dish_nutrition[recipe["dish"]]["serving"]
        if own["per_serving"] and own["coverage"] >= 0.8:
            low, high = PLAUSIBLE
            if low * sold["kcal"] <= own["per_serving"]["kcal"] <= high * sold["kcal"]:
                return {**own["per_serving"], "source": "recipe"}
            return {**sold, "source": "dish", "recipe_kcal": own["per_serving"]["kcal"]}
        return {**sold, "source": "dish"}

    def card(self, i: int) -> dict:
        recipe = self.recipes[i]
        return {
            "id": recipe["id"], "title": recipe["title"], "dish": recipe["dish"], "dish_zh": recipe["dish_zh"],
            "dish_en": recipe["dish_en"], "category": recipe["dish_category"],
            "photo": f"/photos/{recipe['id']}.jpg", "minutes": recipe["time"]["total_minutes"],
            "servings": (recipe.get("servings") or {}).get("value"), "serving": self.meta[i]["serving"],
            "main_ingredients": [self.name(n) for n in recipe["main_ingredients"]],
            "dish_recipes": len(self.dish_members[recipe["dish"]]), "tainan": bool(recipe.get("tainan")),
            "diet": self.meta[i]["diet"], "pungent": self.meta[i]["pungent"],
            "caution": [{"why": c["why"], "name": self.name(c["of"])} for c in self.meta[i]["caution"]],
        }

    def detail(self, recipe_id: str, model: str = DEFAULT_MODEL) -> dict:
        model = "cnclip" if model == "auto" else model
        i = self.index[recipe_id]
        recipe = self.recipes[i]
        nutrition = self.recipe_nutrition[recipe_id]
        image = self.vectors[model]["image"]
        # dishes that look alike: the closest photo of each other dish (bonus 2)
        similar, seen = [], {recipe["dish"]}
        for j in (image @ image[i]).argsort()[::-1]:
            if self.recipes[j]["dish"] not in seen:
                seen.add(self.recipes[j]["dish"])
                similar.append(int(j))
            if len(similar) == 8:
                break
        return {
            **self.card(i),
            "url": recipe["url"], "source": "楊桃美食網 YTower", "description": recipe.get("description"),
            "time": recipe["time"], "servings_info": recipe.get("servings"),
            "ingredients": [{"raw": line["raw"], "label": written(line), "name": line["name"], "en": line["en"], "role": line["role"],
                             "grams": line["grams"], "quantity": line.get("quantity"), "unit": line.get("unit"),
                             "note": line.get("note"), "nutrition": next((it for it in nutrition["items"] if it["raw"] == line["raw"]), None)}
                            for line in recipe["ingredients"]],
            "steps": recipe["steps"],
            "steps_en": english if len(english := self.steps_en.get(recipe_id) or []) == len(recipe["steps"]) else None,
            "nutrition": {"recipe_total": nutrition["total"], "recipe_per_serving": nutrition["per_serving"],
                          "servings": nutrition["servings"], "coverage": nutrition["coverage"], "added": nutrition["added"],
                          "dish_serving": self.dish_nutrition[recipe["dish"]]},
            "similar": [{**self.card(j), "similarity": round(float(image[i] @ image[j]), 3)} for j in similar],
        }

    def dish_card(self, dish_id: str) -> dict:
        """A dish in short: its names, the photo of its typical recipe, and the median time and calories per serving
        of its recipes (the serving as sold is in dish())."""
        dish, i = self.dishes[dish_id], self.typical[dish_id]
        recipe, members = self.recipes[i], self.dish_members[dish_id]
        return {"id": dish_id, "zh": dish["zh"], "en": dish["en"], "names": dish.get("names", []),
                "category": recipe["dish_category"], "tainan": bool(recipe.get("tainan")),
                "kcal": median_high(self.meta[j]["serving"]["kcal"] for j in members),
                "recipes": len(members), "minutes": median_high(self.recipes[j]["time"]["total_minutes"] for j in members),
                "photo": f"/photos/{recipe['id']}.jpg", "recipe": recipe["id"], "first": recipe["id"]}

    def dish_list(self) -> list[dict]:
        """Every dish, with its serving as sold (what the food diary logs for it)."""
        return [{**self.dish_card(dish_id), "sold": {k: self.dish_nutrition[dish_id]["serving"][k] for k in ("kcal", "protein", "fat", "carbs")}}
                for dish_id in self.dishes]

    def taste_entry(self, dish_id: str, tag: str) -> dict:
        """A taste or texture of a dish, in both languages, with the sentence that says it and its source."""
        entry = self.taste[dish_id][tag]
        source = self.taste_sources[entry["source"]]
        return {"tag": tag, **self.taste_tags[tag], "quote": entry["quote"], "url": entry["url"],
                "source": {"zh": source["zh"], "en": source["en"]}}

    def dish(self, dish_id: str) -> dict:
        """A dish page: the dish, its serving as sold (TFDA), and every recipe for it."""
        return {**self.dish_card(dish_id), "serving": self.dish_nutrition[dish_id], "pairing": self.pairing(dish_id),
                "taste": [self.taste_entry(dish_id, tag) for tag in self.taste.get(dish_id, {})],
                "recipe_list": [self.card(i) for i in self.dish_members[dish_id]]}

    # ---------------------------------------------------------------- models

    def model(self, key: str):
        with self._lock:
            if key not in self._models:
                import torch
                from transformers import AutoProcessor, ChineseCLIPModel, ChineseCLIPProcessor, CLIPModel
                spec = MODELS[key]
                if key == "cnclip":
                    model = ChineseCLIPModel.from_pretrained(spec["name"], revision=spec["revision"], use_safetensors=False)
                    processor = ChineseCLIPProcessor.from_pretrained(spec["name"], revision=spec["revision"])
                else:
                    model = CLIPModel.from_pretrained(spec["name"], revision=spec["revision"], use_safetensors=False)
                    processor = AutoProcessor.from_pretrained(spec["name"], revision=spec["revision"])
                device = "mps" if torch.backends.mps.is_available() else "cpu"
                self._models[key] = (model.eval().to(device), processor, device)
            return self._models[key]

    @staticmethod
    def _unwrap(output):
        if hasattr(output, "norm"):
            return output
        for name in ("image_embeds", "text_embeds", "pooler_output"):
            if getattr(output, name, None) is not None:
                return getattr(output, name)
        raise TypeError(type(output))

    def encode_text(self, key: str, text: str) -> np.ndarray:
        import torch
        model, processor, device = self.model(key)
        with self._lock, torch.no_grad():
            inputs = processor(text=[text], padding=True, truncation=True, max_length=MODELS[key]["max_length"], return_tensors="pt").to(device)
            vector = self._unwrap(model.get_text_features(**inputs))
            vector = vector / vector.norm(dim=-1, keepdim=True)
        return vector[0].cpu().float().numpy()

    def encode_image(self, key: str, data: bytes) -> np.ndarray:
        import torch
        from PIL import Image, ImageOps
        image = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
        image.thumbnail((512, 512))
        model, processor, device = self.model(key)
        with self._lock, torch.no_grad():
            inputs = processor(images=[image], return_tensors="pt").to(device)
            vector = self._unwrap(model.get_image_features(**inputs))
            vector = vector / vector.norm(dim=-1, keepdim=True)
        return vector[0].cpu().float().numpy()

    def open_set(self, key: str) -> tuple[np.ndarray, np.ndarray]:
        """"A photo of X" for each dish here and for each of OTHER_THINGS, in the model's language. Computed once."""
        if key not in self._open_set:
            dishes = list(self.dishes.values())
            if key == "cnclip":
                here, other = [f"一張{d['zh']}的照片" for d in dishes], [f"一張{zh}的照片" for zh, _ in OTHER_THINGS]
            else:
                here, other = [f"a photo of {d['en']}" for d in dishes], [f"a photo of {en}" for _, en in OTHER_THINGS]
            self._open_set[key] = (np.stack([self.encode_text(key, t) for t in here]), np.stack([self.encode_text(key, t) for t in other]))
        return self._open_set[key]

    def off_topic(self, key: str, vector: np.ndarray, kind: str) -> dict | None:
        """When the query is closer to something else (pizza, a car) than to any dish here: that thing."""
        here, other = self.open_set(key)
        closest_here, scores = float((here @ vector).max()), other @ vector
        if float(scores.max()) - closest_here <= OFF_TOPIC_MARGIN[kind]:
            return None
        zh, en = OTHER_THINGS[int(scores.argmax())]
        return {"looks_like": {"zh": zh, "en": en}, "margin": round(float(scores.max()) - closest_here, 3)}

    # ---------------------------------------------------------------- search

    def search(self, *, text: str = "", image: bytes | None = None, photo_of: str | None = None,
               model: str = DEFAULT_MODEL, text_weight: float = 0.5, text_photo_share: float = 0.5,
               filters: dict | None = None, ignore: list[str] | None = None, group_by_dish: bool = False,
               exclude_dish_of_photo: bool = False, k: int = 24, photo_text_share: float = 0.2,
               use_structure: bool = True, check_topic: bool = True) -> dict:
        """text_weight: share of the text side when both text and a photo are given.
        text_photo_share: for the text side, how much comes from recipe photos (cross-modal) vs recipe texts.
        photo_text_share: for the photo side, how much comes from recipe texts (cross-modal) vs recipe photos.
        use_structure: False turns off the ingredient boost and the limits read from the sentence (for evaluation).
        check_topic: False skips asking whether the query is about street food at all (for evaluation)."""
        filters = dict(filters or {})
        ignore = set(ignore or [])
        n = len(self.recipes)
        text = (text or "").strip()
        parsed = self.parse(text) if text else None
        # "auto": English text is read by OpenAI CLIP and Chinese text and photos by Chinese-CLIP, which is what
        # the evaluation found best for each. The two sides are mixed as z-scores, so they may come from
        # different models.
        text_model = photo_model = model
        if model == "auto":
            text_model = "clip" if parsed and re.fullmatch(r"[\x00-\x7f]+", parsed.clip_text) else "cnclip"
            photo_model = "cnclip"
        tvec, pvec = self.vectors[text_model], self.vectors[photo_model]

        components: dict[str, np.ndarray] = {}  # raw cosines, for the explanations
        text_side = photo_side = None
        off_topic: dict[str, dict] = {}  # "text": what the sentence looks more like than any dish here
        if parsed and parsed.clip_text:
            q = self.encode_text(text_model, parsed.clip_text)
            if check_topic and not self.about_collection(parsed) and (found := self.off_topic(text_model, q, "text")):
                off_topic["text"] = found
            components["text→photo"] = tvec["image"] @ q
            components["text→recipe"] = tvec["text"] @ q
            text_side = text_photo_share * zscore(components["text→photo"]) + (1 - text_photo_share) * zscore(components["text→recipe"])

        query_index = self.index.get(photo_of) if photo_of else None
        image_vector = None
        if image:
            # whether an uploaded photo is food at all is food_score's question (the "food" of the answer)
            image_vector = self.encode_image(photo_model, image)
        elif query_index is not None:
            image_vector = pvec["image"][query_index]
        if image_vector is not None:
            components["photo→photo"] = pvec["image"] @ image_vector
            components["photo→recipe"] = pvec["text"] @ image_vector
            photo_side = (1 - photo_text_share) * zscore(components["photo→photo"]) + photo_text_share * zscore(components["photo→recipe"])

        if text_side is None and photo_side is None:
            score = np.zeros(n)
        elif photo_side is None:
            score = text_side
        elif text_side is None:
            score = photo_side
        else:
            score = text_weight * text_side + (1 - text_weight) * photo_side

        # ingredient boost from the query
        boost_terms = []
        if parsed and not use_structure:
            ignore |= {chip["key"] for chip in parsed.chips(self.name)}
        if parsed:
            boost_terms = [("group", g) for g in parsed.groups if f"group:{g}" not in ignore] + \
                          [("ing", name) for name in parsed.ingredients if f"ing:{name}" not in ignore]
        matched_terms: list[list[dict]] = [[] for _ in range(n)]
        if boost_terms:
            for i, meta in enumerate(self.meta):
                for kind, term in boost_terms:
                    if kind == "group" and term in meta["groups"]:
                        matched_terms[i].append({"group": term, "names": [self.name(x) for x in dict.fromkeys(meta["groups"][term])]})
                    elif kind == "ing" and term in meta["names"]:
                        matched_terms[i].append({"group": None, "names": [self.name(term)]})
            fraction = np.array([len(m) / len(boost_terms) for m in matched_terms])
            score = score + INGREDIENT_BOOST * fraction

        # taste and texture boost: what the sources say about the recipe's dish
        tastes = [tag for tag in (parsed.tastes if parsed else []) if f"taste:{tag}" not in ignore]
        matched_tastes: list[list[dict]] = [[] for _ in range(n)]
        if tastes:
            for i, recipe in enumerate(self.recipes):
                matched_tastes[i] = [self.taste_entry(recipe["dish"], tag) for tag in tastes if tag in self.taste.get(recipe["dish"], {})]
            score = score + TASTE_BOOST * np.array([len(m) / len(tastes) for m in matched_tastes])

        # limits: from the sentence (unless the chip was removed), overridden by the form
        limits = {}
        if parsed:
            for key in ("max_minutes", "people", "max_kcal", "min_protein", "seafood", "category", "diet", "no_pungent"):
                value = getattr(parsed, key)
                if value and key not in ignore:
                    limits[key] = value
            excludes = [w for w in parsed.exclude if f"exclude:{w}" not in ignore]
        else:
            excludes = []
        for key, value in filters.items():
            if key == "exclude":
                excludes += [w for w in value if w]
            elif key == "include":
                continue
            elif value not in (None, "", False):
                limits[key] = value
        includes = [w for w in filters.get("include", []) if w]

        candidates = []
        for i in range(n):
            if query_index is not None and i == query_index:
                continue
            if exclude_dish_of_photo and query_index is not None and self.recipes[i]["dish"] == self.recipes[query_index]["dish"]:
                continue
            ok, met = self.passes(i, limits, excludes, includes)
            if ok:
                candidates.append((float(score[i]), i, met))
        candidates.sort(reverse=True)
        total_matches = len(candidates)
        dish_counts: dict[str, int] = {}
        for _, i, _ in candidates:
            dish_counts[self.recipes[i]["dish"]] = dish_counts.get(self.recipes[i]["dish"], 0) + 1
        if group_by_dish:
            seen, grouped = set(), []
            for item in candidates:
                dish = self.recipes[item[1]]["dish"]
                if dish not in seen:
                    seen.add(dish)
                    grouped.append(item)
            candidates = grouped

        percentiles = {name: percentile_rank(values) for name, values in components.items()}
        # Being among the closest of these recipes says nothing when the query is about something else.
        unsaid = {name for name in components if name.split("→")[0] in off_topic}
        results = []
        for rank, (value, i, met) in enumerate(candidates[:k], 1):
            signals = {name: {"cosine": round(float(components[name][i]), 3), "percentile": round(float(percentiles[name][i]), 3)}
                       for name in components}
            results.append({**self.card(i), "rank": rank, "score": round(value, 3), "signals": signals,
                            "dish_matches": dish_counts[self.recipes[i]["dish"]],
                            "reasons": self.reasons({name: value for name, value in signals.items() if name not in unsaid},
                                                    matched_terms[i], met, matched_tastes[i])})

        answer = {
            "model": model, "models_used": {"text": MODELS[text_model]["label"] if text_side is not None else None,
                                             "photo": MODELS[photo_model]["label"] if photo_side is not None else None},
            "results": results, "total_matches": total_matches, "total_dishes": len(dish_counts),
            "parsed": {"clip_text": parsed.clip_text, "chips": parsed.chips(self.name)} if parsed else None,
            "ignored": sorted(ignore), "limits": limits, "excludes": excludes, "off_topic": off_topic,
            "mode": "hybrid" if text_side is not None and photo_side is not None else "text" if text_side is not None else "photo" if photo_side is not None else "browse",
        }
        if image_vector is not None:
            answer["dish_guess"] = self.guess_dish(photo_model, image_vector, components["photo→photo"], query_index)
        if image:
            score = self.food_score(photo_model, image_vector)
            answer["food"] = {"score": round(score, 3), "looks_like_food": score >= NOT_FOOD_BELOW}
        if query_index is not None:
            answer["query_photo"] = self.card(query_index)
        return answer

    def passes(self, i: int, limits: dict, excludes: list[str], includes: list[str]) -> tuple[bool, list[dict]]:
        """Whether recipe i meets every limit, and which ones it met (for the explanation)."""
        recipe, meta = self.recipes[i], self.meta[i]
        serving = meta["serving"]
        met = []
        if (m := limits.get("max_minutes")):
            minutes = recipe["time"]["total_minutes"]
            if minutes > int(m):
                return False, []
            met.append({"type": "max_minutes", "value": int(m), "actual": minutes})
        if (p := limits.get("people")):
            servings = (recipe.get("servings") or {}).get("value")
            if servings is None or servings < int(p):
                return False, []
            met.append({"type": "people", "value": int(p), "actual": servings})
        if (c := limits.get("max_kcal")):
            if serving["kcal"] > int(c):
                return False, []
            met.append({"type": "max_kcal", "value": int(c), "actual": serving["kcal"]})
        if (pr := limits.get("min_protein")):
            if serving["protein"] < int(pr):
                return False, []
            met.append({"type": "min_protein", "value": int(pr), "actual": serving["protein"]})
        if limits.get("seafood"):
            found = [x for x in dict.fromkeys(meta["groups"].get("seafood", [])) if x not in FISH_SEASONINGS]
            if not found:
                return False, []
            met.append({"type": "seafood", "value": True, "actual": [self.name(x) for x in found]})
        if (diet := limits.get("diet")):
            if meta["diet"] not in ACCEPTS.get(diet, ACCEPTS["vegetarian"]):
                return False, []
            met.append({"type": "diet", "value": diet, "actual": meta["diet"]})
        if limits.get("no_pungent"):
            if meta["pungent"]:
                return False, []
            met.append({"type": "no_pungent", "value": True})
        if (cat := limits.get("category")):
            if recipe["dish_category"] != cat:
                return False, []
            met.append({"type": "category", "value": cat})
        if any(self.has_word(i, word, any_form=True) for word in excludes):
            return False, []
        if excludes:
            met.append({"type": "exclude", "value": excludes})
        if not all(self.has_word(i, word) for word in includes):
            return False, []
        if includes:
            met.append({"type": "include", "value": includes})
        return True, met

    @staticmethod
    def reasons(signals: dict, matched: list[dict], met: list[dict], tastes: list[dict] = ()) -> list[dict]:
        """Why a recipe was found, as data; the page words it in the reader's language."""
        out = []
        for name, value in signals.items():
            top = 1 - value["percentile"]
            if top <= 0.10:
                out.append({"kind": "similarity", "signal": name, "cosine": value["cosine"], "top": round(max(top, 0.01), 3)})
        if matched:
            out.append({"kind": "ingredient", "matches": matched})
        if tastes:
            out.append({"kind": "taste", "tags": list(tastes)})
        for line in met:
            out.append({"kind": "condition", **line})
        return out

    def food_score(self, model: str, image_vector: np.ndarray) -> float:
        """How much the photo looks like food rather than some other kind of picture, zero-shot (0 to 1)."""
        if model not in self._food_vectors:
            food, other = FOOD_PROMPTS[model]
            self._food_vectors[model] = (np.stack([self.encode_text(model, p) for p in food + other]), len(food))
        vectors, n_food = self._food_vectors[model]
        logits = 100 * (vectors @ image_vector)
        prob = np.exp(logits - logits.max())
        prob /= prob.sum()
        return float(prob[:n_food].sum())

    def guess_dish(self, model: str, image_vector: np.ndarray, photo_sims: np.ndarray, skip: int | None) -> list[dict]:
        """Two views of "what dish is this": zero-shot against the 74 dish names, and a vote of the 10 most similar
        photos in the collection (k-nearest neighbours)."""
        vec = self.vectors[model]
        logits = 100 * (vec["dish_text"] @ image_vector)
        prob = np.exp(logits - logits.max())
        prob /= prob.sum()
        order = [j for j in photo_sims.argsort()[::-1] if j != skip][:10]
        votes: dict[str, float] = {}
        for j in order:
            dish = self.recipes[j]["dish"]
            votes[dish] = votes.get(dish, 0) + float(photo_sims[j])
        vote_total = sum(votes.values()) or 1
        dish_ids = vec["dish_ids"]
        combined = {}
        for idx in prob.argsort()[::-1][:5]:
            combined[dish_ids[idx]] = {"zero_shot": float(prob[idx])}
        for dish, value in votes.items():
            combined.setdefault(dish, {})["neighbours"] = value / vote_total
        out = []
        for dish, parts in combined.items():
            zs, nb = parts.get("zero_shot", 0.0), parts.get("neighbours", 0.0)
            out.append({"dish": dish, "zh": self.dishes[dish]["zh"], "en": self.dishes[dish]["en"],
                        "zero_shot": round(zs, 3), "neighbours": round(nb, 3), "score": round((zs + nb) / 2, 3)})
        out.sort(key=lambda d: -d["score"])
        return out[:3]

    # ---------------------------------------------------------------- the food diary: which dish is in this photo

    def identify(self, image: bytes, model: str = "cnclip") -> dict:
        """A photo of a meal: whether it is food, the three dishes it looks most like with their serving as sold,
        and `match`, the first of them when the photo is food and the guess is sure enough (SURE_DISH)."""
        vector = self.encode_image(model, image)
        guesses = self.guess_dish(model, vector, self.vectors[model]["image"] @ vector, None)
        food = self.food_score(model, vector)
        for guess in guesses:
            sold = self.dish_nutrition[guess["dish"]]
            guess.update(serving={k: sold["serving"][k] for k in ("kcal", "protein", "fat", "carbs")}, grams=sold["grams"],
                         photo=self.dish_card(guess["dish"])["photo"])
        sure = bool(guesses) and food >= NOT_FOOD_BELOW and guesses[0]["score"] >= SURE_DISH
        return {"food": round(food, 3), "looks_like_food": food >= NOT_FOOD_BELOW, "guesses": guesses,
                "match": guesses[0] if sure else None}

    # ---------------------------------------------------------------- 小吃＋飲料: a drink for a dish

    def pairing(self, dish_id: str) -> dict | None:
        """Two of the site's drinks for a dish, and why, from the dish's own numbers and tags: something with milk or
        soy for a spicy dish; soy milk for breakfast; a drink with almost no fat (under 2 g), sour first, for a fried or
        greasy one (fat at least 40% of its energy, or tagged crispy); a drink with protein for a dish that has little (under 12%
        of its energy); otherwise the lightest cold drinks. None for a drink."""
        recipe = self.recipes[self.typical[dish_id]]
        if recipe["dish_category"] == "drink":
            return None
        sold = self.dish_nutrition[dish_id]["serving"]
        tags = set(self.taste.get(dish_id, {}))
        energy = max(sold["kcal"], 1)
        drinks = [d for d in self.dishes if self.recipes[self.typical[d]]["dish_category"] == "drink"]
        info = {d: (self.dish_nutrition[d]["serving"], set(self.taste.get(d, {}))) for d in drinks}
        kcal = lambda d: info[d][0]["kcal"]
        if "spicy" in tags:
            reason, picks = "spicy", sorted((d for d in drinks if info[d][0]["protein"] >= 8 and info[d][0]["fat"] >= 3), key=kcal)
        elif recipe["dish_category"] == "breakfast":
            reason, picks = "breakfast", ["soy-milk"] + sorted((d for d in drinks if d != "soy-milk" and info[d][0]["protein"] >= 8), key=kcal)
        elif sold["fat"] * 9 / energy >= 0.4 or "crispy" in tags:
            reason, picks = "greasy", sorted((d for d in drinks if info[d][0]["fat"] < 2), key=lambda d: ("sour" not in info[d][1], kcal(d)))
        elif sold["protein"] * 4 / energy < 0.12:
            reason, picks = "protein", sorted((d for d in drinks if info[d][0]["protein"] >= 8), key=lambda d: -info[d][0]["protein"])
        else:
            reason, picks = "light", sorted((d for d in drinks if "cold" in info[d][1]), key=kcal)
        out = []
        for d in [d for d in picks if d in info][:2]:
            card = self.dish_card(d)
            out.append({"dish": d, "zh": card["zh"], "en": card["en"], "photo": card["photo"],
                        "serving": {k: info[d][0][k] for k in ("kcal", "protein", "fat", "carbs")},
                        "total_kcal": round(sold["kcal"] + info[d][0]["kcal"])})
        return {"reason": reason, "drinks": out} if out else None

    # ---------------------------------------------------------------- bonus 3: what can I cook with what I have

    PANTRY = {"鹽", "糖", "醬油", "食用油", "米酒", "白胡椒粉", "胡椒粉", "太白粉", "水", "香油", "烏醋", "醋", "味精", "雞粉", "冰糖", "豬油"}

    # Not what someone means who says they have pork, shrimp, fish, eggs, tofu or rice: offal, dried, cured and
    # processed versions. They only count when named themselves.
    NOT_THE_PLAIN_ONE = {"大腸", "豬皮", "肥豬肉", "豬腳", "清燉豬腳", "蝦米", "蝦皮", "櫻花蝦", "金鉤蝦", "蝦泥", "柴魚片", "柴魚精",
                         "鰹魚粉", "魚漿", "魚鬆", "魚露", "魷魚肉", "扁魚干", "扁魚酥", "小魚乾", "吻仔魚", "鮪魚", "魚香肉燥", "鹹蛋", "鹹蛋黃",
                         "滷蛋", "皮蛋", "臭豆腐", "大塊臭豆腐", "豆腐乳", "豆花", "豆干", "豆腐", "糯米粉", "糯米醋", "糯米腸", "玉米粉", "地瓜粉", "在來米粉",
                         "豬腸衣", "豬腹膜"}
    COOKS_INTO = {"白米": "白飯", "糯米": "糯米飯"}

    def covers(self, have: str, name: str) -> bool:
        """Can this thing in the fridge be used where the recipe says `name`?"""
        if have == name or self.COOKS_INTO.get(have) == name:
            return True
        if name in self.NOT_THE_PLAIN_ONE or have in self.NOT_THE_PLAIN_ONE or name.endswith("湯"):
            return have.isascii() and have.lower() == self.en_of.get(name, "").lower()
        if name not in PORK_PRODUCTS and any(have in words or have.lower() in words for g, (words, _) in GROUPS.items()
                                             if name in self.by_group.get(g, ())):
            return True
        if have.isascii():  # the English name's last word is what it is: "ground pork" is pork
            return bool(re.search(rf"(^|\s){re.escape(have.lower())}(e?s)?$", self.en_of.get(name, "").lower()))
        return (have in name and len(name) - len(have) <= 1) or (name in have and len(name) > 1 and len(have) - len(name) <= 1)

    def fridge(self, have: list[str], k: int = 24) -> dict:
        have = [h.strip() for h in have if h.strip()]
        words = {form for h in have for form in (h, singular(h.lower()))}  # eggs → egg
        results = []
        for i, recipe in enumerate(self.recipes):
            # aromatics (蔥, 蒜, 薑, 辣椒) are left out: nice to have, but no reason to rule a dish out
            needed = [line for line in recipe["ingredients"]
                      if line["role"] in ("main", "coating") and line["name"] not in self.PANTRY and line["name"] not in AROMATICS]
            if not needed:
                continue
            got, missing = [], []
            for line in needed:
                name = line["name"]
                if any(self.covers(h, name) for h in words):
                    got.append(name)
                else:
                    missing.append(name)
            if not got:
                continue
            share = len(got) / len(needed)
            results.append((share + 0.1 * len(got), -len(missing), -i, got, missing))
        results.sort(reverse=True)
        out, seen = [], set()
        for _, _, minus_i, got, missing in results:
            i = -minus_i
            got, missing = list(dict.fromkeys(got)), list(dict.fromkeys(missing))
            share = len(got) / (len(got) + len(missing))
            dish = self.recipes[i]["dish"]
            if dish in seen:
                continue  # one recipe per dish keeps the list varied
            seen.add(dish)
            out.append({**self.card(i), "have": [self.name(x) for x in got], "missing": [self.name(x) for x in missing],
                        "share": round(share, 2)})
            if len(out) >= k:
                break
        return {"results": out, "have": have}
