#!/usr/bin/env python3
"""Taste and texture of each dish, from what others wrote about it (the recipes say little: 甜 is in 14 of 303).

Sources, each fetched once and cached in dataset/raw/taste/:
  觀光署  交通部觀光署 臺灣觀光資訊網, 小吃飲品 (TWNET below): a paragraph on each of 50 snacks and drinks.
  維基百科 Chinese Wikipedia: the article on each dish, as plain text in the Taiwan variant (TextExtracts API).

Every sentence of a dish's text with a taste or texture word (TASTE below) is a candidate: the dish, the tag, the
word, the sentence, the source. Writes dataset/raw/taste/candidates.json. They are then checked by hand into
dataset/taste.json, keeping only what a sentence says about the dish as eaten: "淋上甜辣醬" does not make a dish
sweet, and a Wikipedia article on 粽子 that describes Hong Kong's does not describe Taiwan's.

Polite crawling: one request every 3 seconds (longer when asked), a plain client name, nothing fetched twice.
Run: python3 dataset/scripts/crawl_taste.py
"""
import html
import json
import pathlib
import re
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW = ROOT / "raw" / "taste"
HEADERS = {"User-Agent": "recipe-dataset/1.0 (course project)"}
TWNET = "https://www.taiwan.net.tw/m1.aspx?sNo=0000072"
WIKI_API = "https://zh.wikipedia.org/w/api.php"
DELAY = 3.0

# The tags, and the words in a text that say them. Longer words first, so 酥脆 is found before 脆.
TASTE = {
    "sweet": ("甜", ["香甜", "鮮甜", "清甜", "甘甜", "甜而不膩", "甜味", "甜甜", "甜"]),
    "salty": ("鹹", ["鹹香", "鹹味", "鹹甜", "鹹"]),
    "sour": ("酸", ["酸甜", "酸酸", "酸味", "微酸", "酸"]),
    "spicy": ("辣", ["麻辣", "香辣", "辣味", "辣"]),
    "crispy": ("酥脆", ["酥脆", "香酥", "酥香", "酥", "脆"]),
    "chewy": ("Q彈", ["Q彈", "Ｑ彈", "Q軟", "Ｑ嫩", "Q嫩", "彈牙", "嚼勁", "咬勁", "有彈性", "Q"]),
    "tender": ("軟嫩", ["軟嫩", "鮮嫩", "滑嫩", "柔嫩", "嫩", "軟爛", "鬆軟", "柔軟"]),
    "smooth": ("綿密滑順", ["綿密", "滑順", "細膩", "濃稠", "稠"]),
    "cold": ("冰涼", ["冰涼", "冰鎮", "消暑", "解暑", "清涼", "解渴", "冰"]),
    "hot": ("熱食", ["熱騰騰", "趁熱", "熱食", "熱呼呼", "溫熱"]),
    "light": ("清爽", ["清爽", "清淡", "爽口", "不油膩"]),
    "rich": ("濃郁", ["濃郁", "濃厚", "香濃", "濃醇"]),
}

# 觀光署 paragraphs that are about one of the dishes here, by the paragraph's title.
TWNET_DISHES = {
    "鹹粥": ["savory-congee"], "蚵仔煎": ["oyster-omelette"], "鹽酥雞": ["popcorn-chicken"], "滷肉飯": ["lu-rou-fan"],
    "豆漿": ["soy-milk"], "豆花": ["douhua"], "潤餅": ["run-bing"], "牛肉麵": ["beef-noodle-soup"], "筒仔米糕": ["mi-gao"],
    "臭豆腐": ["stinky-tofu"], "雞排": ["fried-chicken-cutlet"], "鱔魚麵": ["eel-noodles"], "木瓜牛奶": ["papaya-milk"],
    "肉羹": ["pork-thick-soup", "pork-thick-soup-noodles"], "蚵仔麵線": ["oyster-vermicelli"], "土魠魚羹": ["mackerel-thick-soup"],
    "擔仔麵": ["danzai-noodles"], "珍珠奶茶": ["bubble-milk-tea"], "綠豆湯/紅豆湯": ["mung-bean-soup", "red-bean-soup"],
    "肉圓": ["ba-wan-steamed", "ba-wan-fried"], "刈包（虎咬豬）": ["gua-bao"], "大腸包小腸": ["sausage-in-rice-sausage"],
    "棺材板": ["coffin-bread"], "羊肉爐": ["mutton-hot-pot"], "麻油雞": ["sesame-oil-chicken"], "藥燉排骨": ["herbal-pork-ribs"],
    "胡椒餅": ["pepper-bun"], "小籠包": ["xiao-long-bao"], "豬血糕": ["pig-blood-cake"], "鹽水雞": ["salty-chicken"],
    "滷味": ["lu-wei"], "油飯": ["you-fan"], "芋圓": ["taro-balls"], "愛玉": ["aiyu-jelly"], "燒仙草": ["hot-grass-jelly"],
}

