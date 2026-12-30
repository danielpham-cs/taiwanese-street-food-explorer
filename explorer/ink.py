"""A recipe photo drawn as an ink sketch with a watercolour wash (淡彩線稿), in the manner of the logo: pen lines where
the photo has edges, a light wash of the photo's own colours on the paper, and stippling in the shadows. The page's
版畫模式 asks for it with /photos/<id>.jpg?style=ink.

Each step, at twice the size asked for (then shrunk, so the lines and dots are smooth):
1. Smoothing: two 5x5 median filters and a light blur take out the photo's fine texture (grain, sauce speckles), so
   that lines come from shapes only.
2. Lines: Canny's edge detector (Canny, "A computational approach to edge detection", IEEE TPAMI 8(6), 1986), in
   numpy: the gradient of the smoothed image, thinned to one pixel across the edge (non-maximum suppression), the
   strongest 7% kept and grown along the next weaker ones (hysteresis). Bits shorter than about 7 pixels are dropped.
   Strong edges are drawn about 1.5 px wide and the rest 1 px, at every size.
3. Wash: the photo blurred, a little less saturated (75%) and lifted towards the paper (60% of the colour), as
   watercolour on cream paper.
4. Stippling: round dots on a jittered grid in the darker half of the picture, each kept and sized by the darkness
   there, from a seeded generator, so a photo is always drawn the same.

About 0.2 s a photo; every size is drawn once and kept on disk (explorer/var/ink/, not committed).
"""
from __future__ import annotations

import io
import pathlib

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps

PAPER = np.array([245, 238, 223], float)  # --color-canvas
INK = np.array([58, 42, 32], float)       # --color-ink
SATURATION = 0.75  # of the photo's colours, in the wash
WASH = 0.6         # how much of the colour reaches the paper (1 is the photo's own)
LINES = 7          # per cent of edge pixels kept as strong lines
VERSION = 4        # part of the cached file's name: a new drawing method gets new files


def as_image(values: np.ndarray) -> Image.Image:
    return Image.fromarray(np.clip(values * 255, 0, 255).astype(np.uint8))


def blur(values: np.ndarray, radius: float) -> np.ndarray:
    return np.asarray(as_image(values).filter(ImageFilter.GaussianBlur(radius)), float) / 255


def shifted(values: np.ndarray, dy: int, dx: int) -> np.ndarray:
    return np.roll(values, (dy, dx), (0, 1))


def smooth(gray: np.ndarray, scale: float) -> np.ndarray:
    image = as_image(gray)
    for _ in range(2):
        image = image.filter(ImageFilter.MedianFilter(5))
    return np.asarray(image.filter(ImageFilter.GaussianBlur(0.8 * scale)), float) / 255


def darkness(gray: np.ndarray) -> np.ndarray:
    """0 for paper to 1 for ink: the photo's own range stretched a little, on a curve that keeps light areas clear."""
    low, high = np.percentile(gray, 1), np.percentile(gray, 99)
    light = np.clip((gray - low) / max(high - low, 1e-3), 0, 1)
    return np.clip((1 - light) * 1.08 - 0.06, 0, 1) ** 1.35


