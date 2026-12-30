#!/usr/bin/env python3
"""Part 3, CLIP-based multimodal representation: every recipe photo and recipe text as a vector, with two models.

  clip    OpenAI CLIP ViT-B/16 (English only): photos, and each recipe's `clip_text_en`.
  cnclip  Chinese-CLIP ViT-B/16 (OFA-Sys, trained on Chinese image-text pairs): photos, and `clip_text_zh`.

Both have the same image encoder size (ViT-B/16, 512-d), so the comparison is about the training data and
language. Vectors are L2-normalised, so a dot product is the cosine similarity. Writes
dataset/embeddings/<model>.npz with: ids, image (447×512), text (447×512), dish_ids and dish_text (one vector per
dish from its name, for classifying photos).

Also prints a first comparison: for each photo, is its own recipe text the closest (image→text Recall@k), and
is the closest dish name the right dish (zero-shot classification).

Run with the project's venv: dataset/.venv/bin/python dataset/scripts/embed.py
"""
import json
import pathlib

import numpy as np
import torch
from PIL import Image
from transformers import AutoProcessor, ChineseCLIPModel, ChineseCLIPProcessor, CLIPModel

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "embeddings"

MODELS = {
    "clip": {
        "name": "openai/clip-vit-base-patch16",
        "revision": "57c216476eefef5ab752ec549e440a49ae4ae5f3",
        "text_field": "clip_text_en",
        "dish_prompt": lambda dish: f"a photo of {dish['en']}, a Taiwanese dish",
    },
    "cnclip": {
        "name": "OFA-Sys/chinese-clip-vit-base-patch16",
        "revision": "36e679e65c2a2fead755ae21162091293ad37834",
        "text_field": "clip_text_zh",
        "dish_prompt": lambda dish: f"一張{dish['zh']}的照片，台灣小吃",
    },
}


def device() -> str:
    return "mps" if torch.backends.mps.is_available() else "cpu"


def load(key: str):
    spec = MODELS[key]
    if key == "cnclip":
        model = ChineseCLIPModel.from_pretrained(spec["name"], revision=spec["revision"], use_safetensors=False)
        processor = ChineseCLIPProcessor.from_pretrained(spec["name"], revision=spec["revision"])
    else:
        model = CLIPModel.from_pretrained(spec["name"], revision=spec["revision"], use_safetensors=False)
        processor = AutoProcessor.from_pretrained(spec["name"], revision=spec["revision"])
    return model.eval().to(device()), processor


def normalise(vectors: torch.Tensor) -> np.ndarray:
    vectors = vectors / vectors.norm(dim=-1, keepdim=True)
    return vectors.detach().cpu().float().numpy()


def as_tensor(output) -> torch.Tensor:
    """get_*_features returns the projected vectors; some versions wrap them in an output object."""
    if isinstance(output, torch.Tensor):
        return output
    for name in ("image_embeds", "text_embeds", "pooler_output"):
        if getattr(output, name, None) is not None:
            return getattr(output, name)
    raise TypeError(type(output))


@torch.no_grad()
def encode_images(model, processor, paths: list[pathlib.Path], batch: int = 32) -> np.ndarray:
    vectors = []
    for start in range(0, len(paths), batch):
        images = [Image.open(path).convert("RGB") for path in paths[start:start + batch]]
        inputs = processor(images=images, return_tensors="pt").to(device())
        vectors.append(normalise(as_tensor(model.get_image_features(**inputs))))
    return np.concatenate(vectors)


@torch.no_grad()
def encode_texts(model, processor, texts: list[str], batch: int = 64) -> np.ndarray:
    vectors = []
    for start in range(0, len(texts), batch):
        inputs = processor(text=texts[start:start + batch], padding=True, truncation=True, max_length=52 if "Chinese" in type(model).__name__ else 77, return_tensors="pt").to(device())
        vectors.append(normalise(as_tensor(model.get_text_features(**inputs))))
    return np.concatenate(vectors)


def recall_at(similarity: np.ndarray, k: int) -> float:
    """Row i's right answer is column i."""
    ranks = (-similarity).argsort(axis=1)[:, :k]
    return float(np.mean([i in ranks[i] for i in range(len(similarity))]))


def main() -> None:
    recipes = json.loads((ROOT / "processed/recipes.json").read_text(encoding="utf-8"))
    dishes = json.loads((ROOT / "dishes.json").read_text(encoding="utf-8"))["dishes"]
    dish_index = {dish["id"]: i for i, dish in enumerate(dishes)}
    paths = [ROOT / recipe["image"]["path"] for recipe in recipes]
    OUT.mkdir(exist_ok=True)

    print(f"{len(recipes)} recipes, {len(dishes)} dishes, device {device()}")
    for key, spec in MODELS.items():
        model, processor = load(key)
        image = encode_images(model, processor, paths)
        text = encode_texts(model, processor, [recipe[spec["text_field"]] for recipe in recipes])
        dish_text = encode_texts(model, processor, [spec["dish_prompt"](dish) for dish in dishes])
        np.savez_compressed(
            OUT / f"{key}.npz", ids=np.array([r["id"] for r in recipes]), image=image, text=text,
            dish_ids=np.array([d["id"] for d in dishes]), dish_text=dish_text,
            model=spec["name"], revision=spec["revision"],
        )
        similarity = image @ text.T
        truth = np.array([dish_index[r["dish"]] for r in recipes])
        predicted = (image @ dish_text.T).argsort(axis=1)[:, ::-1]
        top1 = float(np.mean(predicted[:, 0] == truth))
        top5 = float(np.mean([truth[i] in predicted[i, :5] for i in range(len(truth))]))
        print(f"{key:<7} image→own recipe text R@1 {recall_at(similarity, 1):.3f} R@5 {recall_at(similarity, 5):.3f} R@10 {recall_at(similarity, 10):.3f}"
              f" | photo→dish ({len(dishes)} classes) top-1 {top1:.3f} top-5 {top5:.3f}")
        del model


if __name__ == "__main__":
    main()
