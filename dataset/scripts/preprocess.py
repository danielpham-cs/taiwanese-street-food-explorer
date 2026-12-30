#!/usr/bin/env python3
"""Part 2, Text and Image Preprocessing: dataset/recipes.json → dataset/processed/.

Text
  - Titles without the site's version number ("蚵仔煎(5)" → "蚵仔煎"), full-width characters made half-width.
  - Each ingredient line parsed into a name, an amount and a unit, and an estimate in grams: weights and volumes
    convert directly (1 大匙 = 15 g, 1 杯 = 240 g, water-like density), pieces through typical weights (1 顆 egg =
    55 g), "少許" and "適量" stay without grams.
  - Names merged to one per ingredient ("蒜末", "蒜泥", "蒜頭" → 蒜), with a role (main, seasoning, liquid, tool)
    and an English name.
  - Servings estimated from the solid main ingredients against the dish's TFDA serving, and cooking time from the
    durations in the steps; both marked as estimates.
  - Short texts for CLIP in Chinese and English: the dish, the title and its main ingredients.

Images
  - Each photo opened, made RGB, its longest side at most 512 px, saved as JPEG; size and a perceptual hash kept,
    so the same photo used for two recipes is found.

Run: python3 dataset/scripts/preprocess.py
"""
import json
import math
import pathlib
import re
import statistics
import unicodedata

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "processed"

# ---------------------------------------------------------------- ingredient names

# Variants of one ingredient → its name.
SYNONYMS = {
    "蔥花": "蔥", "蔥末": "蔥", "蔥段": "蔥", "蔥絲": "蔥", "青蔥": "蔥", "青蔥段": "蔥",
    "蒜末": "蒜", "蒜泥": "蒜", "蒜頭": "蒜", "蒜仁": "蒜", "蒜茸": "蒜", "大蒜": "蒜",
    "薑末": "薑", "薑片": "薑", "薑絲": "薑", "老薑": "薑", "嫩薑": "薑", "薑未": "薑",
    "紅蔥末": "紅蔥頭", "紅蔥頭片": "紅蔥頭", "紅蔥頭未": "紅蔥頭",
    "紅蔥酥": "油蔥酥", "紅蔥頭酥": "油蔥酥", "紅蔥油": "油蔥酥", "蔥油": "油蔥酥",
    "蛋": "雞蛋", "蛋液": "雞蛋", "雞蛋液": "雞蛋",
    "細砂糖": "糖", "砂糖": "糖", "白砂糖": "糖", "細糖": "糖", "白糖": "糖",
    "細鹽": "鹽", "沙拉油": "食用油", "沙垃油": "食用油", "油": "食用油", "炸油": "食用油", "花生油": "食用油",
    "白胡椒粉": "胡椒粉", "白胡椒": "胡椒粉", "胡椒": "胡椒粉",
    "料理米酒": "米酒", "酒": "米酒", "料酒": "米酒",
    "雞精粉": "雞粉", "鮮雞粉": "雞粉", "雞精": "雞粉",
    "香菇味精": "味精", "香菇精": "味精",
    "冷開水": "水", "熱開水": "水", "開水": "水", "溫水": "水", "冷水": "水", "沸水": "水", "滾水": "水",
    "70℃溫水": "水", "100℃熱水": "水", "糖水": "水",
    "牛骨高湯": "高湯", "大骨高湯": "高湯", "大骨湯": "高湯", "綜合高湯": "高湯", "牛頭牌原味高湯": "高湯",
    "紅蘿蔔絲": "紅蘿蔔", "紅蘿蔔丁": "紅蘿蔔", "胡蘿蔔": "紅蘿蔔", "胡蘿蔔片": "紅蘿蔔", "胡蘿蔔丁": "紅蘿蔔", "紅羅蔔": "紅蘿蔔",
    "芹菜末": "芹菜", "西芹": "芹菜", "高麗菜絲": "高麗菜", "高麗菜粗絲": "高麗菜", "高麗菜片": "高麗菜",
    "豬肉絲": "豬肉", "肉絲": "豬肉", "瘦肉": "豬肉", "豬瘦肉": "豬肉", "豬肉片": "豬肉", "豬肉塊": "豬肉", "豬腿肉": "豬肉",
    "梅花肉": "豬肉", "梅花瘦肉": "豬肉", "瘦豬肉末": "豬絞肉", "絞肉": "豬絞肉", "肥豬肉末": "肥豬肉",
    "里肌肉": "豬里肌", "里肌肉片": "豬里肌", "里肌肉大排骨": "排骨",
    "乾香菇": "香菇", "泡發香菇": "香菇", "泡發香菇丁": "香菇", "泡發香菇絲": "香菇", "小朵香菇": "香菇", "生香菇": "香菇",
    "鮮蚵": "蚵仔", "牡蠣": "蚵仔", "新鮮蝦仁": "蝦仁", "白蝦仁": "蝦仁", "火燒蝦仁": "蝦仁", "鮮蝦": "蝦", "草蝦": "蝦",
    "蕃薯粉": "地瓜粉", "再來米粉": "在來米粉", "再來米": "在來米",
    "太白粉水": "太白粉", "嫩豆腐": "豆腐", "豆乾": "豆干", "蕃茄醬": "番茄醬", "蕃茄": "番茄",
    "竹筍絲": "筍絲", "滷筍絲": "筍絲", "綠竹筍": "竹筍", "鮮筍": "竹筍", "沙拉筍": "竹筍", "筍丁": "竹筍",
    "雞胸": "雞胸肉", "帶骨雞胸肉": "雞胸肉", "雞腿": "雞腿肉", "去骨雞腿": "雞腿肉", "棒棒腿": "雞腿肉",
    "銀芽": "豆芽菜", "豆芽": "豆芽菜", "小黃瓜片": "小黃瓜", "胡瓜": "黃瓜",
    "水煮花生": "花生", "熟花生": "花生", "龜甲萬醬油膏": "醬油膏", "淡色醬油": "醬油", "黑糖醬油": "醬油",
    "龜甲萬鮮美露": "鮮美露", "鹹鴨蛋黃": "鹹蛋黃", "黑醋": "烏醋", "白醋": "醋",
    "牛頭牌紅蔥肉燥": "肉燥", "滷肉燥": "肉燥", "滷肉": "肉燥", "素肉燥": "肉燥",
    "原味豆漿": "豆漿", "無糖豆漿": "豆漿", "鮮奶": "牛奶", "無鹽奶油": "奶油", "熟豬油": "豬油",
    "長糯米": "糯米", "圓糯米": "糯米", "蒸熟長糯米飯": "糯米飯", "池上米": "白米", "米": "白米",
    "熟白芝麻": "白芝麻", "黑胡椒": "黑胡椒粉", "胡椒粒": "黑胡椒粉", "紅辣椒": "辣椒", "紅辣椒末": "辣椒", "小辣椒": "辣椒",
    "大餛飩皮": "餛飩皮", "厚片土司": "吐司", "起士絲": "起司", "奶油起士": "起司", "乾粽葉": "粽葉", "竹葉": "粽葉",
    "市售滷包": "滷包", "椒鹽粉": "胡椒鹽", "香蒜粉": "蒜香粉", "紅麴米": "紅麴", "紅糟醬": "紅糟", "紅糟肉": "紅糟",
    "菜脯碎": "蘿蔔乾", "漬黃蘿蔔": "醃黃蘿蔔", "老油條": "油條", "雞腿肉": "雞腿肉", "里肌": "豬里肌",
}

