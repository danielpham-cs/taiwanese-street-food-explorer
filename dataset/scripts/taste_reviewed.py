#!/usr/bin/env python3
"""The taste and texture tags kept after reading every candidate sentence (dataset/raw/taste/candidates.json, from
crawl_taste.py), as dataset/taste.json. A sentence is kept for a tag only when it says the dish as eaten in Taiwan
has it; everything else was left out (the 442 candidates, and why most were dropped, are summed up in the README).

Each choice names the dish, the tag and the candidate sentence, by words in it, so the file can be rebuilt
from the cached sources. Run after crawl_taste.py: python3 dataset/scripts/taste_reviewed.py
"""
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from crawl_taste import TASTE, TWNET  # noqa: E402

TAGS = {"sweet": "sweet", "salty": "salty", "sour": "sour", "spicy": "spicy", "crispy": "crispy", "chewy": "chewy",
        "tender": "tender", "smooth": "smooth", "cold": "served cold", "hot": "served hot", "light": "light", "rich": "rich"}

# dish, tag, words of the sentence that says it
KEPT = [
    ("savory-congee", "salty", "鹹粥是許多臺南人"),
    ("popcorn-chicken", "crispy", "鹹酥雞的氣味濃郁、口感酥脆"),
    ("popcorn-chicken", "salty", "臺灣的鹽酥雞採用無骨"),
    ("lu-rou-fan", "chewy", "一鍋熱騰騰、香噴噴"), ("lu-rou-fan", "hot", "一鍋熱騰騰、香噴噴"),
    ("soy-milk", "sweet", "全台各地豆漿（清漿和甜漿）"),
    ("douhua", "smooth", "豆花是臺灣小吃文化"), ("douhua", "tender", "豆花又稱為豆腐腦"), ("douhua", "sweet", "傳統上，甜食主要分佈於華南"),
    ("run-bing", "chewy", "現做潤餅皮薄Q彈"),
    ("beef-noodle-soup", "spicy", "將辣豆瓣醬炒過"),
    ("stinky-tofu", "crispy", "臺灣的臭豆腐是將醃漬好的豆腐"),
    ("fried-chicken-cutlet", "crispy", "做法以獨家配方醃製雞排"),
    ("eel-noodles", "sweet", "鱔魚意麵是台灣夜市"), ("eel-noodles", "sour", "鱔魚意麵是台灣夜市"),
    ("eel-noodles", "crispy", "鱔魚意麵是台灣夜市"), ("eel-noodles", "rich", "鱔魚意麵是台灣夜市"),
    ("eel-noodles", "chewy", "先將新鮮鱔魚用蒜頭辣椒洋蔥"),
    ("papaya-milk", "cold", "將新鮮的木瓜與鮮奶"), ("papaya-milk", "sweet", "將新鮮的木瓜與鮮奶"),
    ("oyster-vermicelli", "smooth", "為臺灣小吃中極具有特色"), ("oyster-vermicelli", "salty", "為臺灣小吃中極具有特色"),
    ("oyster-vermicelli", "rich", "為臺灣小吃中極具有特色"),
    ("mackerel-thick-soup", "crispy", "將新鮮土魠魚切塊"), ("mackerel-thick-soup", "sweet", "將新鮮土魠魚切塊"),
    ("mackerel-thick-soup", "smooth", "將新鮮土魠魚切塊"), ("mackerel-thick-soup", "tender", "將新鮮土魠魚切塊"),
    ("bubble-milk-tea", "chewy", "將傳統市場中的粉圓"), ("bubble-milk-tea", "sweet", "奶茶採用的奶精種類"),
    ("bubble-milk-tea", "cold", "奶茶採用的奶精種類"),
    ("mung-bean-soup", "sweet", "綠豆湯是華人地區常見的甜品"), ("mung-bean-soup", "cold", "這是夏天清涼解渴"),
    ("red-bean-soup", "sweet", "紅豆湯是華人地區常見的糖水甜品"),
    ("sausage-in-rice-sausage", "hot", "香噴噴、熱騰騰"),
    ("coffin-bread", "sweet", "而由於形狀和偏甜的口味"), ("coffin-bread", "hot", "需趁熱吃"),
    ("wa-gui", "salty", "因成品置於碗內"),
    ("potstickers", "crispy", "這時太祖幾天也沒好生進補"),
    ("gua-bao", "sweet", "花生粉置入一般與糖混合"),
    ("shaobing-youtiao", "crispy", "油條，是流行於大中華地區"),
    ("century-egg-tofu", "tender", "皮蛋豆腐則以皮蛋搭配嫩豆腐"), ("century-egg-tofu", "cold", "皮蛋豆腐則以皮蛋搭配嫩豆腐"),
    ("winter-melon-tea", "sweet", "這種飲料具有天然甜味"), ("winter-melon-tea", "cold", "這種飲料具有天然甜味"),
    ("sour-plum-drink", "sour", "酸梅湯是中國傳統消暑飲品"), ("sour-plum-drink", "sweet", "酸梅湯是中國傳統消暑飲品"),
    ("sour-plum-drink", "cold", "酸梅湯是中國傳統消暑飲品"),
    ("grass-jelly-tea", "cold", "由於其神奇的消暑功效"),
    ("herbal-pork-ribs", "tender", "以十幾種中藥材調配"), ("herbal-pork-ribs", "light", "以十幾種中藥材調配"),
    # batch 2. Left out: 鮮甜 of meat (胡椒餅, 小籠包), the 小籠包 of 無錫 and 嵊州, the sauces on 豬血糕, 滷味's 趁熱 (said
    # of it not being eaten hot), the taro of 大甲 and 甲仙 (not the 芋圓), and 米苔目, whose sources describe a soup and a
    # shaved ice while its recipes here are mostly fried or in soup.
    ("pepper-bun", "crispy", "手工包上飽滿肉餡"), ("pepper-bun", "hot", "手工包上飽滿肉餡"),
    ("xiao-long-bao", "light", "傳統小籠包的餡料主要為豬腿肉"),
    ("salty-chicken", "chewy", "將整隻全雞塗抹上調味料"), ("salty-chicken", "light", "將整隻全雞塗抹上調味料"),
    ("salty-chicken", "crispy", "通常以雞齡較老的蛋雞"),
    ("taro-balls", "sweet", "芋圓就是臺灣常見的小吃甜點"), ("taro-balls", "chewy", "軟Q彈牙，香氣四溢"),
    ("aiyu-jelly", "sweet", "把凝固後的愛玉凍"), ("aiyu-jelly", "sour", "把凝固後的愛玉凍"), ("aiyu-jelly", "cold", "把凝固後的愛玉凍"),
    ("aiyu-jelly", "light", "將愛玉凍加入碎冰跟檸檬汁"),
    ("hot-grass-jelly", "sweet", "燒仙草是一道美味的甜點小吃"), ("hot-grass-jelly", "hot", "燒仙草適合熱熱的吃"),
    ("hot-grass-jelly", "smooth", "市售的燒仙草遇冷後會凝結"),
]


