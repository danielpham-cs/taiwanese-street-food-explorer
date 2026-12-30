"""Tests for what the search does besides CLIP: reading limits from a sentence, leaving ingredients out, and the
numbers per serving. They need the processed dataset but no model.

Run from the repository root: dataset/.venv/bin/python -m unittest explorer.test_engine
"""
import json
import re
import unittest

from .engine import PLAUSIBLE, PUNGENT, TASTE_WORDS, Engine

engine = Engine()


def read(text: str) -> dict:
    """The limits, boosts and exclusions read from a sentence, without the ones that are not there."""
    parsed = engine.parse(text)
    return {key: value for key, value in vars(parsed).items() if value and key != "clip_text"}


def passing(*excluded: str) -> list[dict]:
    """The recipes left when these ingredients are ruled out."""
    return [recipe for i, recipe in enumerate(engine.recipes) if engine.passes(i, {}, list(excluded), [])[0]]


class ReadingASentence(unittest.TestCase):
    def check(self, cases: dict[str, dict]) -> None:
        for text, expected in cases.items():
            with self.subTest(text):
                self.assertEqual(read(text), expected)

    def test_the_assignments_own_sentences(self):
        self.check({
            "外皮酥脆、裡面有蚵仔和雞蛋的台灣小吃。": {"ingredients": ["蚵仔", "雞蛋"], "tastes": ["crispy"]},
            "希望找一道有雞肉、蔬菜，且熱量不要太高的料理。": {"groups": ["chicken", "vegetable"], "max_kcal": 450},
            "我想找一道適合兩個人吃、含有海鮮，而且製作時間不超過 30 分鐘的台灣料理。": {"max_minutes": 30, "people": 2, "seafood": True},
        })

    def test_time(self):
        self.check({
            "a seafood dish for two people that takes no more than 30 minutes": {"max_minutes": 30, "people": 2, "seafood": True},
            "at most 45 minutes": {"max_minutes": 45},
            "less than an hour": {"max_minutes": 60},
            "半小時內": {"max_minutes": 30},
            "一個半小時以內": {"max_minutes": 90},
            "1 小時 30 分以內": {"max_minutes": 90},
            "三十五分鐘內": {"max_minutes": 35},
            "快速的早餐": {"max_minutes": 30, "category": "breakfast"},
        })

    def test_at_least_is_not_at_most(self):
        self.check({"30 分鐘以上": {}, "製作時間超過 60 分鐘": {}, "500 大卡以上": {}, "蛋白質不超過 10 克": {}})

    def test_calories_and_protein(self):
        self.check({
            "500 大卡以下的麵": {"groups": ["noodle"], "max_kcal": 500},
            "熱量低於 500 大卡": {"max_kcal": 500},
            "每份不超過五百大卡": {"max_kcal": 500},
            "熱量 400 以下": {"max_kcal": 400},
            "soup under 400 calories": {"max_kcal": 400},
            "蛋白質 30 克以上": {"min_protein": 30},
            "at least 30 g of protein": {"min_protein": 30},
        })

    def test_words_inside_other_words(self):
        self.check({
            "十分酥脆的小吃": {"tastes": ["crispy"]},
            "Taiwanese breakfast": {"category": "breakfast"},
            "fast food": {},
            "slightly sweet, a delight": {"tastes": ["sweet"]},
            "low price eggplant": {},
            "一道好吃的菜": {},
            "晚飯": {},
        })

    def test_questions_rule_nothing_out(self):
        self.check({"有沒有雞肉料理？": {"groups": ["chicken"]}, "要不要加蛋": {"groups": ["egg"]}})

    def test_exclusions(self):
        self.check({
            "沒有豬肉的便當": {"category": "bento", "exclude": ["豬肉"]},
            "不吃牛肉、豬肉的麵": {"groups": ["noodle"], "exclude": ["牛肉", "豬肉"]},
            "不要花生和香菜的刈包": {"ingredients": ["刈包"], "exclude": ["花生", "香菜"]},
            "不要香菜、蔥花很多的煎餅": {"exclude": ["香菜"]},
            "不要香菜但要花生": {"ingredients": ["花生"], "exclude": ["香菜"]},
            "noodles without pork, beef or shrimp": {"groups": ["noodle"], "exclude": ["pork", "beef", "shrimp"]},
            "without pork, egg fried rice": {"groups": ["egg", "rice"], "exclude": ["pork"]},
            "no soy sauce": {"exclude": ["soy sauce"]},
        })

    def test_other_ways_to_say_no(self):
        self.check({
            "不愛吃香菜": {"exclude": ["香菜"]},
            "不太喜歡豬肉": {"exclude": ["豬肉"]},
            "不辣的麵": {"groups": ["noodle"], "exclude": ["辣"]},
            "除了牛肉以外的麵": {"groups": ["noodle"], "exclude": ["牛肉"]},
            "除了牛肉，還要豬肉": {"ingredients": ["牛肉", "豬肉"]},  # beef as well as pork
            "不要牛肉麵": {"exclude": ["牛肉麵"]},
            "I don't want to eat beef": {"exclude": ["beef"]},
            "noodles except beef": {"groups": ["noodle"], "exclude": ["beef"]},
            "non-spicy noodles": {"groups": ["noodle"], "exclude": ["spicy"]},
            "no fried chicken": {"exclude": ["chicken"]},
            "no pork, beef noodle soup": {"groups": ["beef", "noodle"], "exclude": ["pork"]},
        })

    def test_allergies_are_exclusions(self):
        self.check({
            "我對花生和蝦過敏": {"exclude": ["花生", "蝦"]},
            "allergic to peanuts": {"exclude": ["peanuts"]},
            "peanut-free dessert": {"category": "dessert", "exclude": ["peanut"]},
        })

    def test_what_is_not_an_ingredient_is_not_filtered_on(self):
        # nor does CLIP read it as a wish
        self.check({"不要油炸的雞肉": {"groups": ["chicken"]}, "不要太辣的牛肉麵": {"groups": ["noodle"], "ingredients": ["牛肉"]}})
        self.assertEqual(engine.parse("不要油炸的雞肉").clip_text, "雞肉")

    def test_only_limits_leave_a_neutral_text(self):
        self.assertEqual(engine.parse("500 大卡以下").clip_text, "台灣小吃")
        self.assertEqual(engine.parse("under 30 minutes").clip_text, "Taiwanese street food")