SYNONYMS.update({
    "全蛋": "雞蛋", "蛋黃": "蛋黃", "去骨雞腿肉": "雞腿肉", "帶骨雞腿": "雞腿肉", "帶骨大雞腿": "雞腿肉", "大雞腿": "雞腿肉", "雞大腿": "雞腿肉",
    "去皮雞胸肉": "雞胸肉", "仿土雞雞胸肉": "雞胸肉", "蒜頭末": "蒜", "胡蘿菠": "紅蘿蔔", "胡蘿蔔絲": "紅蘿蔔", "菜脯末": "蘿蔔乾",
    "新鮮香菇絲": "香菇", "鮮香菇": "香菇", "餃子皮": "水餃皮", "鹽巴": "鹽", "涼開水": "水", "熱水": "水", "100°C熱水": "水", "70°C溫水": "水",
    "梅花豬肉片": "豬肉", "後腿瘦肉": "豬肉", "胛心肉": "豬肉", "胛心絞肉": "豬絞肉", "肥肉": "肥豬肉", "肥膘": "肥豬肉", "豬肥肉": "肥豬肉", "豬脂": "肥豬肉",
    "豬大腸": "大腸", "煮熟滷大腸": "大腸", "熟筍絲": "筍絲", "筍干": "筍乾", "青江菜葉": "青江菜", "香菜葉": "香菜", "綠豆芽": "豆芽菜",
    "鮪魚罐頭": "鮪魚", "柴魚絲": "柴魚片", "胡麻油": "麻油", "醬油醬汁": "醬油", "預炸過的小塊臭豆腐": "臭豆腐", "水漬鮪魚罐頭": "鮪魚", "速酵母": "酵母", "速溶酵母": "酵母", "蕃茄片": "番茄", "小蕃茄": "番茄", "紅辣椒粒": "辣椒",
    "帶皮五花肉": "五花肉", "豬五花肉": "五花肉", "滷五花肉片": "五花肉", "豬五花絞肉": "豬絞肉", "冷凍三色豆": "三色豆",
    "原味蛋餅皮": "蛋餅皮", "厚Q蛋餅皮": "蛋餅皮", "割包": "刈包", "熱白飯": "白飯", "飯": "白飯", "地瓜粉水": "地瓜粉", "柴魚": "柴魚片",
    "黃蘿蔔片": "醃黃蘿蔔", "醃漬黃蘿蔔片": "醃黃蘿蔔", "雞骨": "雞骨", "紅砂糖": "糖", "二砂糖": "糖", "黑胡椒鹽": "胡椒鹽",
})
CUTS = "末絲片丁段塊泥碎花條粒茸"
TOOLS = {"鍋", "茶包袋", "冷凍", "滷", "帶皮", "蒸籠", "小碟子", "棉繩", "綿繩", "粽繩", "紗布袋", "竹籤", "冰塊", "碎冰"}
LIQUIDS = {"水", "高湯", "擔仔麵湯頭", "滷肉汁"}
SEASONINGS = {
    "鹽", "糖", "冰糖", "黑糖", "果糖", "醬油", "醬油膏", "米酒", "紹興酒", "香油", "麻油", "胡椒粉", "黑胡椒粉", "胡椒鹽",
    "太白粉", "雞粉", "味精", "烏醋", "醋", "蠔油", "甜辣醬", "辣椒醬", "番茄醬", "海山醬", "豆瓣醬", "辣豆瓣醬", "鮮美露",
    "食用油", "豬油", "雞油", "奶油", "橄欖油", "辣油", "五香粉", "花椒", "八角", "桂皮", "小茴香", "丁香", "滷包",
    "小蘇打", "阿摩尼亞", "燒明礬", "玉米粉", "柴魚片", "鰹魚粉", "蒜香粉", "豆腐乳", "味噌", "美乃滋", "烤肉醬",
    "辣味烤肉醬", "柱候醬", "泰式酸辣醬", "紅色食用色素", "油蔥酥", "蒜酥", "蒜", "薑", "紅蔥頭", "香菜", "白芝麻",
    "花生粉", "花生糖粉", "糖水",
}
ENGLISH = {
    "五香粉": "five-spice powder", "細米粉": "thin rice vermicelli", "新鮮細米粉": "fresh rice vermicelli", "細蒸米粉": "steamed rice vermicelli", "超高筋麵粉": "bread flour", "日本太白粉": "potato starch", "碗粿醬": "rice pudding sauce", "鹽": "salt", "水": "water", "醬油": "soy sauce", "糖": "sugar", "米酒": "rice wine", "香油": "sesame oil",
    "胡椒粉": "white pepper", "太白粉": "potato starch", "雞粉": "chicken powder", "地瓜粉": "sweet potato starch",
    "蔥": "scallion", "香菜": "coriander", "醬油膏": "thick soy sauce", "白飯": "cooked rice", "食用油": "cooking oil",
    "香菇": "shiitake mushroom", "蒜": "garlic", "薑": "ginger", "高湯": "stock", "冰糖": "rock sugar", "雞蛋": "egg",
    "蝦米": "dried shrimp", "紅蔥頭": "shallot", "在來米粉": "rice flour", "烏醋": "black vinegar", "味精": "MSG",
    "豬油": "lard", "紅蘿蔔": "carrot", "油蔥酥": "fried shallots", "小白菜": "bok choy", "糯米": "glutinous rice",
    "高麗菜": "cabbage", "豬絞肉": "ground pork", "芹菜": "celery", "蝦仁": "shrimp", "蠔油": "oyster sauce",
    "辣椒": "chili", "麵粉": "flour", "小蘇打": "baking soda", "洋蔥": "onion", "豬肉": "pork", "筍絲": "bamboo shoot strips",
    "甜辣醬": "sweet chili sauce", "花生粉": "peanut powder", "低筋麵粉": "cake flour", "黃豆": "soybeans",
    "雞胸肉": "chicken breast", "胡椒鹽": "pepper salt", "桂皮": "cinnamon", "鹹蛋黃": "salted egg yolk",
    "柴魚片": "bonito flakes", "蚵仔": "oyster", "中筋麵粉": "all-purpose flour", "白蘿蔔": "daikon radish",
    "白米": "rice", "紅麵線": "red vermicelli", "臭豆腐": "stinky tofu", "虱目魚肚": "milkfish belly", "玉米粉": "corn starch",
    "番茄醬": "ketchup", "油麵": "yellow noodles", "滷蛋": "braised egg", "潤餅皮": "spring roll wrapper",
    "肉羹": "pork paste strips", "辣椒醬": "chili sauce", "酸菜": "pickled mustard greens", "豆腐": "tofu", "皮蛋": "century egg",
    "花椒": "Sichuan pepper", "紹興酒": "Shaoxing wine", "麻油": "black sesame oil", "蘿蔔乾": "dried radish",
    "海山醬": "sweet red sauce", "豬里肌": "pork loin", "貢丸": "pork balls", "蝦": "shrimp", "韭黃": "yellow chives",
    "竹筍": "bamboo shoot", "花生": "peanuts", "粽葉": "bamboo leaves", "栗子": "chestnuts", "土魠魚": "Spanish mackerel",
    "豆芽菜": "bean sprouts", "大腸": "pork intestine", "小黃瓜": "cucumber", "醋": "vinegar", "橄欖油": "olive oil",
    "寬麵": "wide noodles", "水餃皮": "dumpling wrappers", "白芝麻": "sesame seeds", "油條": "fried dough stick",
    "溫水麵糰": "warm-water dough", "高筋麵粉": "bread flour", "牛肉": "beef", "番茄": "tomato", "豆腐乳": "fermented tofu",
    "鱔魚": "eel", "肉燥": "braised minced pork", "奶油": "butter", "鮮美露": "seasoned soy sauce", "魚漿": "fish paste",
    "腐皮": "tofu skin", "海苔": "seaweed", "美乃滋": "mayonnaise", "苜蓿芽": "alfalfa sprouts", "排骨": "pork chop",
    "滷包": "braising spices", "拉麵": "ramen noodles", "辣油": "chili oil", "米粉": "rice vermicelli", "蝦皮": "small dried shrimp",
    "麵包粉": "breadcrumbs", "蘿蔔絲": "shredded radish", "澄粉": "wheat starch", "紅茶包": "black tea bag",
    "奶精粉": "creamer", "果糖": "syrup", "牛肋條": "beef short rib", "當歸": "angelica root", "紅棗": "red dates",
    "熟牛腱": "beef shank", "牛脂肪": "beef fat", "小茴香": "cumin", "豆瓣醬": "chili bean paste", "熟牛肉": "cooked beef",
    "魚片": "fish slices", "蒜酥": "fried garlic", "筍乾": "dried bamboo shoots", "韭菜": "garlic chives", "魚鬆": "fish floss",
    "櫻花蝦": "sakura shrimp", "青豆仁": "green peas", "牛奶": "milk", "吐司": "toast bread", "糯米飯": "sticky rice",
    "雞腿肉": "chicken thigh", "蛋白": "egg white", "肥豬肉": "pork fat", "餛飩皮": "wonton wrappers", "大白菜": "napa cabbage",
    "豆漿": "soy milk", "豆花粉": "tofu pudding powder", "豆干": "dried tofu", "木耳絲": "wood ear strips", "豬皮": "pork skin",
    "雞油": "chicken fat", "馬鈴薯": "potato", "烤肉醬": "barbecue sauce", "黑胡椒粉": "black pepper",
    "陽春麵": "plain noodles", "乾米粉": "dried rice vermicelli", "鰹魚粉": "bonito powder", "餛飩": "wontons", "水餃": "dumplings",
    "鮪魚": "tuna", "青江菜": "bok choy", "玉米粒": "corn", "蒜香粉": "garlic powder", "台式泡菜": "Taiwanese pickled cabbage",
    "刈包": "gua bao bun", "花生糖粉": "peanut sugar powder", "香腸": "Taiwanese sausage", "肉鬆": "pork floss",
    "蛋餅皮": "egg crepe wrapper", "美生菜": "lettuce", "水煮蛋": "boiled egg", "臘肉": "cured pork", "馬蹄粉": "water chestnut flour",
    "薏仁": "job's tears", "粉圓": "tapioca pearls", "紅糟": "red yeast rice paste", "紅麴": "red yeast rice", "意麵": "yi noodles",
    "台南意麵": "Tainan yi noodles", "炸意麵": "fried yi noodles", "毛豆仁": "edamame", "芋頭丁": "taro", "芋頭": "taro",
    "白果": "ginkgo", "黑糖": "brown sugar", "味噌": "miso", "樹薯粉": "tapioca starch", "紅蟳": "mud crab",
    "魷魚肉": "squid", "中卷": "squid", "起司": "cheese", "豆芽": "bean sprouts", "梅菜": "preserved mustard", "鹹蛋": "salted egg",
    "山蘇": "bird's nest fern", "杏鮑菇": "king oyster mushroom", "菠菜葉": "spinach", "糯米粉": "glutinous rice flour",
    "蝦泥": "shrimp paste", "春捲皮": "spring roll wrapper", "荸薺": "water chestnut", "烏龍麵": "udon", "蛤蜊": "clams",
    "扁魚干": "dried flounder", "黃瓜": "cucumber", "醃黃蘿蔔": "pickled radish", "在來米": "long-grain rice", "白粥": "rice porridge",
    "冰塊": "ice", "糖水": "syrup", "虱目魚腹": "milkfish belly", "無刺虱目魚肚": "milkfish belly", "枸杞": "goji berries",
    "西芹": "celery", "檸檬": "lemon", "香茅": "lemongrass", "大骨高湯": "pork bone stock", "滷肉汁": "braising sauce",
    "雞腿": "chicken leg", "豬": "pork", "蔥油": "scallion oil",
}


