"""Tests for the accounts, the food diary and the drink pairing (diary.py, engine.pairing). They use a database of
their own in a temporary folder, and no model.

Run from the repository root: dataset/.venv/bin/python -m unittest explorer.test_diary
"""
import pathlib
import tempfile
import unittest

from .diary import Diary, DiaryError, targets
from .test_engine import engine

PROFILE = {"sex": "female", "age": 22, "height": 160, "weight": 52, "activity": "light", "goal": "keep"}


class Needs(unittest.TestCase):
    def test_mifflin_st_jeor(self):
        # resting: 10*52 + 6.25*160 - 5*22 - 161 = 1249; times 1.375 for light activity
        need = targets(PROFILE)
        self.assertEqual(need["resting"], 1249)
        self.assertEqual(need["kcal"], round(1249 * 1.375))
        self.assertEqual(need["protein"], round(need["kcal"] * 0.15 / 4))
        self.assertEqual(need["fat"], round(need["kcal"] * 0.30 / 9))
        self.assertEqual(need["bmi"], 20.3)

    def test_shares_stay_in_the_guidelines(self):
        # the Health Promotion Administration's ranges: carbohydrate 50-60%, protein 10-20%, fat 20-30%
        for goal in ("lose", "keep", "gain"):
            shares = targets({**PROFILE, "goal": goal})["shares"]
            self.assertAlmostEqual(sum(shares.values()), 1)
            self.assertTrue(0.5 <= shares["carbs"] <= 0.6 and 0.1 <= shares["protein"] <= 0.2 and 0.2 <= shares["fat"] <= 0.3)

    def test_goals(self):
        keep = targets(PROFILE)["kcal"]
        self.assertLess(targets({**PROFILE, "goal": "lose"})["kcal"], keep)
        self.assertGreater(targets({**PROFILE, "goal": "gain", "sex": "female"})["kcal"], keep)
        self.assertGreater(targets({**PROFILE, "sex": "male"})["kcal"], keep)