class LeavingIngredientsOut(unittest.TestCase):
    def test_nothing_made_with_it_is_left(self):
        # the recipes' own wording, not the engine's lists; 素 marks a vegetarian version
        for words, trace in {
            ("豬肉", "豬", "pork"): r"豬|排骨|五花|腸|臘|培根|(?<!素)火腿|貢丸|(?<!素)肉燥|肉鬆|肉羹|(?<!牛)里肌|大骨",
            ("牛肉", "牛", "beef"): r"牛(?!奶|頭|角)",
            ("雞肉", "雞", "chicken"): r"(?<!素豆)雞(?!蛋|醬)",  # 素豆雞 is soy; 泰式甜雞醬 a chili sauce
            ("蛋", "eggs"): r"蛋|美乃滋",
            ("花生", "peanut", "peanuts"): r"花生",
            ("香菜", "cilantro", "coriander"): r"香菜",
            ("大蒜", "garlic"): r"蒜",
            ("肉", "meat"): r"豬|牛肉|雞胸|雞腿|羊肉|排骨|五花|香腸|(?<!素)肉燥",
        }.items():
            for word in words:
                left = [line["raw"] for recipe in passing(word) for line in recipe["ingredients"] if re.search(trace, line["raw"])]
                with self.subTest(word):
                    self.assertEqual(left, [])

    def test_a_dish_named_after_it_goes_too(self):
        # whatever the recipe lists: 炸排骨飯 has 豬大排, and 滷肉飯 for the topping alone doesn't list its rice
        for word, name in {"排骨": "排骨", "肉燥": "肉燥", "豆漿": "豆漿", "飯": "飯", "米飯": "飯", "rice": "飯"}.items():
            with self.subTest(word):
                self.assertEqual([recipe["title"] for recipe in passing(word) if name in recipe["title"]], [])
        self.assertEqual([recipe["dish_en"] for recipe in passing("tofu") if "tofu" in recipe["dish_en"].lower()], [])

    def test_look_alikes_stay(self):
        for word, other in {"米": "米酒", "飯": "玉米粒", "蔥": "洋蔥", "豬肉": "鮪魚水餃", "milk": "豆漿"}.items():
            left = {name for recipe in passing(word) for name in (recipe["title"], *(line["name"] for line in recipe["ingredients"]))}
            with self.subTest(word):
                self.assertIn(other, left)

    def test_must_have_is_not_met_by_a_trace(self):
        lard_only = [i for i, meta in enumerate(engine.meta) if "豬油" in meta["names"] and "pork" not in meta["groups"]]
        self.assertTrue(lard_only)
        self.assertFalse(any(engine.has_word(i, "豬肉") for i in lard_only))