ENGLISH.update({
    "九層塔": "Thai basil", "乾薑": "dried ginger", "乾辣椒": "dried chili", "乾酪": "cheese", "五花肉": "pork belly", "五花肉排": "pork belly",
    "五香滷味包": "five-spice braising pack", "五香肉燥": "braised minced pork", "伏苓": "poria", "傳統滷汁": "braising sauce",
    "冬菜": "preserved cabbage", "冷凍蔬菜": "frozen vegetables", "三色豆": "frozen mixed vegetables", "冷水麵糰": "cold-water dough", "包心白菜絲": "napa cabbage",
    "北耆": "astragalus", "原味燒餅": "sesame flatbread", "原味醬汁": "sauce", "吻仔魚": "whitebait", "味醂": "mirin",
    "四季豆": "green beans", "培根末": "bacon", "培根片": "bacon", "大塊臭豆腐": "stinky tofu", "大紅豆": "red kidney beans",
    "大茴香": "star anise", "奶茶專用基底紅茶": "black tea", "寒天凍": "agar jelly", "小魚乾": "dried anchovies", "山藥": "yam",
    "川芎": "lovage root", "帶骨里肌排": "pork chop", "扁魚酥": "fried dried flounder", "攤餅": "pancake", "明礬": "alum",
    "板條": "flat rice noodles", "柴魚精": "bonito stock powder", "桂枝": "cinnamon twig", "桂香糖水": "cinnamon syrup", "榨菜": "pickled mustard",
    "樹子": "pickled cordia", "油豆包": "fried tofu skin", "泡麵調味料包": "instant noodle seasoning", "泡麵麵條": "instant noodles",
    "洋蔥圈": "onion rings", "海苔芝麻肉鬆": "seaweed pork floss", "清燉豬腳": "stewed pork knuckle", "火腿丁": "ham", "火雞胸肉": "turkey breast",
    "焦糖漿": "caramel syrup", "煮好的小珍珠": "tapioca pearls", "熟地": "rehmannia", "燒餅麵糰": "flatbread dough", "燙麵麵糰": "hot-water dough",
    "牛絞肉": "ground beef", "牛角椒": "horn pepper", "牛里肌肉": "beef tenderloin", "珍珠": "tapioca pearls", "甘草": "licorice root",
    "甜燒餅": "sweet flatbread", "生雞油": "chicken fat", "發麵麵糰": "leavened dough", "白菜": "napa cabbage", "白醬油": "light soy sauce",
    "石灰": "lime", "筍片": "bamboo shoot slices", "米醋": "rice vinegar", "粉絲": "glass noodles", "粗陽春麵": "thick plain noodles",
    "糙米混搭飯": "brown rice mix", "糯米腸": "sticky rice sausage", "糯米醋": "glutinous rice vinegar", "紅心粉圓": "tapioca pearls",
    "紅椒丁": "red bell pepper", "紅椒條": "red bell pepper", "紅燒肉": "braised pork", "紅糟肉片": "red yeast pork", "紅茶": "black tea",
    "素火腿丁": "vegetarian ham", "紫高麗菜": "red cabbage", "細蘆筍": "asparagus", "綜合甜不辣": "tempura fish cakes", "綠海苔絲": "seaweed flakes",
    "羅勒葉": "basil", "羊肉": "lamb", "肉粽": "rice dumpling", "腰果": "cashews", "臘腸": "Chinese sausage", "花干": "dried tofu",
    "茴香": "fennel", "茼蒿": "garland chrysanthemum", "菠菜": "spinach", "葡萄乾": "raisins", "蒜苗片": "green garlic", "蓮子": "lotus seeds",
    "蔥油餅麵糰": "scallion pancake dough", "蔥白": "scallion white", "薑汁": "ginger juice", "蘆筍": "asparagus", "蘋果丁": "apple",
    "蘋果條": "apple", "蘿蔔糕": "turnip cake", "蛋黃": "egg yolk", "蜂蜜": "honey", "西式綜合香料": "mixed herbs", "西生菜": "lettuce",
    "豆花": "tofu pudding", "豆豉": "fermented black beans", "豌豆苗": "pea shoots", "豬大排": "pork chop", "豬肋排": "pork ribs",
    "豬腸衣": "sausage casing", "豬腹膜": "pork caul fat", "赤肉羹": "lean pork paste", "辣味酸菜": "spicy pickled greens",
    "辣肉醬罐": "canned spicy pork", "酵母": "yeast", "酸菜心": "pickled mustard", "醋薑片": "pickled ginger", "醬油露": "soy sauce",
    "金針菇": "enoki mushroom", "金鉤蝦": "dried shrimp", "陳皮": "dried tangerine peel", "雞柳": "chicken tenders", "雞骨": "chicken bones",
    "青椒": "green pepper", "青菜": "leafy greens", "韓國泡菜": "kimchi", "食用鹼": "alkaline water", "饅頭": "steamed bun",
    "香椿": "Chinese toon", "魚露": "fish sauce", "魚香肉燥": "fish-fragrant minced pork", "鱈魚": "cod", "鳳梨片": "pineapple",
    "鹹菜末": "pickled mustard", "鹽滷": "nigari", "麥芽": "maltose", "麥門冬": "ophiopogon", "麵糊": "batter", "麵線": "wheat vermicelli",
    "黃椒丁": "yellow bell pepper", "黃椒條": "yellow bell pepper", "黃耆": "astragalus", "黃芥末": "mustard", "黃豆豆花": "tofu pudding",
    "黑木耳絲": "wood ear mushroom", "黑糖薑汁糖水": "brown sugar ginger syrup", "黑豆": "black beans", "三寶燕麥": "oats", "三花奶水": "evaporated milk",
})
# Seasonings, liquids and tools, for the English page (they never reach the CLIP text, which names main
# ingredients only).
ENGLISH.update({
    "辣豆瓣醬": "chili bean paste", "八角": "star anise", "丁香": "clove", "柱候醬": "chu hou sauce", "泰式酸辣醬": "Thai sweet chili sauce",
    "蒸籠": "steamer basket", "小碟子": "small dish", "紅色食用色素": "red food colouring", "白米醬": "rice sauce", "米醬": "rice sauce",
    "擔仔麵湯頭": "danzai noodle broth", "七味辣椒粉": "shichimi chili powder", "粽繩": "zongzi string", "綿繩": "cotton string",
    "棉繩": "cotton string", "辣味烤肉醬": "spicy barbecue sauce", "竹籤": "bamboo skewers", "酸辣羹湯": "hot and sour thick soup",
    "膠凍粉": "jelly powder", "紗布袋": "muslin bag", "黑芝麻粉": "black sesame powder", "碎冰": "crushed ice", "糖粉": "icing sugar",
    "甜花生粉": "sweet peanut powder", "千島沙拉醬": "Thousand Island dressing", "千島醬": "Thousand Island dressing",
    "自製沾醬": "homemade dipping sauce", "熱高湯": "hot stock", "帶皮": "skin-on", "蒜香滷肉汁": "garlic braising sauce",
    "黃豆醬": "soybean paste", "雞高湯": "chicken stock", "陳皮粉": "tangerine peel powder", "冷凍": "frozen",
    "清燉牛肉湯": "clear beef broth", "藥膳牛肉湯": "herbal beef broth", "蕃茄牛肉湯": "tomato beef broth", "麻辣牛肉湯": "spicy beef broth",
    "五香牛肉湯": "five-spice beef broth", "蔬菜牛肉湯": "vegetable beef broth", "柱候牛肉湯": "chu hou beef broth",
    "酸辣牛肉湯": "hot and sour beef broth", "市售高湯": "store-bought stock", "貢丸湯": "pork ball soup", "清燉豬腳湯": "pork knuckle broth",
    "花椒粉": "Sichuan pepper powder", "芝麻醬": "sesame paste", "肉桂粉": "cinnamon powder", "泡打粉": "baking powder",
    "鬱金粉": "turmeric powder", "白胡椒粉粉": "white pepper", "吉士粉": "custard powder", "香芹粉": "parsley flakes",
    "洋蔥粉": "onion powder", "辣椒粉": "chili powder", "甘草粉": "liquorice powder", "薑母粉": "ginger powder",
    "牛頭牌燒烤醬": "barbecue sauce (Bull Head)", "滷": "braise", "百草粉": "herbal powder", "牛頭牌香椿炸醬": "Chinese toon sauce (Bull Head)",
    "海苔粉": "seaweed powder", "沙拉醬": "mayonnaise", "阿摩尼亞": "baker's ammonia", "燒明礬": "burnt alum", "小蘇打粉": "baking soda",
    "奶粉": "milk powder", "青醬": "pesto", "香蔥蒜泥淋醬": "scallion garlic sauce", "茶包袋": "tea bag", "鍋": "pot",
})