def main() -> None:
    found = json.loads((ROOT / "raw/taste/candidates.json").read_text(encoding="utf-8"))["candidates"]
    dishes = {}
    for dish, tag, start in KEPT:
        matches = {c["sentence"]: c for c in found if c["dish"] == dish and start in c["sentence"]}
        if len(matches) != 1:
            sys.exit(f"{dish} {tag}: {len(matches)} sentences have {start}")
        hit = next(iter(matches.values()))
        dishes.setdefault(dish, []).append({"tag": tag, "quote": hit["sentence"] + "。", "source": hit["source"], "url": hit["url"]})
    out = {
        "about": "Taste and texture of each dish, as others describe it: every tag has the sentence that says so and where it "
                 "is from. Only sentences about the dish as eaten in Taiwan were kept (not its sauces or other countries' "
                 "versions), so a dish without a tag is not known to lack it. Built by dataset/scripts/taste_reviewed.py "
                 "from the sources fetched by crawl_taste.py.",
        "tags": {tag: {"zh": TASTE[tag][0], "en": en} for tag, en in TAGS.items()},
        "sources": {"觀光署": {"zh": "交通部觀光署 臺灣觀光資訊網〈小吃飲品〉", "en": "Taiwan Tourism Administration, Snacks and drinks", "url": TWNET},
                    "維基百科": {"zh": "中文維基百科", "en": "Chinese Wikipedia (CC BY-SA 4.0)", "url": "https://zh.wikipedia.org/"}},
        "dishes": dishes,
    }
    (ROOT / "taste.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(f"{sum(len(v) for v in dishes.values())} tags for {len(dishes)} dishes → dataset/taste.json")


if __name__ == "__main__":
    main()