class Fridge(unittest.TestCase):
    def test_plurals_find_the_same_dishes(self):
        for one, many in {"egg": "eggs", "mushroom": "mushrooms", "tomato": "tomatoes", "oyster": "oysters"}.items():
            with self.subTest(many):
                found = [recipe["id"] for recipe in engine.fridge([one])["results"]]
                self.assertTrue(found)
                self.assertEqual([recipe["id"] for recipe in engine.fridge([many])["results"]], found)


class Servings(unittest.TestCase):
    def test_a_topping_comes_with_its_rice(self):
        for recipe in engine.recipes:
            nutrition = engine.recipe_nutrition[recipe["id"]]
            if recipe["dish"] in ("lu-rou-fan", "kong-rou-fan", "chicken-leg-bento") and nutrition["per_serving"]:
                has_rice = any("飯" in line["name"] or "米" == line["name"][-1:] for line in recipe["ingredients"])
                with self.subTest(recipe["title"], id=recipe["id"]):
                    self.assertTrue(has_rice or nutrition["added"])
                    self.assertGreater(nutrition["per_serving"]["carbs"], 40)

    def test_an_implausible_estimate_is_not_shown(self):
        # a recipe's own serving is believed only within half to twice the dish's serving as sold
        low, high = PLAUSIBLE
        for i, recipe in enumerate(engine.recipes):
            serving, sold = engine.card(i)["serving"], engine.dish_nutrition[recipe["dish"]]["serving"]["kcal"]
            with self.subTest(recipe["title"], id=recipe["id"]):
                self.assertTrue(serving["source"] == "dish" or low * sold <= serving["kcal"] <= high * sold)
        shown = sorted({engine.card(i)["serving"]["kcal"] for i in engine.dish_members["popcorn-chicken"]})
        self.assertNotIn(249, shown)
        self.assertNotIn(1333, shown)

    def test_the_calorie_limit_holds_for_the_number_shown(self):
        for i in range(len(engine.recipes)):
            if engine.passes(i, {"max_kcal": 450}, [], [])[0]:
                self.assertLessEqual(engine.card(i)["serving"]["kcal"], 450)


class Topic(unittest.TestCase):
    def test_a_query_about_the_collection_is_not_asked_whether_it_is(self):
        # naming a category or part of a dish's name: "飲料" and "tea" are closer to "a photo of coffee" than to any drink
        for text in ("飲料", "冰涼的飲料", "有沒有什麼熱飲", "茶", "tea", "a cold drink", "甜點", "便宜的早餐", "500 大卡以下"):
            with self.subTest(text):
                self.assertTrue(engine.about_collection(engine.parse(text)))
        for text in ("義大利披薩", "pizza", "咖啡", "a cup of coffee", "啤酒", "紅酒", "steak", "日式拉麵"):
            with self.subTest(text):
                self.assertFalse(engine.about_collection(engine.parse(text)))


class Drinks(unittest.TestCase):
    def test_every_dish_has_recipes_and_a_serving_as_sold(self):
        for dish in engine.dishes:
            with self.subTest(dish):
                self.assertTrue(engine.dish_members[dish])
                self.assertGreater(engine.dish_nutrition[dish]["serving"]["kcal"], 0)

    def test_a_drink_query_keeps_to_drinks(self):
        self.assertEqual(read("冰涼的飲料"), {"category": "drink", "tastes": ["cold"]})
        drinks = {recipe["dish"] for recipe in engine.recipes if recipe["dish_category"] == "drink"}
        self.assertTrue({"winter-melon-tea", "papaya-milk", "sour-plum-drink", "grass-jelly-tea", "mung-bean-soup", "red-bean-soup"} <= drinks)