# The drinks (冬瓜茶, 木瓜牛奶, 酸梅湯, 仙草茶, 綠豆湯, 紅豆湯).
SYNONYMS.update({
    "冬瓜磚": "冬瓜糖磚", "冬瓜茶磚": "冬瓜糖磚", "黑糖冬瓜磚": "冬瓜糖磚", "冬瓜糖塊": "冬瓜糖磚",
    "仙楂": "山楂", "仙渣": "山楂", "老仙草乾": "仙草乾", "仙草": "仙草乾", "紅木瓜": "木瓜",
    "60°C溫水": "水", "60℃溫水": "水", "鹼粉": "食用鹼",
})
ENGLISH.update({
    "冬瓜糖磚": "winter melon sugar block", "冬瓜皮": "winter melon rind", "山楂": "hawthorn", "仙草乾": "dried mesona",
    "仙草茶包": "mesona tea bag", "木瓜": "papaya", "檸檬汁": "lemon juice", "氣泡式礦泉水": "sparkling water",
    "洛神花": "roselle", "淡竹葉": "lophatherum leaves", "乾荷葉": "dried lotus leaves", "烏梅": "smoked plums",
    "甜菊": "stevia", "甜菊梅": "stevia plums", "甜陳皮": "sweet tangerine peel", "粗海鹽": "coarse sea salt",
    "紅糖": "raw cane sugar", "紅薏仁": "red job's tears", "紅豆": "red beans", "紅酸梅": "red sour plums",
    "綠豆": "mung beans", "脫脂鮮奶": "skim milk", "話梅": "dried plums", "鹹檸檬干": "salted dried lemon",
    "桂花醬": "osmanthus jam", "市售酸梅湯": "sour plum drink mix",
})

