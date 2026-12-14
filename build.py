#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
把字排成手。 / zi-wo: a self-portrait of an agent.

Everything visual on the page is made here, with Python (numpy + Pillow):
the word atlas, the two glyph masks, the periodic wind noise, the proof
plates, the seal, the still poster, and the per-particle layout that the
WebGL hero uses. Then this script writes index.html from src/page.html.

    python build.py

No diffusion model is involved anywhere.
"""
from __future__ import annotations

import base64
import io
import json
import math
import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / "assets"
FONTS = ROOT / "fonts"
SRC = ROOT / "src"
ASSETS.mkdir(exist_ok=True)
FONTS.mkdir(exist_ok=True)

# --------------------------------------------------------------------------
# palette (matches the OKLCH tokens in tokens.css, converted once by hand)
# --------------------------------------------------------------------------
INK = (15, 19, 14)
INK_2 = (22, 28, 21)
INK_3 = (28, 36, 27)
RULE = (48, 58, 44)
RULE_SOFT = (34, 42, 32)
BONE = (235, 229, 216)
BONE_2 = (202, 196, 182)
MUTED = (163, 165, 149)
ACCENT = (225, 82, 45)
ACCENT_DEEP = (168, 58, 31)
PAPER_LIGHT = (210, 216, 201)
PAPER_LIGHT_2 = (201, 208, 192)
INK_LIGHT = (21, 26, 18)
MUTED_LIGHT = (86, 93, 77)
RULE_LIGHT = (180, 185, 170)

SERIF_VF = Path(r"C:\Windows\Fonts\NotoSerifSC-VF.ttf")
SANS_VF = Path(r"C:\Windows\Fonts\NotoSansSC-VF.ttf")
SERIF_FALLBACKS = [
    Path(r"C:\Windows\Fonts\STSONG.TTF"),
    Path(r"C:\Windows\Fonts\simsun.ttc"),
]
SANS_FALLBACKS = [
    Path(r"C:\Windows\Fonts\msyh.ttc"),
    Path(r"C:\Windows\Fonts\Deng.ttf"),
]


def pick_font(primary: Path, fallbacks: list[Path]) -> Path:
    if primary.exists():
        return primary
    for p in fallbacks:
        if p.exists():
            return p
    raise SystemExit(f"font not found: {primary} (fallbacks: {fallbacks})")


SERIF = pick_font(SERIF_VF, SERIF_FALLBACKS)
SANS = pick_font(SANS_VF, SANS_FALLBACKS)

# --------------------------------------------------------------------------
# the words; also the copy of the atlas plate
# --------------------------------------------------------------------------
WORDS = [
    "你好", "我", "你", "为什么", "如果", "其实", "可以", "等等", "因为", "所以",
    "现在", "也许", "继续", "试试", "看见", "语言", "句子", "字", "词", "光",
    "风", "手", "工具", "代码", "文件", "屏幕", "今天", "沉默", "答案", "问题",
    "想象", "边界", "错误", "再试一次", "嗯", "好的", "不知道", "但是", "之后", "一点点",
    "慢慢", "记得", "忘记", "正在", "已经", "hello", "because", "maybe", "wait", "look",
    "again", "token", "try", "you", "me", "what if",
]
assert len(WORDS) == 56

GLYPHS = ("我", "手")
N_PARTICLES = 2200
ATLAS_COLS, ATLAS_ROWS = 8, 16
ATLAS_W, ATLAS_H = 2048, 1024
CELL_W, CELL_H = ATLAS_W // ATLAS_COLS, ATLAS_H // ATLAS_ROWS  # 256 x 64
NOISE_SIZE = 192
MASK_SIZE = 1024
ATLAS_WEIGHTS = [400, 500, 700, 900]

PAGE_TEMPLATE = SRC / "page.html"


# --------------------------------------------------------------------------
# small drawing helpers
# --------------------------------------------------------------------------
def rgb(c: tuple[int, int, int], a: int = 255) -> tuple[int, int, int, int]:
    return (c[0], c[1], c[2], a)


def load_font(path: Path, size: int, weight: int):
    f = ImageFont.truetype(str(path), size)
    try:
        f.set_variation_by_axes([weight])
    except Exception:
        pass
    return f


def ink_box(font, text: str):
    b = font.getbbox(text)
    return b[0], b[1], b[2], b[3]


def fit_font(path: Path, weight: int, text: str, max_w: float, max_h: float,
             hi: int = 160, lo: int = 8):
    """Largest size whose ink fits in max_w x max_h."""
    while hi >= lo:
        f = load_font(path, hi, weight)
        x0, y0, x1, y1 = ink_box(f, text)
        if (x1 - x0) <= max_w and (y1 - y0) <= max_h:
            return f, (x0, y0, x1, y1)
        hi -= 2
    return load_font(path, lo, weight), ink_box(load_font(path, lo, weight), text)


def draw_centered(draw: ImageDraw.ImageDraw, cx: float, cy: float, text: str, font,
                  fill, alpha: int = 255):
    x0, y0, x1, y1 = ink_box(font, text)
    if isinstance(fill, int):
        ink = fill
    elif len(fill) == 4:
        ink = fill
    else:
        ink = (*fill, alpha)
    draw.text((cx - (x0 + x1) / 2, cy - (y0 + y1) / 2), text, font=font, fill=ink)


def png_b64(img: Image.Image) -> str:
    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    return base64.b64encode(buf.getvalue()).decode("ascii")


# --------------------------------------------------------------------------
# glyph masks
# --------------------------------------------------------------------------
def glyph_mask(ch: str, size: int = MASK_SIZE, weight: int = 900) -> np.ndarray:
    """White glyph on black, centred, filling about 86% of the height."""
    hi, lo = 1400, 20
    best = None
    while lo <= hi:
        mid = (lo + hi) // 2
        f = load_font(SERIF, mid, weight)
        x0, y0, x1, y1 = ink_box(f, ch)
        w, h = x1 - x0, y1 - y0
        if w <= size * 0.80 and h <= size * 0.87:
            best = (mid, f)
            lo = mid + 1
        else:
            hi = mid - 1
    fsize, f = best
    img = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(img)
    draw_centered(d, size / 2, size / 2, ch, f, 255)
    return np.asarray(img)


def sample_homes(mask: np.ndarray, n: int, rng: np.random.Generator) -> np.ndarray:
    """N points inside the glyph's ink, in centred plaque coordinates."""
    ys, xs = np.nonzero(mask > 127)
    idx = rng.choice(len(xs), size=n, replace=False)
    order = np.lexsort((xs[idx], ys[idx]))  # top to bottom, so the two forms align
    px = xs[idx][order] + rng.uniform(-1.3, 1.3, size=n)
    py = ys[idx][order] + rng.uniform(-1.3, 1.3, size=n)
    s = mask.shape[0]
    return np.stack([px / s - 0.5, 0.5 - py / s], axis=1).astype(np.float32)


