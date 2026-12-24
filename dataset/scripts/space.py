#!/usr/bin/env python3
"""A map of the CLIP embedding space, for the page's "Embedding space" view.

Every recipe has a photo vector and a text vector per model (dataset/embeddings/<model>.npz). This puts all 606
of them, photos and texts together, on one 2-D map with t-SNE, so that points that are close in the 512-d space
are close on the map, and once more in 3-D for the page's turnable view. Two things show on both:

  - recipes of the same dish gather together, for photos and for texts;
  - photos and texts sit in two separate regions even though CLIP was trained to put them in one space: the
    "modality gap" (Liang et al. 2022, Mind the Gap). It is why the search turns each list of cosines into
    z-scores before mixing text and photo similarities.

t-SNE is written out here with numpy (exact, 606 points), so no other package is needed. It also prints the
average cosine of a photo with its own text, with another recipe's text, and of two photos, as a check.

Writes dataset/processed/space.json. Run: dataset/.venv/bin/python dataset/scripts/space.py
"""
import json
import pathlib

import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
MODELS = {"cnclip": "Chinese-CLIP ViT-B/16", "clip": "OpenAI CLIP ViT-B/16"}


def affinities(distances: np.ndarray, perplexity: float) -> np.ndarray:
    """P(j|i) for every i, each row's Gaussian width found by binary search to match the perplexity."""
    n = len(distances)
    target = np.log(perplexity)
    P = np.zeros((n, n))
    for i in range(n):
        d = np.delete(distances[i], i)
        lo, hi, beta = 0.0, np.inf, 1.0
        for _ in range(64):
            p = np.exp(-(d - d.min()) * beta)
            p /= p.sum()
            entropy = -(p * np.log(np.maximum(p, 1e-12))).sum()
            if abs(entropy - target) < 1e-5:
                break
            if entropy > target:
                lo = beta
                beta = beta * 2 if hi == np.inf else (beta + hi) / 2
            else:
                hi = beta
                beta = (beta + lo) / 2
        P[i, np.arange(n) != i] = p
    return P


def tsne(X: np.ndarray, dims: int = 2, perplexity: float = 30, iterations: int = 1000, seed: int = 0) -> np.ndarray:
    """Plain exact t-SNE (van der Maaten & Hinton 2008): early exaggeration, momentum and gains."""
    n = len(X)
    squared = (X ** 2).sum(1)
    distances = np.maximum(squared[:, None] + squared[None, :] - 2 * X @ X.T, 0)
    P = affinities(distances, perplexity)
    P = (P + P.T) / (2 * n)
    P = np.maximum(P, 1e-12)
    rng = np.random.default_rng(seed)
    Y = rng.normal(0, 1e-4, (n, dims))
    velocity = np.zeros_like(Y)
    gains = np.ones_like(Y)
    for it in range(iterations):
        exaggeration = 12 if it < 250 else 1
        momentum = 0.5 if it < 250 else 0.8
        sq = (Y ** 2).sum(1)
        num = 1 / (1 + np.maximum(sq[:, None] + sq[None, :] - 2 * Y @ Y.T, 0))
        np.fill_diagonal(num, 0)
        Q = np.maximum(num / num.sum(), 1e-12)
        W = (exaggeration * P - Q) * num
        grad = 4 * ((np.diag(W.sum(1)) - W) @ Y)
        gains = np.where(np.sign(grad) != np.sign(velocity), gains + 0.2, gains * 0.8).clip(0.01)
        velocity = momentum * velocity - 200 * gains * grad
        Y = Y + velocity
        Y -= Y.mean(0)
    return Y


def upright(Z: np.ndarray, n: int) -> np.ndarray:
    """Turns the 3-D layout so the page opens on a good view: centred, its widest spread left to right, the next
    front to back and the thinnest up and down, photos (the first n rows) on the left, every point within 1 of the
    centre. Turning and mirroring change no distance, so the map means the same."""
    Z = Z - Z.mean(0)
    _, axes = np.linalg.eigh(np.cov(Z.T))  # smallest spread first
    Z = Z @ np.column_stack([axes[:, 2], axes[:, 0], axes[:, 1]])
    if Z[:n, 0].mean() > 0:
        Z[:, 0] *= -1
    return Z / np.sqrt((Z ** 2).sum(1)).max()


def nearest(Y: np.ndarray, k: int = 10) -> np.ndarray:
    """For every point, the indices of its k nearest other points on the map."""
    d = ((Y[:, None, :] - Y[None, :, :]) ** 2).sum(-1)
    np.fill_diagonal(d, np.inf)
    return np.argsort(d, 1)[:, :k]


def same_kind(Y: np.ndarray, n: int) -> float:
    """How many of each point's 10 nearest are the same kind (photo or text), on average."""
    kind = np.arange(len(Y)) >= n
    return float((kind[nearest(Y)] == kind[:, None]).mean())


def same_dish(Y: np.ndarray, recipes: list) -> float:
    """How many of each point's 10 nearest are the same dish, on average."""
    dish = np.array([r["dish"] for r in recipes] * 2)
    return float((dish[nearest(Y)] == dish[:, None]).mean())


def main() -> None:
    recipes = json.loads((ROOT / "processed/recipes.json").read_text())
    out = {"recipes": [{"id": r["id"], "dish": r["dish"], "zh": r["dish_zh"], "en": r["dish_en"],
                        "category": r["dish_category"], "title": r["title"]} for r in recipes],
           "models": {}}
    for key, label in MODELS.items():
        data = np.load(ROOT / f"embeddings/{key}.npz")
        assert list(data["ids"]) == [r["id"] for r in recipes], f"{key}.npz is out of date"
        image, text = data["image"].astype(np.float64), data["text"].astype(np.float64)
        n = len(image)
        own = float(np.mean(np.sum(image * text, 1)))
        cross = image @ text.T
        other = float((cross.sum() - np.trace(cross)) / (n * n - n))
        photos = image @ image.T
        photo_photo = float((photos.sum() - np.trace(photos)) / (n * n - n))
        print(f"{label}: photo·own text {own:.3f}, photo·other text {other:.3f}, photo·photo {photo_photo:.3f}")

        both = np.vstack([image, text])
        Y = tsne(both)
        Y = (Y - Y.min(0)) / (Y.max(0) - Y.min(0))  # 0..1 on both axes
        Z = upright(tsne(both, dims=3), n)
        print(f"  10 nearest on the map (2-D, 3-D): same kind {same_kind(Y, n):.2f}, {same_kind(Z, n):.2f};"
              f" same dish {same_dish(Y, recipes):.2f}, {same_dish(Z, recipes):.2f}")
        rounded = lambda rows: [[round(float(v), 4) for v in row] for row in rows]
        out["models"][key] = {
            "label": label,
            "photo": rounded(Y[:n]),
            "text": rounded(Y[n:]),
            "photo3": rounded(Z[:n]),
            "text3": rounded(Z[n:]),
            "cosine": {"photo_own_text": round(own, 3), "photo_other_text": round(other, 3), "photo_photo": round(photo_photo, 3)},
        }
    path = ROOT / "processed/space.json"
    path.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    print("wrote", path.relative_to(ROOT.parent))


if __name__ == "__main__":
    main()
