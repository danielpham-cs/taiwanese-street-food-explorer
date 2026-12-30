"""Claude reads the foods a sentence leaves out, where the rules in engine.parse_query could not.

The rules know 不要香菜 and "without pork", but not every order and word people use: 香菜不要, 豬肉不吃, 牛肉以外的麵,
免香菜, 蛋就不用了, "minus the egg", "hold the pork". There CLIP was even handed the food as something wanted. So when
a word of refusal is still in the text CLIP would read, Claude is asked which foods the person does not want and
what is left of the request; the sentence is then written the way the rules read it (麵，不要牛肉 / "noodles without
pork") and read by the rules again, so the limits, boosts and chips work as for any other sentence.

Only foods the site knows are kept, and the rest of the request must use the sentence's own words, so Claude can
leave something out but cannot add a wish. Any failure (no credentials, no network, a slow answer) keeps the rules'
reading. Needs credentials for the Claude API in the environment, as the chat does (chat.py).
"""
from __future__ import annotations

import re
import threading
from collections import OrderedDict

import anthropic
from pydantic import BaseModel

MODEL = "claude-opus-5-6"
TIMEOUT = 15.0  # seconds; past it the search goes on with the rules' reading
CACHE = 1024    # sentences remembered, so turning a chip off or paging asks only once

# A word of refusal still in the text CLIP reads: the rules left it there, so they did not understand it.
CUE = re.compile(r"不|沒|無|免|別|除|以外|之外|過敏|拿掉|去掉|(?<![a-z])(?:no|not|without|minus|hold|except|skip|"
                 r"free|allerg\w*|nothing|n['’]t)(?![a-z])", re.I)

SYSTEM = """You read search requests for a site of Taiwanese street food recipes, in Chinese or English.

Find the foods or ingredients the person does NOT want in the dish: 香菜不要, 豬肉不吃, 牛肉以外的麵, 免香菜, 蛋就不用了, \
"minus the egg", "hold the pork", an allergy. Return each as one food, written as in the request (香菜, 牛肉, egg). \
A food the person wants is not one of them, and neither is a dish they only name; a taste or a way of cooking that \
they avoid (不辣, 不要炸的) is not a food.

Also return the rest of the request: the request with only those refusals taken out, every other word kept in the \
request's own language and order (麵, 想吃炒飯, "fried rice"). Empty if nothing else is asked for.

If nothing is left out, return an empty list and the request unchanged."""


class Reading(BaseModel):
    exclude: list[str]
    rest: str


def own_words(rest: str, text: str) -> bool:
    """Whether `rest` only uses the request's words: Chinese characters and English words that are in it."""
    lower = text.lower()
    return all(ch in text for ch in re.findall(r"[\u4e00-\u9fff]", rest)) and \
        all(word in lower for word in re.findall(r"[a-z]+", rest.lower()))


class Reader:
    def __init__(self) -> None:
        self._client: anthropic.Anthropic | None = None
        self._cache: OrderedDict[str, Reading | None] = OrderedDict()
        self._lock = threading.Lock()

    @staticmethod
    def needed(text: str, clip_text: str, excluded: list[str], known_food: re.Pattern) -> bool:
        """Whether to ask: a word of refusal left in the text for CLIP, or one the rules took away without finding
        a food to leave out while a food is still in that text (蝦子不要的小吃 left CLIP with 蝦子)."""
        return bool(CUE.search(clip_text)) or bool(CUE.search(text) and not excluded and known_food.search(clip_text))

    def client(self) -> anthropic.Anthropic:
        if self._client is None:
            self._client = anthropic.Anthropic(timeout=TIMEOUT, max_retries=1)
        return self._client

    def read(self, text: str) -> Reading | None:
        """What Claude says the request leaves out, or None when it could not be asked or said nothing usable."""
        with self._lock:
            if text in self._cache:
                self._cache.move_to_end(text)
                return self._cache[text]
        try:
            response = self.client().messages.parse(
                model=MODEL,
                max_tokens=4000,
                output_config={"effort": "low"},
                system=SYSTEM,
                messages=[{"role": "user", "content": text}],
                output_format=Reading,
            )
            reading = response.parsed_output if response.stop_reason == "end_turn" else None
        except (anthropic.AnthropicError, ValueError):  # no credentials, network, refusal, output not matching Reading
            return None  # not remembered: the next search may succeed
        with self._lock:
            self._cache[text] = reading
            while len(self._cache) > CACHE:
                self._cache.popitem(last=False)
        return reading

    def rewrite(self, text: str, known_food: re.Pattern) -> tuple[str, list[str]] | None:
        """The request as the rules read it, with the foods Claude found left out; None to keep the rules' reading."""
        reading = self.read(text)
        if not reading:
            return None
        foods = list(dict.fromkeys(w.strip() for w in reading.exclude if w.strip() and known_food.fullmatch(w.strip())))
        if not foods or not own_words(reading.rest, text):
            return None
        rest = reading.rest.strip(" ,，。")
        if re.search(r"[\u4e00-\u9fff]", text):
            return (f"{rest}，" if rest else "") + "不要" + "、".join(foods), foods
        return (f"{rest} " if rest else "") + "without " + " or ".join(foods), foods