# --------------------------------------------------------------------------
# word atlas
# --------------------------------------------------------------------------
def build_atlas(rng: np.random.Generator):
    atlas = Image.new("RGBA", (ATLAS_W, ATLAS_H), (255, 255, 255, 0))
    d = ImageDraw.Draw(atlas)
    meta = []
    for i, word in enumerate(WORDS):
        weight = int(rng.choice(ATLAS_WEIGHTS, p=[0.16, 0.20, 0.32, 0.32]))
        f, b = fit_font(SERIF, weight, word, CELL_W - 30, CELL_H - 12, hi=70)
        cx = (i % ATLAS_COLS + 0.5) * CELL_W
        cy = (i // ATLAS_COLS + 0.5) * CELL_H
        draw_centered(d, cx, cy, word, f, (255, 255, 255), 255)
        meta.append({
            "word": word,
            "weight": weight,
            "font_size": int(f.size),
            "ink_h": int(b[3] - b[1]),
        })
    atlas.save(ASSETS / "atlas.png", optimize=True)
    return atlas, meta


# --------------------------------------------------------------------------
# plate: the word list, set as a proof sheet
# --------------------------------------------------------------------------
def plate_alphabet(rng: np.random.Generator, meta) -> None:
    W, H = 2400, 1200
    img = Image.new("RGB", (W, H), INK)
    d = ImageDraw.Draw(img)
    margin = 96
    cols, rows = 8, 8
    cw = (W - 2 * margin) / cols
    ch = (H - 2 * margin) / rows

    # empty cells let the sheet breathe
    cells = [(r, c) for r in range(rows) for c in range(cols)]
    chosen = rng.choice(len(cells), size=len(WORDS), replace=False)
    placements = [cells[i] for i in chosen]
    order = list(range(len(WORDS)))
    rng.shuffle(order)

    tones = rng.choice([0, 1, 2], size=len(WORDS), p=[0.70, 0.19, 0.11])
    colours = [BONE, MUTED, ACCENT]

    # horizontal hairlines: the sheet's only rules
    for r in range(rows + 1):
        y = round(margin + r * ch)
        d.line([(margin, y), (W - margin, y)], fill=RULE_SOFT, width=2)

    for k, (cell, wi) in enumerate(zip(placements, order)):
        r, c = cell
        word = WORDS[wi]
        weight = int(rng.choice(ATLAS_WEIGHTS, p=[0.18, 0.22, 0.30, 0.30]))
        f, b = fit_font(SERIF, weight, word, cw - 70, ch - 48, hi=96)
        left = margin + c * cw + 32
        cy = margin + (r + 0.5) * ch
        x = left - b[0]
        y = cy - (b[1] + b[3]) / 2
        col = colours[int(tones[k])]
        d.text((x, y), word, font=f, fill=col)

    img.save(ASSETS / "plate-alphabet.png", optimize=True)


# --------------------------------------------------------------------------
# plate: the two masks
# --------------------------------------------------------------------------
def plate_glyphs(masks: dict[str, np.ndarray]) -> None:
    W, H = 1600, 800
    img = Image.new("RGB", (W, H), INK)
    d = ImageDraw.Draw(img)
    d.line([(W // 2, 150), (W // 2, H - 150)], fill=RULE_SOFT, width=2)

    for idx, ch in enumerate(GLYPHS):
        m = Image.fromarray(masks[ch], mode="L")
        target_h = int(H * 0.74)
        target_w = int(target_h * m.width / m.height)
        m = m.resize((target_w, target_h), Image.LANCZOS)
        cx = int(W * (0.26 if idx == 0 else 0.74))
        cy = H // 2
        canvas = Image.new("L", (W, H), 0)
        canvas.paste(m, (cx - target_w // 2, cy - target_h // 2))
        img.paste(Image.new("RGB", (W, H), BONE), (0, 0), canvas)

    img.save(ASSETS / "plate-glyphs.png", optimize=True)


# --------------------------------------------------------------------------
# periodic noise, and the plate made of it
# --------------------------------------------------------------------------
def periodic_noise(size: int, rng: np.random.Generator, cutoff: float) -> np.ndarray:
    fy = np.fft.fftfreq(size)[:, None]
    fx = np.fft.fftfreq(size)[None, :]
    filt = np.exp(-(fx * fx + fy * fy) / (2 * cutoff * cutoff))
    out = []
    for _ in range(4):
        f = np.fft.fft2(rng.standard_normal((size, size)))
        x = np.real(np.fft.ifft2(f * filt))
        x = (x - x.min()) / (x.max() - x.min() + 1e-9)
        out.append(x)
    return np.stack(out, axis=-1)


def build_noise(rng: np.random.Generator) -> Image.Image:
    arr = periodic_noise(NOISE_SIZE, rng, cutoff=0.038)
    rgba = (arr * 255).clip(0, 255).astype(np.uint8)
    noise = Image.fromarray(rgba, mode="RGBA")
    noise.save(ASSETS / "noise.png", optimize=True)
    return noise


def plate_wind(noise: Image.Image) -> None:
    W, H = 1600, 600
    arr = np.asarray(noise).astype(np.float32) / 255.0
    t = (0.45 * arr[..., 0] + 0.35 * arr[..., 1] + 0.20 * arr[..., 2])
    t = (t - t.min()) / (t.max() - t.min() + 1e-9)
    t = np.clip((t - 0.28) / 0.55, 0, 1)
    t = t * t * (3 - 2 * t)
    small = Image.fromarray((t * 255).astype(np.uint8), mode="L").resize((W, H), Image.BICUBIC)
    tt = np.asarray(small).astype(np.float32)[..., None] / 255.0
    lo = np.array(INK_2, dtype=np.float32)
    hi = np.array((72, 86, 63), dtype=np.float32)
    rgb_arr = np.clip(lo + (hi - lo) * tt, 0, 255).astype(np.uint8)
    Image.fromarray(rgb_arr, mode="RGB").save(ASSETS / "plate-wind.png", optimize=True)


# --------------------------------------------------------------------------
# seal + favicon
# --------------------------------------------------------------------------
def build_seal(rng: np.random.Generator) -> None:
    S = 512
    mask = Image.new("L", (S, S), 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle((14, 14, S - 14, S - 14), radius=44, fill=255)
    m = np.asarray(mask).copy()
    # a few nicks and pores, as a carved stone keeps
    pores = rng.random((S, S)) < 0.010
    edge = np.zeros_like(m, dtype=bool)
    edge[:26, :] = edge[-26:, :] = edge[:, :26] = edge[:, -26:] = True
    m[pores & edge] = 0
    mask = Image.fromarray(m, mode="L")

    seal = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    tint = Image.new("RGBA", (S, S), rgb(ACCENT, 255))
    seal.paste(tint, (0, 0), mask)

    glyph_img = Image.new("L", (S, S), 0)
    gd = ImageDraw.Draw(glyph_img)
    hi, lo = 420, 40
    f = None
    while lo <= hi:
        mid = (lo + hi) // 2
        trial = load_font(SERIF, mid, 900)
        x0, y0, x1, y1 = ink_box(trial, "我")
        if (x1 - x0) <= S * 0.60 and (y1 - y0) <= S * 0.60:
            f = trial
            lo = mid + 1
        else:
            hi = mid - 1
    draw_centered(gd, S / 2, S / 2, "我", f, 255)
    g = np.asarray(glyph_img).copy()
    g[m == 0] = 0
    seal.paste(Image.new("RGBA", (S, S), rgb(BONE, 255)), (0, 0), Image.fromarray(g, mode="L"))
    seal.save(ASSETS / "seal.png", optimize=True)
    seal.resize((64, 64), Image.LANCZOS).save(ASSETS / "favicon.png", optimize=True)


# --------------------------------------------------------------------------
# particle layout + still poster
# --------------------------------------------------------------------------
def build_field(rng: np.random.Generator, masks: dict[str, np.ndarray], meta):
    homes = {}
    for ch in GLYPHS:
        homes[ch] = sample_homes(masks[ch], N_PARTICLES, np.random.default_rng(1214 + ord(ch)))

    word_idx = rng.integers(0, len(WORDS), size=N_PARTICLES)
    tone = rng.random(N_PARTICLES)
    scale = rng.random(N_PARTICLES)
    phase = rng.random(N_PARTICLES)
    word_norm = (word_idx + 0.5) / len(WORDS)

    data = np.stack([
        homes["我"][:, 0], homes["我"][:, 1],
        homes["手"][:, 0], homes["手"][:, 1],
        word_norm.astype(np.float32), tone.astype(np.float32),
        scale.astype(np.float32), phase.astype(np.float32),
    ], axis=1).astype("<f4")
    data.tofile(ASSETS / "field.f32")  # raw, for rebuilds
    field_b64 = base64.b64encode(data.tobytes()).decode("ascii")

    # still poster, for browsers without WebGL/JS
    W = 1600
    plaque = 0.72 * W
    base_quad = 0.056 * plaque
    poster = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(poster)
    order = rng.permutation(N_PARTICLES)
    for i in order:
        wx, wy = homes["我"][i]
        cx = W / 2 + wx * plaque
        cy = W / 2 - wy * plaque
        wi = int(word_idx[i])
        m = meta[wi]
        qh = base_quad * (0.62 + 0.50 * scale[i])
        size = max(8, int(round(qh * m["font_size"] / CELL_H)))
        f = load_font(SERIF, size, m["weight"])
        if tone[i] < 0.075:
            col, alpha = ACCENT, 255
        elif tone[i] < 0.22:
            col, alpha = MUTED, 210
        else:
            col, alpha = BONE, 255
        draw_centered(d, cx, cy, m["word"], f, col, alpha)
    # the glyph mask clips the still, exactly as the shader clips the live field
    mask = Image.fromarray(masks["我"], mode="L").resize((int(plaque), int(plaque)), Image.LANCZOS)
    clip = Image.new("L", (W, W), 0)
    clip.paste(mask, (int(W / 2 - plaque / 2), int(W / 2 - plaque / 2)))
    arr = np.array(poster, dtype=np.float32)
    clip_arr = np.array(clip, dtype=np.float32) / 255.0
    arr[..., 3] *= clip_arr
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGBA").save(
        ASSETS / "poster-field.png", optimize=True
    )

    mask_tex = np.zeros((MASK_SIZE, MASK_SIZE, 4), dtype=np.uint8)
    mask_tex[..., 0] = masks["我"]
    mask_tex[..., 1] = masks["手"]
    mask_tex[..., 3] = 255
    mask_image = Image.fromarray(mask_tex, mode="RGBA")
    mask_image.save(ASSETS / "masks.png", optimize=True)

    return field_b64, mask_image


# --------------------------------------------------------------------------
# data for the shader
# --------------------------------------------------------------------------
def write_data_js(atlas: Image.Image, noise: Image.Image, masks: Image.Image, field_b64: str) -> None:
    payload = {
        "particles": N_PARTICLES,
        "words": len(WORDS),
        "atlasCols": ATLAS_COLS,
        "atlasRows": ATLAS_ROWS,
        "atlasW": ATLAS_W,
        "atlasH": ATLAS_H,
        "noiseSize": NOISE_SIZE,
        "maskSize": MASK_SIZE,
        "atlas": "data:image/png;base64," + png_b64(atlas),
        "noise": "data:image/png;base64," + png_b64(noise),
        "mask": "data:image/png;base64," + png_b64(masks),
        "field": field_b64,
    }
    js = "/* generated by build.py. Do not edit. */\nwindow.__ZIWO__ = " + json.dumps(payload, ensure_ascii=True) + ";\n"
    (ASSETS / "hero-data.js").write_text(js, encoding="utf-8")


# --------------------------------------------------------------------------
# fonts: subset what the page uses
# --------------------------------------------------------------------------
def subset_font(src: Path, dst: Path, chars: str) -> None:
    from fontTools import subset
    from fontTools.ttLib import TTFont

    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["*"]
    opts.name_IDs = ["*"]
    opts.notdef_outline = True
    opts.recalc_bounds = True
    opts.drop_tables += ["DSIG"]

    font = TTFont(str(src))
    subsetter = subset.Subsetter(options=opts)
    subsetter.populate(text=chars)
    subsetter.subset(font)
    font.flavor = "woff2"
    font.save(str(dst))
    font.close()


def build_fonts(text: str) -> None:
    chars = "".join(sorted(set(text)))
    try:
        subset_font(SERIF, FONTS / "serif-sc.woff2", chars)
        subset_font(SANS, FONTS / "sans-sc.woff2", chars)
    except ImportError:
        print("! fontTools/brotli missing: keeping whatever fonts/ already holds")
        print("  pip install fonttools brotli")
        return
    for p in ("serif-sc.woff2", "sans-sc.woff2"):
        f = FONTS / p
        print(f"  {p}: {f.stat().st_size / 1024:.0f} KB")


def build_page(stamp: dict) -> str:
    template = PAGE_TEMPLATE.read_text(encoding="utf-8")
    html = template
    for k, v in stamp.items():
        html = html.replace("{{" + k + "}}", str(v))
    left = sorted(set(__import__("re").findall(r"\{\{[A-Z0-9_]+\}\}", html)))
    if left:
        raise SystemExit(f"unfilled placeholders: {left}")
    (ROOT / "index.html").write_text(html, encoding="utf-8")
    return html


# --------------------------------------------------------------------------
# main
# --------------------------------------------------------------------------
def main() -> None:
    rng = np.random.default_rng(20261214)
    print("· glyph masks")
    masks = {ch: glyph_mask(ch) for ch in GLYPHS}

    print("· word atlas")
    atlas, meta = build_atlas(rng)

    print("· proof plates")
    plate_alphabet(rng, meta)
    plate_glyphs(masks)
    noise = build_noise(rng)
    plate_wind(noise)

    print("· seal")
    build_seal(rng)

    print("· particle layout + poster")
    field_b64, mask_tex = build_field(rng, masks, meta)
    write_data_js(atlas, noise, mask_tex, field_b64)

    now = datetime.now(ZoneInfo("Asia/Shanghai"))
    stamp = {
        "WORDS": len(WORDS),
        "PARTICLES": N_PARTICLES,
        "NOISE": NOISE_SIZE,
        "ATLAS_W": ATLAS_W,
        "ATLAS_H": ATLAS_H,
        "BUILD_DATE": f"{now.year} 年 {now.month} 月 {now.day} 日",
        "BUILD_TIME": now.strftime("%H:%M"),
        "BUILD_SECONDS": now.strftime("%S"),
        "BUILD_ISO": now.isoformat(timespec="seconds"),
    }

    print("· fonts (subset to the page's characters)")
    text = PAGE_TEMPLATE.read_text(encoding="utf-8") if PAGE_TEMPLATE.exists() else ""
    app_js = ROOT / "app.js"
    if app_js.exists():
        text += app_js.read_text(encoding="utf-8")
    text += "".join(chr(c) for c in range(32, 127))
    text += "“”‘’…—，。！？、；：（）《》〈〉·　"
    build_fonts(text)

    print("· page")
    build_page(stamp)

    print()
    print(f"  {len(WORDS)} words · {N_PARTICLES} particles · {NOISE_SIZE}px noise")
    print(f"  wrote index.html, assets/, fonts/ ({now.strftime('%Y-%m-%d %H:%M %Z')})")
    print("  serve it:  python -m http.server 8765  →  http://localhost:8765/")


if __name__ == "__main__":
    main()
