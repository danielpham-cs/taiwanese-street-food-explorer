"""What a meal in a photo gives, estimated by Claude, for the food diary when the photo is not one of the site's 74
dishes (or the person says the site's guess is wrong).

The photo goes to Claude with the question; the answer comes back in a fixed JSON shape (structured outputs), so the
page can show it and the diary can store it. It is an estimate from a picture: the page says so, and the person can
correct the numbers before saving. Needs the same credentials as the chat (chat.py).
"""
from __future__ import annotations

import base64
import io
import json

import anthropic
from PIL import Image, ImageOps

MODEL = "claude-opus-5-5"
MAX_TOKENS = 8000
LONGEST_SIDE = 1024  # px: enough to see what is on the plate, and fewer image tokens than a phone's full photo

INSTRUCTIONS = """You estimate the nutrition of a meal from a photo for the food diary of 台灣小吃探索, a Taiwanese street \
food site. Estimate for the portion one person would eat of what is visible (one bowl, one plate, one cup), unless the \
photo clearly shows more. Where you know them, use values from Taiwan's TFDA food composition database \
(食品營養成分資料庫) for the foods you see; account for frying oil, sauces and sugar in drinks. List the main items \
with their grams. If the photo is not of food or drink, set is_food to false and give zeros. Give names in Traditional \
Chinese (Taiwan) and English, and a one-sentence note in each language on what the estimate is least sure of."""

SCHEMA = {
    "type": "object",
    "properties": {
        "is_food": {"type": "boolean"},
        "name_zh": {"type": "string"},
        "name_en": {"type": "string"},
        "items": {"type": "array", "items": {
            "type": "object",
            "properties": {"name_zh": {"type": "string"}, "name_en": {"type": "string"}, "grams": {"type": "number"}},
            "required": ["name_zh", "name_en", "grams"], "additionalProperties": False}},
        "kcal": {"type": "number"},
        "protein": {"type": "number"},
        "fat": {"type": "number"},
        "carbs": {"type": "number"},
        "confidence": {"type": "string", "enum": ["low", "medium", "high"]},
        "note_zh": {"type": "string"},
        "note_en": {"type": "string"},
    },
    "required": ["is_food", "name_zh", "name_en", "items", "kcal", "protein", "fat", "carbs", "confidence", "note_zh", "note_en"],
    "additionalProperties": False,
}


class EstimateError(Exception):
    """`code` as in chat.py: setup (no credentials), busy, offline, refusal, failed."""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


def jpeg(data: bytes) -> str:
    with Image.open(io.BytesIO(data)) as image:
        image = ImageOps.exif_transpose(image).convert("RGB")
        image.thumbnail((LONGEST_SIDE, LONGEST_SIDE))
        buffer = io.BytesIO()
        image.save(buffer, "JPEG", quality=85)
    return base64.standard_b64encode(buffer.getvalue()).decode("ascii")


class Estimator:
    def __init__(self) -> None:
        self._client: anthropic.Anthropic | None = None

    def client(self) -> anthropic.Anthropic:
        if self._client is None:
            self._client = anthropic.Anthropic()
        return self._client

    def estimate(self, photo: bytes, hint: str = "") -> dict:
        content = [
            {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": jpeg(photo)}},
            {"type": "text", "text": "Estimate this meal." + (f" The person says it is: {hint[:80]}" if hint.strip() else "")},
        ]
        try:
            response = self.client().beta.messages.create(
                model=MODEL,
                max_tokens=MAX_TOKENS,
                system=INSTRUCTIONS,
                messages=[{"role": "user", "content": content}],
                output_config={"effort": "medium", "format": {"type": "json_schema", "schema": SCHEMA}},
                betas=["server-side-fallback-2026-07-01"],
                fallbacks="default",  # if Claude Opus 5.5 declines, the API retries on a fallback model
            )
        except TypeError as error:  # the SDK found no credentials
            if "authentication" not in str(error):
                raise
            raise EstimateError("setup") from error
        except (anthropic.AuthenticationError, anthropic.PermissionDeniedError) as error:
            raise EstimateError("setup") from error
        except anthropic.RateLimitError as error:
            raise EstimateError("busy") from error
        except anthropic.APIStatusError as error:
            raise EstimateError("busy" if error.status_code >= 500 else "failed") from error
        except anthropic.APIConnectionError as error:
            raise EstimateError("offline") from error
        if response.stop_reason == "refusal":
            raise EstimateError("refusal")
        if response.stop_reason == "max_tokens":
            raise EstimateError("failed")
        text = next((block.text for block in response.content if block.type == "text"), "")
        try:
            answer = json.loads(text)
        except json.JSONDecodeError as error:
            raise EstimateError("failed") from error
        for key in ("kcal", "protein", "fat", "carbs"):
            answer[key] = round(max(float(answer[key]), 0), 1)
        return answer