class Diaries(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.diary = Diary(engine, pathlib.Path(self.folder.name) / "test.db")

    def tearDown(self):
        self.folder.cleanup()

    def test_accounts(self):
        user, token = self.diary.register("小明", "a long password")
        self.assertEqual(self.diary.user(token), user)
        with self.assertRaises(DiaryError) as taken:
            self.diary.register("小明", "another password")
        self.assertEqual(taken.exception.code, "taken")
        with self.assertRaises(DiaryError):
            self.diary.register("x", "a long password")  # too short a name
        with self.assertRaises(DiaryError):
            self.diary.register("小華", "short")
        with self.assertRaises(DiaryError) as wrong:
            self.diary.login("小明", "not the password")
        self.assertEqual(wrong.exception.code, "wrong")
        again, second = self.diary.login("小明", "a long password")
        self.assertEqual(again, user)
        self.diary.logout(token)
        self.assertIsNone(self.diary.user(token))
        self.assertEqual(self.diary.user(second), user)  # the other session stays

    def test_passwords_are_not_stored(self):
        self.diary.register("小明", "a long password")
        with self.diary.db() as db:
            row = db.execute("SELECT * FROM users").fetchone()
        self.assertNotIn(b"a long password", bytes(row["hash"]))

    def test_wrong_passwords_lock_the_name(self):
        self.diary.register("小明", "a long password")
        for _ in range(5):
            with self.assertRaises(DiaryError):
                self.diary.login("小明", "not the password")
        with self.assertRaises(DiaryError) as locked:
            self.diary.login("小明", "a long password")
        self.assertEqual(locked.exception.code, "locked")

    def test_a_day(self):
        user, _ = self.diary.register("小明", "a long password")
        self.diary.save_profile(user["id"], PROFILE)
        first = self.diary.add_meal(user["id"], {"day": "2026-12-29", "dish": "oyster-omelette", "portion": 1})
        self.assertEqual(first["new_stamp"], "oyster-omelette")
        self.assertIsNone(self.diary.add_meal(user["id"], {"day": "2026-12-29", "dish": "oyster-omelette", "portion": 0.5})["new_stamp"])
        self.diary.add_meal(user["id"], {"day": "2026-12-29", "name_zh": "拿鐵", "kcal": 150, "protein": 8, "fat": 6, "carbs": 15})
        self.diary.add_meal(user["id"], {"day": "2026-12-28", "name_zh": "前一天", "kcal": 500, "protein": 1, "fat": 1, "carbs": 1})
        day = self.diary.day(user["id"], "2026-12-29")
        sold = engine.dish_nutrition["oyster-omelette"]["serving"]
        self.assertEqual(len(day["meals"]), 3)
        self.assertAlmostEqual(day["eaten"]["kcal"], round(sold["kcal"] * 1.5, 1) + 150, places=0)
        self.assertAlmostEqual(day["left"]["kcal"], day["targets"]["kcal"] - day["eaten"]["kcal"], places=0)
        self.assertEqual(day["week"]["2026-12-28"], 500)
        self.assertNotIn("oyster-omelette", [s["dish"] for s in day["suggestions"]])
        self.diary.delete_meal(user["id"], day["meals"][0]["id"])
        self.assertEqual(len(self.diary.day(user["id"], "2026-12-29")["meals"]), 2)

    def test_one_cannot_touch_anothers_meals(self):
        one, _ = self.diary.register("小明", "a long password")
        two, _ = self.diary.register("小華", "a long password")
        meal = self.diary.add_meal(one["id"], {"day": "2026-12-29", "dish": "douhua"})
        with self.assertRaises(DiaryError):
            self.diary.delete_meal(two["id"], meal["id"])
        self.assertEqual(self.diary.day(two["id"], "2026-12-29")["meals"], [])

    def test_bad_input(self):
        user, _ = self.diary.register("小明", "a long password")
        for body in ({"day": "yesterday", "dish": "douhua"}, {"day": "2026-12-29", "dish": "pizza"},
                     {"day": "2026-12-29", "dish": "douhua", "portion": 0}, {"day": "2026-12-29", "name_zh": "x", "kcal": -5,
                                                                              "protein": 1, "fat": 1, "carbs": 1}):
            with self.subTest(body), self.assertRaises(DiaryError):
                self.diary.add_meal(user["id"], body)
        with self.assertRaises(DiaryError):
            self.diary.save_profile(user["id"], {**PROFILE, "height": 20})

    def test_suggestions_fill_what_is_left(self):
        # with mostly protein left, the first suggestion fills protein
        picks = self.diary.suggest({"kcal": 300, "protein": 40, "fat": 2, "carbs": 5}, set())
        self.assertEqual(picks[0]["fills"], "protein")
        self.assertTrue(all(p["serving"]["kcal"] <= 600 for p in picks))
        # with almost nothing left, only light dishes
        self.assertTrue(all(p["serving"]["kcal"] <= 160 for p in self.diary.suggest({"kcal": 100, "protein": 5, "fat": 5, "carbs": 5}, set())))

    def test_stamps(self):
        user, _ = self.diary.register("小明", "a long password")
        self.assertTrue(self.diary.stamp(user["id"], "douhua", "cooked"))
        self.assertFalse(self.diary.stamp(user["id"], "douhua", "cooked"))
        self.assertEqual(list(self.diary.passport(user["id"])["stamps"]["douhua"]), ["cooked"])


class Pairing(unittest.TestCase):
    def test_reasons(self):
        self.assertEqual(engine.pairing("beef-noodle-soup")["reason"], "spicy")
        self.assertEqual(engine.pairing("egg-crepe")["reason"], "breakfast")
        self.assertEqual(engine.pairing("egg-crepe")["drinks"][0]["dish"], "soy-milk")
        self.assertEqual(engine.pairing("fried-chicken-cutlet")["reason"], "greasy")
        self.assertEqual(engine.pairing("fried-chicken-cutlet")["drinks"][0]["dish"], "sour-plum-drink")
        self.assertIsNone(engine.pairing("bubble-milk-tea"))

    def test_every_dish(self):
        for dish in engine.dishes:
            pairing = engine.pairing(dish)
            if pairing:
                with self.subTest(dish):
                    self.assertTrue(pairing["drinks"])
                    self.assertTrue(all(engine.recipes[engine.typical[d["dish"]]]["dish_category"] == "drink" for d in pairing["drinks"]))


if __name__ == "__main__":
    unittest.main()