# The winter tonic dishes (薑母鴨, 羊肉爐, 麻油雞, 燒酒雞, 藥燉排骨). A bought pack of herbs is a seasoning, like 滷包;
# the herbs themselves stay main ingredients, as they already were in the other recipes. A recipe's plain 雞肉 is
# 雞肉塊, so that 雞肉 in a query still means any chicken (the group), not this one ingredient.
SYNONYMS.update({
    "雞肉": "雞肉塊",
    "生鴨肉": "鴨肉", "老薑片": "老薑", "老薑切片": "老薑", "薑母": "老薑", "仿土雞": "土雞", "排骨尾骨肉": "排骨",
    "去骨羊腩": "羊肉", "帶皮羊肉": "羊肉", "藥包": "中藥材包", "中藥材": "中藥材包", "羊肉爐滷包": "中藥材包",
    "羊肉爐中藥包": "中藥材包", "藥燉排骨藥包": "中藥材包", "燒酒雞藥材包": "中藥材包", "十全大補藥材": "中藥材包",
})
TOOLS.add("膳魔師燜燒鍋")
SEASONINGS.add("中藥材包")
ENGLISH.update({
    "鴨肉": "duck", "黑麻油": "black sesame oil", "老薑": "mature ginger", "鴻禧菇": "brown beech mushrooms",
    "美白菇": "white beech mushrooms", "蔘鬚": "ginseng rootlets", "中藥材包": "herbal pack", "羊骨高湯": "mutton bone broth",
    "油豆腐": "fried tofu", "蒜苗": "garlic shoots", "蔬果高湯": "vegetable broth", "香葉": "bay leaves", "草果": "black cardamom",
    "沙薑": "sand ginger", "甘蔗": "sugarcane", "紅白蘿蔔": "carrot and daikon", "孜然": "cumin", "羅漢果": "monk fruit",
    "綜合火鍋料": "hot pot balls", "山芹菜": "wild celery", "雞肉塊": "chicken pieces", "土雞": "free-range chicken", "烏骨雞": "silkie chicken",
    "廣皮": "dried tangerine peel", "黨蔘": "codonopsis root", "膳魔師燜燒鍋": "thermal cooker", "藥膳滷汁": "herbal braising liquid",
    "黑棗": "black dates",
})