class WinterTonics(unittest.TestCase):
    TONICS = {"ginger-duck", "mutton-hot-pot", "sesame-oil-chicken", "rice-wine-chicken", "herbal-pork-ribs"}

    def test_the_five_dishes_and_their_recipes(self):
        tonic = {recipe["dish"] for recipe in engine.recipes if recipe["dish_category"] == "tonic"}
        self.assertEqual(tonic, self.TONICS)
        self.assertEqual(sum(recipe["dish_category"] == "tonic" for recipe in engine.recipes), 36)

    def test_chicken_in_a_query_is_still_any_chicken(self):
        # a 麻油雞 recipe lists plain 雞肉; it is 雞肉塊 in the data, so 雞肉 in a sentence stays the chicken group
        self.assertEqual(read("有雞肉的料理"), {"groups": ["chicken"]})
        self.assertNotIn("雞肉", {i["name"] for recipe in engine.recipes for i in recipe["ingredients"]})

    def test_rice_wine_is_not_in_a_serving_as_sold(self):
        for dish in self.TONICS:
            with self.subTest(dish):
                self.assertFalse(any("wine" in item["name"].lower() for item in engine.dish_nutrition[dish]["items"]))


class NightMarket(unittest.TestCase):
    """Batch 2: eleven night-market dishes and desserts."""
    DISHES = {"pepper-bun", "xiao-long-bao", "sweet-potato-balls", "pig-blood-cake", "salty-chicken", "lu-wei", "you-fan",
              "mi-tai-mu", "taro-balls", "aiyu-jelly", "hot-grass-jelly"}

    def test_the_dishes_and_their_recipes(self):
        for dish in self.DISHES:
            with self.subTest(dish):
                self.assertGreaterEqual(len(engine.dish_members[dish]), 3)
                self.assertGreater(engine.dish_nutrition[dish]["serving"]["kcal"], 0)

    def test_a_dish_found_by_its_name(self):
        for dish in self.DISHES:
            zh = engine.recipes[engine.dish_members[dish][0]]["dish_zh"]
            with self.subTest(zh):
                self.assertEqual(engine.search(text=zh, group_by_dish=True)["results"][0]["dish"], dish)

    def test_vegetarian_or_not(self):
        diets = {engine.recipes[i]["title"]: engine.meta[i]["diet"] for d in self.DISHES for i in engine.dish_members[d]}
        self.assertIsNone(diets["豬血糕"])  # pig blood
        self.assertIsNotNone(diets["素食滷味"])  # mock meat, written with 素


class Taste(unittest.TestCase):
    def test_taste_words_and_the_things_that_only_look_like_them(self):
        for text, tastes in {"酥脆的炸物": ["crispy"], "酸酸甜甜的": ["sweet", "sour"], "冰涼消暑的甜湯": ["sweet", "cold"],
                             "a sweet cold drink": ["sweet", "cold"], "Q彈有嚼勁的": ["chewy"], "適合冬天吃的": ["hot"],
                             "酸菜": [], "甜辣醬": [], "冰糖": [], "熱狗": [], "熱量不要太高": [], "不要太辣": []}.items():
            with self.subTest(text):
                self.assertEqual(engine.parse(text).tastes, tastes)

    def test_every_tag_has_its_sentence_and_source(self):
        for dish, tags in engine.taste.items():
            self.assertIn(dish, engine.dishes)
            for tag in tags:
                entry = engine.taste_entry(dish, tag)
                with self.subTest(dish, tag=tag):
                    self.assertIn(tag, TASTE_WORDS)
                    self.assertTrue(entry["quote"] and entry["url"].startswith("https://") and entry["source"]["zh"])


