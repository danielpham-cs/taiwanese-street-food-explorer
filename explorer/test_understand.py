"""Tests for Claude's reading of the foods a sentence leaves out (understand.py), with a stand-in for Claude: when
it is asked, what of its answer is kept, and that the rules' reading stays when it fails. No network.

Run from the repository root: dataset/.venv/bin/python -m unittest explorer.test_understand
"""
import unittest

from .test_engine import engine
from .understand import Reader, Reading


class StandIn(Reader):
    """Answers from a table instead of asking Claude, and counts the questions."""
    def __init__(self, answers: dict[str, Reading | None]) -> None:
        super().__init__()
        self.answers, self.asked = answers, []

    def read(self, text: str) -> Reading | None:
        self.asked.append(text)
        return self.answers.get(text)


def parse_with(answers: dict) -> tuple:
    reader = StandIn(answers)
    engine.reader = reader
    try:
        return reader, {text: engine.parse(text) for text in answers}
    finally:
        engine.reader = None


class WhenToAsk(unittest.TestCase):
    def needed(self, text: str) -> bool:
        parsed = engine.parse(text)
        return Reader.needed(text, parsed.clip_text, parsed.exclude, engine._known_food)

    def test_asks_when_the_rules_left_a_refusal(self):
        for text in ("香菜不要", "豬肉不吃", "牛肉以外的麵", "免香菜的小吃", "fried rice minus the egg", "noodles but hold the pork"):
            self.assertTrue(self.needed(text), text)

    def test_asks_when_a_refusal_was_taken_and_a_food_is_left(self):
        self.assertTrue(self.needed("蝦子不要的小吃"))  # the rules left CLIP with 蝦子

    def test_does_not_ask_what_the_rules_read(self):
        for text in ("不要香菜", "不吃牛肉的麵", "除了牛肉以外的湯", "不辣的麵", "牛肉麵", "without pork", "蚵仔煎不加蛋"):
            self.assertFalse(self.needed(text), text)


class WhatIsKept(unittest.TestCase):
    def test_a_refusal_in_another_order(self):
        reader, parsed = parse_with({"30分鐘內的麵，香菜不要": Reading(exclude=["香菜"], rest="30分鐘內的麵")})
        reading = parsed["30分鐘內的麵，香菜不要"]
        self.assertEqual(reading.exclude, ["香菜"])
        self.assertEqual(reading.by_claude, ["香菜"])
        self.assertEqual(reading.max_minutes, 30)  # the rest is read by the rules as before
        self.assertEqual(reading.clip_text, "麵")
        chip = next(c for c in reading.chips() if c["type"] == "exclude")
        self.assertEqual(chip["by"], "claude")

    def test_english(self):
        _, parsed = parse_with({"fried rice minus the egg": Reading(exclude=["egg"], rest="fried rice")})
        self.assertEqual(parsed["fried rice minus the egg"].exclude, ["egg"])
        self.assertEqual(parsed["fried rice minus the egg"].clip_text, "fried rice")

    def test_unknown_foods_are_dropped(self):
        _, parsed = parse_with({"豬肉不吃": Reading(exclude=["豬肉", "獨角獸"], rest="")})
        self.assertEqual(parsed["豬肉不吃"].exclude, ["豬肉"])

    def test_claude_cannot_add_a_wish(self):
        _, parsed = parse_with({"豬肉不吃": Reading(exclude=["豬肉"], rest="牛肉麵")})  # words not in the sentence
        self.assertEqual(parsed["豬肉不吃"].exclude, [])
        self.assertEqual(parsed["豬肉不吃"].by_claude, [])

    def test_a_failure_keeps_the_rules_reading(self):
        _, parsed = parse_with({"香菜不要": None})
        self.assertEqual(parsed["香菜不要"].exclude, [])
        self.assertEqual(parsed["香菜不要"].clip_text, engine.parse("香菜不要").clip_text)

    def test_nothing_left_out(self):
        _, parsed = parse_with({"不油炸的點心": Reading(exclude=[], rest="不油炸的點心")})
        self.assertEqual(parsed["不油炸的點心"].exclude, [])

    def test_not_asked_for_what_the_rules_read(self):
        reader, parsed = parse_with({"不要香菜": Reading(exclude=["蔥"], rest="")})
        self.assertEqual(reader.asked, [])
        self.assertEqual(parsed["不要香菜"].exclude, ["香菜"])


if __name__ == "__main__":
    unittest.main()