# Batch 2: eleven night-market dishes (胡椒餅, 小籠包, 地瓜球, 豬血糕, 鹹水雞, 滷味, 油飯, 米苔目, 芋圓, 愛玉, 燒仙草).
SYNONYMS.update({
    "檸檸汁": "檸檬汁", "新鮮檸檬汁": "檸檬汁", "檸檸片": "檸檬片", "檸檬角": "檸檬片", "鹹水雞腿": "雞腿肉",
    "鹽水雞腿": "雞腿肉", "土雞腿": "雞腿肉", "米血糕": "豬血糕", "生芋圓": "芋圓", "小芋圓": "芋圓", "小湯圓": "湯圓",
    "黑糖糖漿": "黑糖漿", "乾蝦米": "蝦米", "金鉤蝦米": "蝦米", "油蔥": "油蔥酥", "肉臊": "肉燥", "雞肫": "雞胗",
    "愛玉籽": "愛玉子", "愛玉凍": "愛玉", "米酒頭": "米酒", "粗瘦絞肉": "豬絞肉", "熟瘦肉": "豬肉", "梅花豬肉": "豬肉",
    "胛心肉塊": "豬肉", "蛋清": "蛋白", "白煮蛋": "水煮蛋", "冷麵皮": "冷水麵皮", "抗凍冷水麵皮": "冷水麵皮",
    "抗凍麵皮": "冷水麵皮", "冬瓜塊": "冬瓜",
})
TOOLS.update({"紗網袋", "鋁箔紙", "剉冰", "小冰塊"})
SEASONINGS.update({"濃縮滷漿", "素蠔油", "雞湯塊", "高梁酒"})
ENGLISH.update({
    "檸檬片": "lemon slices", "雞胗": "chicken gizzards", "湯圓": "glutinous rice balls", "芋圓": "taro balls",
    "地瓜圓": "sweet potato balls", "黑糖漿": "brown sugar syrup", "地瓜": "sweet potato", "南瓜": "pumpkin",
    "雞翅": "chicken wings", "海帶": "kelp", "黑木耳": "wood ear mushrooms", "洋菇": "button mushrooms", "牛腱": "beef shank",
    "豬里肌肉": "pork loin", "母雞": "hen", "放山母雞": "free-range hen", "小番茄": "cherry tomatoes", "豌豆仁": "green peas",
    "茭白筍": "water bamboo", "韭菜花": "garlic chive flowers", "花豆": "runner beans", "蜜花豆": "candied runner beans",
    "紫山藥": "purple yam", "冬瓜": "winter melon", "冬瓜茶": "winter melon tea", "仙草茶": "grass jelly tea",
    "燒仙草液": "grass jelly base", "八寶材料": "eight-treasure toppings", "巧克力米": "chocolate sprinkles",
    "五香豆干": "five-spice dried tofu", "百頁豆腐": "bai ye tofu", "烤麩": "wheat gluten", "素肉": "mock meat",
    "素豆雞": "soy chicken", "素鴨": "mock duck", "蔬菜素凍": "vegetable aspic", "皮凍": "pork skin aspic",
    "蟹黃餡": "crab roe filling", "調味肉餡": "seasoned pork filling", "蛤士蟆": "hasma", "薺菜": "shepherd's purse",
    "新鮮蘆薈": "aloe vera", "蟹肉棒": "crab sticks", "小草蝦仁": "small shrimp", "乾魷魚": "dried squid",
    "鹹花生": "salted peanuts", "脆花生": "crunchy peanuts", "花生仁": "shelled peanuts", "豬血糕": "pig blood cake",
    "豬血": "pig blood", "愛玉": "aiyu jelly", "愛玉子": "aiyu seeds", "發酵麵糰": "leavened dough",
    "胡椒餅麵糰": "pepper bun dough", "冷水麵皮": "dumpling wrappers", "米苔目": "mi tai mu rice noodles",
    "白花椰菜": "cauliflower", "綠花椰菜": "broccoli", "鹹水雞": "salty chicken", "濃縮滷漿": "braising concentrate",
    "素蠔油": "vegetarian oyster sauce", "雞湯塊": "chicken stock cube", "高梁酒": "sorghum liquor",
})

# Grams of one piece, by the ingredient's name (or a word in it), for 顆, 個, 支…
PIECE = {
    "雞蛋": 55, "鹹蛋黃": 15, "皮蛋": 60, "滷蛋": 60, "水煮蛋": 55, "鹹蛋": 65, "蛋白": 33,
    "蒜": 5, "紅蔥頭": 10, "辣椒": 10, "蔥": 15, "香菇": 5, "洋蔥": 200, "番茄": 150, "馬鈴薯": 150,
    "小黃瓜": 100, "紅蘿蔔": 150, "白蘿蔔": 600, "高麗菜": 1000, "檸檬": 60, "八角": 1, "紅棗": 4, "栗子": 10,
    "雞腿肉": 200, "雞胸肉": 250, "排骨": 150, "虱目魚肚": 150, "油條": 50, "吐司": 40, "刈包": 50, "香腸": 50,
    "貢丸": 20, "餛飩皮": 6, "水餃皮": 8, "潤餅皮": 15, "春捲皮": 15, "蛋餅皮": 50, "粽葉": 0, "紅茶包": 2,
    "豆腐": 300, "豆干": 35, "臭豆腐": 60, "豬血糕": 80, "竹筍": 300, "鱔魚": 60, "蝦": 20, "中卷": 150, "土魠魚": 150, "芹菜": 40,
}
WEIGHT = {"公克": 1, "克": 1, "g": 1, "公斤": 1000, "kg": 1, "斤": 600, "兩": 37.5, "錢": 3.75}
VOLUME = {"cc": 1, "c.c.": 1, "c.c": 1, "ml": 1, "毫升": 1, "大匙": 15, "小匙": 5, "茶匙": 5, "匙": 15, "杯": 240, "碗": 250}
PIECES = set("顆個支片朵粒根塊條張隻尾把枝瓣球只付副葉") | {"大片", "小朵", "小包"}
VAGUE = ("少許", "適量", "酌量", "些許", "隨意", "全部", "數")
CN_NUM = {"一": 1, "二": 2, "兩": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9, "十": 10, "半": 0.5}


def canonical(name: str, known: set[str]) -> str:
    name = SYNONYMS.get(name, name)
    # "芹菜段", "高麗菜絲": a cut of an ingredient named elsewhere.
    if name not in ENGLISH and len(name) > 1 and name[-1] in CUTS and (name[:-1] in known or name[:-1] in ENGLISH):
        name = SYNONYMS.get(name[:-1], name[:-1])
    return name


def number(text: str) -> float | None:
    """"1/2", "1又1/2", "4～5", "0.5", "半", "兩" → a number."""
    text = text.strip()
    if not text:
        return None
    if m := re.fullmatch(r"(\d+(?:\.\d+)?)\s*[～~\-]\s*(\d+(?:\.\d+)?)", text):
        return (float(m[1]) + float(m[2])) / 2
    if m := re.fullmatch(r"(\d+)又(\d+)/(\d+)", text):
        return int(m[1]) + int(m[2]) / int(m[3])
    if m := re.fullmatch(r"(\d+)/(\d+)", text):
        return int(m[1]) / int(m[2])
    if re.fullmatch(r"\d+(?:\.\d+)?", text):
        return float(text)
    if text in CN_NUM:
        return CN_NUM[text]
    return None