class Vegetarian(unittest.TestCase):
    def test_reading_it_from_a_sentence(self):
        for text, diet in {"素食的早餐": "vegetarian", "全素的甜點": "vegan", "蛋奶素": "vegetarian", "奶蛋素": "vegetarian",
                           "蛋素的早餐": "egg", "奶素的點心": "dairy", "五辛素": "pungent", "五辛素的麵": "pungent",
                           "我吃素，不吃五辛": "vegetarian", "vegan drink": "vegan", "vegetarian breakfast": "vegetarian",
                           "lacto-ovo vegetarian": "vegetarian", "ovo-vegetarian": "egg", "lacto vegetarian": "dairy",
                           "素肉燥飯": None}.items():
            with self.subTest(text):
                self.assertEqual(engine.parse(text).diet, diet)

    def test_the_labels_of_the_ministry(self):
        # only 五辛素 has 五辛; 蛋素 has eggs and no dairy, 奶素 the other way round, 全素 neither
        for i, meta in enumerate(engine.meta):
            if meta["diet"] and meta["diet"] != "pungent":
                with self.subTest(engine.recipes[i]["title"]):
                    self.assertFalse(meta["pungent"])
                    self.assertEqual((meta["eggs"], meta["dairy"]), {"vegan": (False, False), "egg": (True, False),
                                                                     "dairy": (False, True), "vegetarian": (True, True)}[meta["diet"]])
        self.assertTrue(PUNGENT.search("蕎頭") and not PUNGENT.search("蕎麥麵"))

    def test_what_a_bought_ingredient_may_hide(self):
        def of(title):
            return [m for i, m in enumerate(engine.meta) if engine.recipes[i]["title"] == title]
        self.assertTrue(all(m["diet"] == "pungent" for m in of("薄燒餅")))  # 青醬 has garlic
        self.assertEqual([m["diet"] for m in of("蔥蛋餅")], ["pungent"])  # the scallion is in the bought 攤餅
        self.assertEqual([m["diet"] for m in of("小珍珠奶茶")], ["vegan"])  # 奶茶專用基底紅茶 is tea
        self.assertTrue(any(c["why"] == "creamer" for m in of("珍珠奶茶") for c in m["caution"]))
        self.assertTrue(any(c["why"] == "alcohol" for m in of("滷蛋") for c in m["caution"]))
        self.assertFalse([m for m in engine.meta if m["caution"] and not m["diet"]])  # only for meatless recipes

    def test_a_vegetarian_recipe_has_no_meat_or_fish(self):
        for i, recipe in enumerate(engine.recipes):
            if engine.meta[i]["diet"]:
                with self.subTest(recipe["title"], id=recipe["id"]):
                    self.assertFalse(engine.meta[i]["groups"].keys() & {"chicken", "pork", "beef", "seafood", "fish", "shrimp", "oyster"})
        dumplings = [i for i, r in enumerate(engine.recipes) if r["title"] == "麻醬水餃"]
        self.assertTrue(dumplings and engine.meta[dumplings[0]]["diet"] is None)  # bought dumplings have meat

    def test_the_filter(self):
        # each takes its own label and the stricter ones
        takes = {"vegan": {"vegan"}, "egg": {"vegan", "egg"}, "dairy": {"vegan", "dairy"},
                 "vegetarian": {"vegan", "egg", "dairy", "vegetarian"}, "pungent": {"vegan", "egg", "dairy", "vegetarian", "pungent"}}
        for diet, labels in takes.items():
            for i in range(len(engine.recipes)):
                ok, _ = engine.passes(i, {"diet": diet}, [], [])
                self.assertEqual(ok, engine.meta[i]["diet"] in labels, (diet, engine.recipes[i]["title"]))


class Chatting(unittest.TestCase):
    def test_the_site_data_sent_with_a_question(self):
        from .chat import Chat
        chat = Chat(engine)
        data, links = chat.site_data("素食的早餐", "soy-milk", engine.recipes[engine.dish_members["soy-milk"][0]]["id"])
        self.assertTrue(links and all(link["dish"] in engine.dishes for link in links))
        self.assertIn("diet", data["search"]["read as"])
        self.assertEqual(data["page"]["dish"], "soy-milk")
        self.assertIn("ingredients", data["page"]["recipe being read"])
        self.assertEqual(len(chat.catalog().splitlines()), len(engine.dishes))

    def test_without_credentials_it_says_so(self):
        from .chat import Chat

        class NoKey:  # what the SDK does when it finds no credentials, without calling the API
            class beta:
                class messages:
                    @staticmethod
                    def stream(**kwargs):
                        raise TypeError("Could not resolve authentication method. Expected one of api_key, auth_token")

        chat = Chat(engine)
        chat._client = NoKey()
        events = [json.loads(line[6:]) for chunk in chat.stream("有什麼素食早餐？", [], None, None, "zh") for line in chunk.splitlines() if line]
        self.assertEqual(events[0]["type"], "dishes")
        self.assertEqual(events[-1], {"type": "error", "code": "setup"})

class EnglishSteps(unittest.TestCase):
    def test_every_recipe_has_one_english_step_per_chinese_step(self):
        for recipe in engine.recipes:
            with self.subTest(recipe["title"], id=recipe["id"]):
                english = engine.detail(recipe["id"])["steps_en"]
                self.assertIsNotNone(english)
                self.assertFalse([step for step in english if re.search(r"[一-鿿]", step)])


if __name__ == "__main__":
    unittest.main()