def lines(smoothed: np.ndarray, scale: float) -> np.ndarray:
    """Pen lines (1 is paper, 0 ink) by Canny's method; see the module's notes."""
    gy, gx = np.gradient(blur(smoothed, 1.4 * scale))
    magnitude = np.hypot(gx, gy)
    angle = (np.rad2deg(np.arctan2(gy, gx)) + 180) % 180
    ridge = np.zeros_like(magnitude, bool)
    for low, high, dy, dx in ((0, 22.5, 0, 1), (157.5, 180, 0, 1), (22.5, 67.5, 1, 1), (67.5, 112.5, 1, 0), (112.5, 157.5, 1, -1)):
        across = (angle >= low) & (angle < high)
        ridge |= across & (magnitude >= shifted(magnitude, dy, dx)) & (magnitude >= shifted(magnitude, -dy, -dx))
    thin = np.where(ridge, magnitude, 0)
    if not (thin > 0).any():
        return np.ones_like(smoothed)
    strong_at = np.percentile(thin[thin > 0], 100 - LINES)
    weak = thin >= strong_at * 0.4
    edges = thin >= strong_at
    for _ in range(int(24 * scale)):  # grow the strong edges along the weak ones
        grown = edges.copy()
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                grown |= shifted(edges, dy, dx)
        grown &= weak
        if (grown == edges).all():
            break
        edges = grown
    near = sum(shifted(edges, dy, dx) for dy in range(-3, 4) for dx in range(-3, 4))
    edges &= near >= 7  # drop short bits
    # strong edges 3 px wide and the rest 2 px at the 2x size: 1.5 and 1 px in the picture, at every size
    bold = edges & (thin >= strong_at * 1.5)
    thick = np.asarray(as_image(1 - bold.astype(float)).filter(ImageFilter.MinFilter(3)), float) / 255
    fine = edges | shifted(edges, 0, 1) | shifted(edges, 1, 0)
    return blur(np.minimum(thick, 1 - fine.astype(float) * 0.85), 0.45)


def stipple(dark: np.ndarray, scale: float, step: float = 3.6, floor: float = 0.15) -> np.ndarray:
    """Round dots (1 is paper, 0 ink), drawn at 4x and shrunk."""
    height, width = dark.shape
    big = 4
    canvas = Image.new("L", (width * big, height * big), 255)
    draw = ImageDraw.Draw(canvas)
    rng = np.random.default_rng(0)
    spacing = step * scale
    ys, xs = np.mgrid[0:height:spacing, 0:width:spacing]
    ys = ys + rng.random(ys.shape) * spacing
    xs = xs + rng.random(xs.shape) * spacing
    values = dark[np.minimum(ys.astype(int), height - 1), np.minimum(xs.astype(int), width - 1)]
    kept = (values >= floor) & (rng.random(values.shape) <= values * 1.15)
    for y, x, v in zip(ys[kept], xs[kept], values[kept]):
        r = (0.5 + 0.6 * v) * scale * big
        draw.ellipse([x * big - r, y * big - r, x * big + r, y * big + r], fill=0)
    return np.asarray(canvas.resize((width, height), Image.LANCZOS), float) / 255


def engrave(image: Image.Image, width: int = 512) -> bytes:
    """The photo, `width` px wide, as a JPEG ink sketch with a wash."""
    work = ImageOps.exif_transpose(image).convert("RGB")
    work.thumbnail((width * 2, width * 4))
    scale = work.width / 512
    gray = np.asarray(work.convert("L"), float) / 255
    smoothed = smooth(gray, scale)
    dark = darkness(smoothed)
    ink = np.minimum(lines(smoothed, scale), stipple(np.clip((dark - 0.45) * 1.8, 0, 1), scale))

    colour = np.asarray(work.filter(ImageFilter.GaussianBlur(2 * scale)), float) / 255
    grey = colour.mean(axis=2, keepdims=True)
    colour = grey + SATURATION * (colour - grey)
    colour = (1 - WASH) + WASH * colour
    colour = np.clip(colour * np.array([1.0, 0.97, 0.9]), 0, 1)  # a little towards sepia

    rgb = (PAPER * ink[..., None] + INK * (1 - ink[..., None])) * colour
    out = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8))
    out = out.resize((width, round(out.height * width / out.width)), Image.LANCZOS)
    buffer = io.BytesIO()
    out.save(buffer, "JPEG", quality=84, optimize=True, progressive=True)
    return buffer.getvalue()


def cached(cache: pathlib.Path, recipe_id: str, width: int, photo: pathlib.Path) -> bytes:
    """The sketch of a recipe photo at a width, drawn once and kept on disk."""
    path = cache / f"{recipe_id}-{width}-v{VERSION}.jpg"
    if path.exists() and path.stat().st_mtime >= photo.stat().st_mtime:
        return path.read_bytes()
    with Image.open(photo) as image:
        data = engrave(image, width)
    cache.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".part")
    temporary.write_bytes(data)
    temporary.replace(path)
    return data