def parse_line(raw: str) -> dict:
    """"鮮蚵 200公克" → name 鮮蚵, quantity 200, unit 公克, grams 200."""
    line = unicodedata.normalize("NFKC", raw).strip()
    note = " ".join(re.findall(r"[(（]([^)）]*)[)）]", line))
    line = re.sub(r"[(（][^)）]*[)）]", "", line).strip()
    m = re.match(r"^(.*?)\s*((?:約)?(?:\d[\d./又～~\-]*|(?!五花|三色|五香|三層|八角|九層|百頁|千張)[一二三四五六七八九十半]|數)\s*.*|少許|適量|酌量|些許|隨意|全部)$", line)
    if not m or not m[1]:
        parts = line.rsplit(" ", 1)
        name, amount = (parts[0], parts[1]) if len(parts) == 2 else (line, "")
    else:
        name, amount = m[1].strip(), m[2].strip()
    amount = amount.removeprefix("約").replace("CC", "cc").replace("ＣＣ", "cc").replace("㏄", "cc")
    quantity, unit = None, ""
    if am := re.match(r"^(\d+又\d+/\d+|\d+(?:\.\d+)?\s*[～~\-]\s*\d+(?:\.\d+)?|\d+/\d+|\d+(?:\.\d+)?|[一二三四五六七八九十半])\s*(.*)$", amount):
        quantity, unit = number(am[1]), am[2].strip()
        if unit.endswith("半") and quantity is not None:  # "1茶匙半"
            quantity, unit = quantity + 0.5, unit[:-1]
    else:
        unit = amount
    name = re.sub(r"^[A-Z]\s*(?=[\u4e00-\u9fff])", "", name.strip())  # "A蛋": group A of the ingredients
    return {"raw": raw, "name": name.replace(" ", ""), "quantity": quantity, "unit": unit, "note": note or None}


def grams(item: dict) -> float | None:
    quantity, unit = item["quantity"], item["unit"]
    if quantity is None:
        return None
    if unit in WEIGHT:
        return quantity * (1000 if unit == "kg" else WEIGHT[unit])
    if unit in VOLUME:
        # A cup of shredded cabbage or flour weighs about half what a cup of water does.
        solid = unit in ("杯", "碗") and item.get("role") not in ("liquid",) and item["name"] not in ("豆漿", "牛奶", "鮮奶", "米酒")
        return quantity * VOLUME[unit] * (0.5 if solid else 1)
    if unit in PIECES:
        weight = PIECE.get(item["name"]) or next((w for k, w in PIECE.items() if k in item["name"]), None)
        return quantity * weight if weight is not None else None
    return None


def role(name: str, item_grams: float | None) -> str:
    if name in TOOLS:
        return "tool"
    if name in LIQUIDS or name.endswith(("高湯", "湯頭", "湯", "滷汁", "肉汁", "糖水")):
        return "liquid"
    # Powders are seasoning, except the starches and flours a dish is made of.
    starch = name.endswith(("米粉", "麵粉")) or name in STARCHES
    if name in SEASONINGS or name.endswith(("醬", "醬汁", "香料", "精")) or (name.endswith("粉") and not starch):
        return "seasoning"
    return "main"


STARCHES = {"地瓜粉", "太白粉", "樹薯粉", "澄粉", "馬蹄粉", "豆花粉", "糯米粉", "玉米粉", "麵包粉", "日本太白粉"}
COATINGS = {"地瓜粉", "麵包粉", "太白粉", "麵粉", "中筋麵粉", "低筋麵粉", "玉米粉"}


def is_coating(name: str, steps: list[str]) -> bool:
    """Starch the food is dredged in before frying: most of it isn't eaten."""
    pattern = rf"[沾裹裏拍].{{0,6}}{name}|{name}.{{0,6}}[沾裹裏]"
    return name in COATINGS and any(re.search(pattern, step) for step in steps)


# ---------------------------------------------------------------- servings and time

LIQUID_WORDS = {"broth", "soup", "water", "tea", "milk", "syrup"}
STAPLE_WORDS = ("rice", "noodles", "vermicelli")
# The rice or noodles of a dish in a recipe's own ingredients, but not 蝦米, 玉米, 麵粉 or 麵包粉.
STAPLE = re.compile(r"飯|粥|(?<![蝦玉])米|麵(?![粉糊包糰])|[粄板]條|燕麥")
PASSIVE = ("浸泡", "泡水", "醃", "冷藏", "靜置", "發酵", "冷卻", "放涼", "泡軟", "冰", "鬆弛", "退冰")


def is_liquid(name: str) -> bool:
    """By its last word: "Bone broth" is, "Milkfish belly", "Steamed bun" and "Water spinach" are not."""
    return name.lower().split(",")[0].split()[-1] in LIQUID_WORDS


def dish_serving_grams(dish: dict) -> tuple[float, float]:
    """Solid and liquid grams of the dish's medium serving, from its TFDA recipe."""
    solid = sum(g for name, _, g in dish["items"] if not is_liquid(name))
    liquid = sum(g for name, _, g in dish["items"] if is_liquid(name))
    return solid, liquid


def estimate_servings(items: list[dict], dish: dict) -> dict | None:
    """Servings from the recipe's main ingredients against one serving of the dish. Only when most of the main
    ingredients have grams; drinks go by their liquid. `left_out` names the rice or noodles of the dish that the
    recipe doesn't list, for nutrition.py to add to a serving."""
    main = [i for i in items if i["role"] == "main"]
    if not main:
        return None
    known = [i for i in main if i["grams"] is not None]
    if len(known) / len(main) < 0.6:
        return None
    solid, liquid = dish_serving_grams(dish)
    # A recipe for the topping only (滷肉飯's braised pork, without the rice): compare with the topping's share.
    left_out = {}
    if not any(STAPLE.search(i["name"]) for i in main):
        left_out = {name: g for name, _, g in dish["items"] if any(w in name.lower() for w in STAPLE_WORDS)}
    solid -= sum(left_out.values())
    if dish["category"] == "drink":
        total = sum(i["grams"] for i in items if i["grams"] and i["role"] in ("main", "liquid"))
        per = solid + liquid
    else:
        total = sum(i["grams"] for i in known)
        per = solid
    if per <= 0 or total <= 0:
        return None
    servings = max(1, min(12, round(total / per)))
    estimate = {"value": servings, "estimated": True, "basis": f"{round(total)} g of main ingredients / {round(per)} g per serving"}
    return {**estimate, "left_out": list(left_out)} if left_out else estimate


# A sentence about keeping leftovers ("如果一次作稍多沒用完,…可放入冰箱冷凍2~3天") is not part of the cooking.
STORAGE = ("沒用完", "吃不完", "保存", "存放", "可冷凍", "冷凍備用")