# The Wikipedia articles for a dish, where its own name does not lead to one about it. None for 鹹粥, 蝦捲, 土魠魚羹
# and 燙青菜 (觀光署 has 鹹粥 and 土魠魚羹).
WIKI_TITLES = {
    "beef-soup": "牛肉湯", "milkfish-belly-congee": "虱目魚粥", "milkfish-belly-soup": "虱目魚", "ba-wan-steamed": "肉圓",
    "ba-wan-fried": "肉圓", "eel-noodles": "鱔魚意麵", "mi-gao": "米糕", "rou-zong": "粽", "cai-zong": "粽",
    "guo-shao-yi-mian": "鍋燒意麵", "chicken-rice": "火雞肉飯", "kong-rou-fan": "焢肉飯", "pork-chop-bento": "排骨飯",
    "chicken-leg-bento": "便當", "fried-rice": "炒飯", "dry-noodles": "拌麵", "fried-rice-noodles": "炒米粉",
    "pork-thick-soup": "肉羹", "pork-thick-soup-noodles": "肉羹", "pork-ball-soup": "貢丸", "wonton-soup": "餛飩",
    "boiled-dumplings": "水餃", "fried-chicken-cutlet": "雞排", "popcorn-chicken": "鹽酥雞", "gua-bao": "割包",
    "egg-crepe": "蛋餅", "rice-ball": "飯糰", "shaobing-youtiao": ("燒餅", "油條"),
    "braised-egg": "滷蛋", "century-egg-tofu": "皮蛋", "grass-jelly-tea": "仙草", "sour-plum-drink": "酸梅湯",
    "mung-bean-soup": "綠豆湯", "red-bean-soup": "紅豆湯",
}

_last = 0.0


def get(url: str) -> bytes:
    """One request every DELAY seconds; when the site asks to slow down (429), wait as long as it says."""
    global _last
    context = ssl.create_default_context()
    context.verify_flags &= ~ssl.VERIFY_X509_STRICT  # taiwan.net.tw's certificate lacks a field Python 3.13 insists on
    for attempt in range(6):
        time.sleep(max(0.0, DELAY - (time.time() - _last)))
        _last = time.time()
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=60, context=context) as response:
                return response.read()
        except urllib.error.HTTPError as error:
            if error.code != 429 or attempt == 5:
                raise
            time.sleep(int(error.headers.get("Retry-After") or 0) or 15 * (attempt + 1))
    raise AssertionError("unreachable")


def cached(path: pathlib.Path, url: str) -> bytes:
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(get(url))
    return path.read_bytes()


def twnet() -> dict[str, str]:
    """觀光署's page: paragraph title → its text."""
    page = cached(RAW / "twnet-0000072.html", TWNET).decode("utf-8", "replace")
    text = html.unescape(re.sub(r"<[^>]+>", "\n", re.sub(r"<script.*?</script>|<style.*?</style>", "", page, flags=re.S)))
    lines = [line.strip() for line in text.split("\n") if line.strip()]
    out = {}
    for i, line in enumerate(lines):
        if line == "open" and i + 2 < len(lines) and lines[i + 1] == lines[i - 1]:
            body = []
            for following in lines[i + 2:]:
                if following == "關閉":
                    break
                body.append(following)
            out[lines[i - 1]] = "".join(body)
    return out


def wikipedia(title: str) -> tuple[str, str]:
    """The article's title after redirects, and its plain text in the Taiwan variant ("" when there is none)."""
    query = urllib.parse.urlencode({"action": "query", "prop": "extracts", "explaintext": 1, "redirects": 1, "titles": title,
                                    "variant": "zh-tw", "format": "json"})
    data = json.loads(cached(RAW / "wikipedia" / f"{title}.json", f"{WIKI_API}?{query}"))
    page = next(iter(data["query"]["pages"].values()))
    return page.get("title", title), page.get("extract", "")


def sentences(text: str) -> list[str]:
    text = re.sub(r"==+[^=]+==+", "。", text)  # headings end a sentence
    return [s.strip() for s in re.split(r"[。！？!?\n]", text) if len(s.strip()) > 3]


def candidates(dish: dict, source: str, url: str, text: str) -> list[dict]:
    out = []
    for sentence in sentences(text):
        for tag, (_, words) in TASTE.items():
            word = next((w for w in words if w in sentence), None)
            if word:
                out.append({"dish": dish["id"], "tag": tag, "word": word, "sentence": sentence, "source": source, "url": url})
    return out


def main() -> None:
    dishes = json.loads((ROOT / "dishes.json").read_text(encoding="utf-8"))["dishes"]
    by_id = {dish["id"]: dish for dish in dishes}
    found = []
    paragraphs = twnet()
    for title, ids in TWNET_DISHES.items():
        for dish_id in ids:
            found += candidates(by_id[dish_id], "觀光署", TWNET, paragraphs[title])
    articles: dict[str, list[str]] = {}
    for dish in dishes:
        chosen = WIKI_TITLES.get(dish["id"])
        tried = ([chosen] if isinstance(chosen, str) else list(chosen)) if chosen else [dish["zh"], *dish["names"]]
        for title in tried:
            real, text = wikipedia(title)
            if text:
                articles.setdefault(dish["id"], []).append(real)
                url = f"https://zh.wikipedia.org/zh-tw/{urllib.parse.quote(real)}"
                found += candidates(dish, "維基百科", url, text)
                if not chosen:  # the first of the dish's own names that has an article
                    break
    out = RAW / "candidates.json"
    out.write_text(json.dumps({"articles": articles, "candidates": found}, ensure_ascii=False, indent=1), encoding="utf-8", newline="\n")
    missing = [dish["id"] for dish in dishes if dish["id"] not in articles]
    print(f"觀光署: {sum(len(ids) for ids in TWNET_DISHES.values())} dishes; Wikipedia: {len(articles)} of {len(dishes)} dishes"
          f" (none for {', '.join(missing) or 'none'}); {len(found)} candidate sentences → dataset/{out.relative_to(ROOT).as_posix()}")


if __name__ == "__main__":
    main()