def minutes_in(text: str) -> tuple[float, bool]:
    """Minutes a step says it takes, and whether it waits (soaking, marinating, chilling)."""
    text = unicodedata.normalize("NFKC", text).replace("泠藏", "冷藏")  # a typo in one recipe
    text = "。".join(sentence for sentence in re.split(r"[。；;!！]", text) if not any(word in sentence for word in STORAGE))
    total = 0.0
    for value, unit in re.findall(r"(\d+(?:\.\d+)?(?:\s*[～~\-]\s*\d+(?:\.\d+)?)?|[一二三四五六七八九十半])\s*(分鐘|小時|秒|天)", text):
        n = number(value.replace(" ", "")) or 0
        total += n * {"分鐘": 1, "小時": 60, "秒": 1 / 60, "天": 1440}[unit]
    if re.search(r"半小時", text):
        total += 30
    if re.search(r"隔夜|一夜|一晚|隔天", text):
        total += 8 * 60
    passive = any(word in text for word in PASSIVE)
    return total, passive


def estimate_time(steps: list[str], items: list[dict]) -> dict:
    """Cooking time from the steps: the durations they state, plus 2 minutes of preparation per main ingredient
    and per step. Waiting (soaking, marinating) is counted apart."""
    active = passive = 0.0
    for step in steps:
        minutes, waits = minutes_in(step)
        if waits:
            passive += minutes
        else:
            active += minutes
    prep = 2 * sum(1 for i in items if i["role"] == "main") + 2 * len(steps)
    total = active + prep
    return {"active_minutes": round(total), "waiting_minutes": round(passive), "total_minutes": round(total + passive), "estimated": True}


# ---------------------------------------------------------------- images

def average_hash(image: Image.Image) -> str:
    small = image.convert("L").resize((8, 8), Image.Resampling.LANCZOS)
    pixels = list(small.get_flattened_data()) if hasattr(small, 'get_flattened_data') else list(small.getdata())
    mean = sum(pixels) / len(pixels)
    return f"{int(''.join('1' if p > mean else '0' for p in pixels), 2):016x}"


def process_image(source: pathlib.Path, target: pathlib.Path) -> dict:
    with Image.open(source) as image:
        original = image.size
        rgb = image.convert("RGB")
        rgb.thumbnail((512, 512), Image.Resampling.LANCZOS)
        target.parent.mkdir(parents=True, exist_ok=True)
        rgb.save(target, "JPEG", quality=90)
        return {"path": target.relative_to(ROOT).as_posix(), "original_size": list(original), "size": list(rgb.size), "ahash": average_hash(rgb)}


# ---------------------------------------------------------------- main

def clean_text(text: str) -> str:
    text = unicodedata.normalize("NFKC", text or "")
    return re.sub(r"\s+", " ", text).strip()


def main() -> None:
    recipes = json.loads((ROOT / "recipes.json").read_text(encoding="utf-8"))
    rules = {d["id"]: d for d in json.loads((ROOT / "dishes.json").read_text(encoding="utf-8"))["dishes"]}
    dishes = {d["id"]: d for d in json.loads((ROOT / "source/dishes-src.json").read_text(encoding="utf-8"))["dishes"]}

    parsed_all = [[parse_line(line) for line in recipe["ingredients"]] for recipe in recipes]
    known = {SYNONYMS.get(i["name"], i["name"]) for items in parsed_all for i in items}

    out = []
    for recipe, items in zip(recipes, parsed_all):
        dish = dishes[recipe["dish"]]
        steps = [clean_text(step) for step in recipe["steps"]]
        for item in items:
            item["name"] = canonical(item["name"], known)
            item["role"] = "coating" if is_coating(item["name"], steps) else role(item["name"], None)
            item["grams"] = None if (g := grams(item)) is None else round(g, 1)
            item["en"] = ENGLISH.get(item["name"])
        main = [i for i in items if i["role"] == "main"]
        title = clean_text(re.sub(r"\s*[（(]\d+[)）]$", "", recipe["title"]))
        main_zh = list(dict.fromkeys(i["name"] for i in main))
        main_en = list(dict.fromkeys(i["en"] for i in main if i["en"]))
        image = process_image(ROOT / recipe["image"], OUT / "images" / f"{recipe['id']}.jpg") if recipe["image"] else None
        out.append({
            "id": recipe["id"],
            "dish": recipe["dish"],
            "dish_zh": dish["zh"],
            "dish_en": dish["en"],
            "dish_category": dish["category"],
            "tainan": dish["tainan"],
            "title": title,
            "url": recipe["url"],
            "cuisine": recipe["cuisine"],
            "category": recipe["category"],
            "keywords": recipe["keywords"],
            "ingredients": items,
            "main_ingredients": main_zh,
            "main_ingredients_en": main_en,
            "steps": steps,
            "servings": estimate_servings(items, dish),
            "time": estimate_time(steps, items),
            "image": image,
            # Short texts for CLIP (its text encoder reads about 77 tokens).
            "clip_text_zh": f"{title}，台灣{rules[recipe['dish']]['zh']}，主要食材：{'、'.join(main_zh[:6])}",
            "clip_text_en": f"{dish['en']}, a Taiwanese dish with {', '.join(main_en[:6]) or 'various ingredients'}",
        })

    # The same photo for two recipes: same hash.
    by_hash = {}
    for record in out:
        if record["image"]:
            by_hash.setdefault(record["image"]["ahash"], []).append(record["id"])
    for record in out:
        if record["image"]:
            same = [i for i in by_hash[record["image"]["ahash"]] if i != record["id"]]
            record["image"]["same_photo_as"] = same or None

    OUT.mkdir(exist_ok=True)
    (OUT / "recipes.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")

    # Report
    lines = [i for r in out for i in r["ingredients"]]
    with_grams = sum(1 for i in lines if i["grams"] is not None)
    vague = sum(1 for i in lines if i["quantity"] is None)
    no_en = sorted({i["name"] for i in lines if i["role"] == "main" and not i["en"]})
    servings = [r["servings"]["value"] for r in out if r["servings"]]
    times = [r["time"]["total_minutes"] for r in out]
    dupes = sum(1 for r in out if r["image"] and r["image"]["same_photo_as"])
    report = {
        "recipes": len(out),
        "ingredient_lines": len(lines),
        "lines_with_grams": with_grams,
        "lines_without_amount": vague,
        "distinct_ingredients_before": len({unicodedata.normalize("NFKC", l).split(" ")[0] for r in recipes for l in r["ingredients"]}),
        "distinct_ingredients_after": len({i["name"] for i in lines}),
        "main_ingredients_without_english": len(no_en),
        "servings_estimated": len(servings),
        "servings_median": statistics.median(servings) if servings else None,
        "time_median_minutes": statistics.median(times),
        "photos": sum(1 for r in out if r["image"]),
        "photos_used_twice": dupes,
    }
    (OUT / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps(report, ensure_ascii=False, indent=1))
    print("main ingredients without English:", "、".join(no_en))


if __name__ == "__main__":
    main()
