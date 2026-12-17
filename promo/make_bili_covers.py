"""Two separately art-directed Bilibili covers. Run after `python promo/cover_table.py 0 4`.

uv run --no-project --with pillow --with opencv-python-headless python promo/make_bili_covers.py
All compositing is local. Plates: output/imagegen; real playfield: promo/work/cover-shots.
"""

import math
from pathlib import Path

import cv2 as cv
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / "output/imagegen"
OUT = ROOT / "promo/release"
WORK = ROOT / "promo/work/cover-shots"
FONT = Path("C:/Windows/Fonts")
cv.setNumThreads(6)


def rgb(h):
    return np.array(list(bytes.fromhex(h.strip("#"))), np.float32)


def sat(v):
    return np.clip(v, 0, 1)


def u8(v):
    return np.clip(v, 0, 255).astype(np.uint8)


def f(v):
    return np.asarray(v, dtype=np.float32)


def color(c):
    return rgb(c) if isinstance(c, str) else c


def ramp(a, stops):
    xx = np.array([x for x, _ in stops])
    cc = np.array([rgb(c) for _, c in stops])
    return np.stack(
        [np.interp(a, xx, cc[:, i]).astype(np.float32) for i in range(3)], axis=-1
    )


def layer(bg, fg, mask):
    a = mask[:, :, None]
    bg[:] = u8(bg * (1 - a) + color(fg) * a)


def screen(bg, fg, opacity=1.0):
    bg[:] = u8(255 - (255 - f(bg)) * (1 - sat(f(fg) * (opacity / 255))))


def blur(m, s):
    if s <= 7:
        return cv.GaussianBlur(m, (0, 0), s)
    k = max(2, int(s / 4))
    h, w = m.shape[:2]
    return cv.resize(
        cv.GaussianBlur(
            cv.resize(m, (w // k, h // k), interpolation=cv.INTER_AREA), (0, 0), s / k
        ),
        (w, h),
        interpolation=cv.INTER_LINEAR,
    )


def shifted(a, x, y):
    return cv.warpAffine(a, f([[1, 0, x], [0, 1, y]]), (a.shape[1], a.shape[0]))


def placed(a, M, wh):
    return cv.warpAffine(a, M, wh, flags=cv.INTER_CUBIC)


def glow(im, xy, radius, col, power=1.0, mode="screen"):
    w, h = im.shape[1], im.shape[0]
    x, y = xy
    rx, ry = radius if isinstance(radius, tuple) else (radius, radius)
    x0, x1 = max(0, int(x - 2.9 * rx)), min(w, int(x + 2.9 * rx) + 1)
    y0, y1 = max(0, int(y - 2.9 * ry)), min(h, int(y + 2.9 * ry) + 1)
    if x0 >= x1 or y0 >= y1:
        return
    yy, xx = np.ogrid[y0:y1, x0:x1]
    u = (f(xx) - x) / rx
    v = (f(yy) - y) / ry
    g = np.exp(-u * u - v * v) * power
    cut = im[y0:y1, x0:x1]
    if mode == "screen":
        screen(cut, g[:, :, None] * color(col))
    elif mode == "plus":
        cut[:] = u8(cut + g[:, :, None] * color(col))
    else:
        layer(cut, col, sat(g))


def flare(im, x, y, r, hue="57d4ff", star=False):
    glow(im, (x, y), r * 0.67, hue, 0.49)
    glow(im, (x, y), r * 0.21, hue, 0.86, "plus")
    glow(im, (x, y), (r * 1.5, r * 0.019), "e0faff", 0.9, "plus")
    glow(im, (x, y), (r * 0.51, r * 0.05), "ffffff", 1.1, "plus")
    if star:
        glow(im, (x, y), (r * 0.021, r * 0.78), "ecfbff", 0.93, "plus")
        glow(im, (x, y), r * 0.1, "ffffff", 1.5, "plus")


def polylayer(size):
    return np.zeros((size[1], size[0]), np.uint8)


def fontmask(s, name, height=450, weight=900, stroke=0, spacing=0):
    font = ImageFont.truetype(str(FONT / name), height)
    if "-VF" in name:
        font.set_variation_by_axes([weight])
    mask = Image.new("L", (int(height * (len(s) + 2)), height * 2))
    ctx = ImageDraw.Draw(mask)
    x = height // 3
    for ch in s:
        ctx.text(
            (x, height // 5),
            ch,
            font=font,
            fill=255,
            stroke_width=stroke,
            stroke_fill=255,
        )
        x += font.getlength(ch) + spacing
    return np.array(mask.crop(mask.getbbox()))


def stamp(a, ink, box):
    x, y, w, h = box
    sub = a[y : y + h, x : x + w]
    np.maximum(sub, cv.resize(ink, (w, h), interpolation=cv.INTER_AREA), out=sub)


def cjk(m, ch, box, pen=0):
    stamp(m, fontmask(ch, "NotoSansSC-VF.ttf", height=550, stroke=pen), box)


def poly(m, pts, fill=255):
    cv.fillPoly(m, [np.array(pts, np.int32)], fill, lineType=cv.LINE_AA)


def extrude(ink, depth):
    z = ink.copy()
    for t in range(1, depth + 1):
        np.maximum(z, shifted(ink, -round(t * 0.14), t), out=z)
    return z


def titlepiece(im, ink, gold):
    # Oversized bevel, split metal shading and perspective extrusion, before the type is slanted.
    y, x = np.ogrid[: ink.shape[0], : ink.shape[1]]
    m = ink / np.float32(255)
    silhouette = extrude(ink, 25 if not gold else 30)
    dist = cv.distanceTransform(255 - silhouette, cv.DIST_L2, 5)
    border = sat(17.5 - dist)
    shadow = shifted(border, 6, 21)
    layer(im, "01031d", blur(shadow, 18) * 0.86)
    layer(im, "040820", blur(shadow, 5) * 0.92)
    layer(im, "4576c9" if not gold else "ab5825", border * 0.9)
    layer(im, "061234", sat(15.2 - dist))
    side = (f(y) - 575) / 360 if gold else (f(y) - 305) / 265
    base = (
        ramp(side, [(0, "ffbd0a"), (0.35, "fe6b00"), (0.73, "b62204"), (1, "a42a07")])
        if gold
        else ramp(
            side, [(0, "5399ff"), (0.39, "3078db"), (0.64, "0f4597"), (1, "102369")]
        )
    )
    vertical = f(x) + 0.12 * f(y)
    reflections = (
        0.86 + 0.29 * np.sin(vertical * 0.031) + 0.07 * np.cos(vertical * 0.117)
    )
    shine = 1 - 0.6 * sat((f(y) - 890) / 64) if gold else 1
    sides = u8(
        base * (reflections * shine)[:, :, None]
        + (np.sin(vertical * 0.018) ** 48)[:, :, None]
        * rgb("6b430e" if gold else "3272c0")
    )
    layer(im, sides, silhouette / np.float32(255))
    # A sharp transition across the letter faces echoes a polished cabinet edge.
    if gold:
        q = ((f(y) - 608) + 8 * np.sin(f(x) * 0.0047)) / 332
        front = ramp(
            q,
            [
                (0, "ffffaa"),
                (0.15, "fff968"),
                (0.53, "ffdb0b"),
                (0.59, "ffce08"),
                (0.6, "ffc205"),
                (0.86, "ffa305"),
                (1, "ff8101"),
            ],
        )
    else:
        q = ((f(y) - 301) + 14 * np.sin(f(x) * 0.005)) / 267
        front = ramp(
            q,
            [
                (0, "ffffff"),
                (0.46, "ffffff"),
                (0.61, "f5fcff"),
                (0.63, "deeeff"),
                (0.85, "ffffff"),
                (1, "c0e1ff"),
            ],
        )
    d = cv.distanceTransform((ink >= 128).astype(np.uint8), cv.DIST_L2, 5)
    b = blur(np.minimum(d, 7), 1.1)
    nx = cv.Sobel(b, cv.CV_32F, 1, 0) / 8
    ny = cv.Sobel(b, cv.CV_32F, 0, 1) / 8
    spec = sat(ny + 0.34 * nx)
    low = sat(-ny - 0.42 * nx)
    front = front * (1 - 0.32 * low[:, :, None]) + low[:, :, None] * rgb(
        "3c0600" if gold else "003f63"
    )
    front += (255 - front) * spec[:, :, None] * 0.84
    front += (255 - front) * (sat(2.0 - d) * 0.7)[:, :, None]
    layer(im, front, m)


def bubble_gradient(logo, mask, c1, c2):
    a = mask / np.float32(255)
    slope = np.linspace(0, 1, mask.shape[0], dtype=np.float32)[:, None]
    layer(logo, ramp(slope, [(0, c1), (1, c2)]), a)


def wordmark(im, M):
    # A compact, period-style flag and handwritten size/spacing for the two wordmark weights.
    H, W = 320, 1100
    shape = (W, H)
    flag = np.zeros((H, W, 3), np.uint8)
    yy, xx = np.ogrid[:H, :W]
    yy = f(yy)
    xx = f(xx)
    u = (xx - 42 + 0.13 * (yy - 135)) / 179
    wave = -15 * np.sin(u * 2 * math.pi + 0.04)
    v = (yy - 72 - wave) / 152
    allink = np.zeros((H, W), np.float32)
    for i, (a, b, c) in enumerate(
        [
            ("e53904", "ff6924", "fb2b00"),
            ("76b300", "acdf00", "60a600"),
            ("0070e4", "24cfff", "006be8"),
            ("ffc700", "ffeb41", "ffae00"),
        ]
    ):
        row, col = divmod(i, 2)
        p = u - col * 0.52
        t = v - row * 0.526
        alpha = sat(
            np.minimum(np.minimum(p, 0.482 - p) * 185, np.minimum(t, 0.476 - t) * 154)
            + 0.4
        )
        tint = ramp(p / 0.482, [(0, a), (0.36, b), (0.99, c)])
        lum = (
            0.98
            - 0.18 * t
            + 0.14 * np.exp(-(((u - 0.23) / 0.13) ** 2))
            - 0.14 * np.exp(-(((u - 0.74) / 0.12) ** 2))
        )
        tone = tint * lum[:, :, None]
        tone += (255 - tone) * np.exp(-(((t - 0.056) / 0.112) ** 2))[:, :, None] * 0.13
        layer(flag, tone, alpha)
        np.maximum(allink, alpha, out=allink)
    win = polylayer(shape)
    xp = polylayer(shape)
    stamp(
        win,
        fontmask("Windows", "framd.ttf", height=270, stroke=1, spacing=-11),
        (260, 102, 562, 115),
    )
    stamp(
        xp, fontmask("xp", "tahomabd.ttf", height=245, spacing=-10), (837, 67, 123, 84)
    )
    bubble_gradient(flag, win, "ffffff", "f0f7ff")
    bubble_gradient(flag, xp, "ffad38", "ff5204")
    allink = np.maximum(allink, np.maximum(win, xp) / np.float32(255))
    size = (im.shape[1], im.shape[0])
    a = sat(placed(allink, M, size))
    pixels = placed(flag, M, size)
    shadow = shifted(a, -1, 8)
    layer(im, "000522", blur(shadow, 10) * 0.91)
    layer(im, "000820", blur(shadow, 2) * 0.86)
    im[:] = u8(im * (1 - a[:, :, None]) + pixels)


def title(im, wide):
    h, w = im.shape[:2]
    wh = (w, h)
    # Compose the two lines independently to preserve display weight on a phone.
    W, H = 1430, 1170
    one = polylayer((W, H))
    two = one.copy()
    cjk(one, "三", (141, 329, 249, 221), 9)
    cjk(one, "维", (403, 306, 258, 263), 3)
    cjk(one, "弹", (673, 305, 259, 264), 3)
    cjk(one, "球", (945, 305, 260, 263), 3)
    cjk(two, "真", (137, 667, 235, 251), 6)
    # Bespoke block numerals, chamfered like the shapes on the table.
    poly(
        two,
        [
            (397, 610),
            (590, 610),
            (644, 655),
            (644, 735),
            (610, 765),
            (647, 795),
            (647, 882),
            (594, 928),
            (388, 928),
            (388, 855),
            (548, 855),
            (560, 842),
            (560, 812),
            (546, 801),
            (441, 801),
            (441, 739),
            (547, 739),
            (560, 727),
            (560, 692),
            (547, 682),
            (397, 682),
        ],
    )
    poly(two, [(665, 610), (852, 610), (915, 669), (915, 867), (851, 928), (665, 928)])
    poly(
        two, [(750, 685), (808, 685), (830, 707), (830, 830), (808, 853), (750, 853)], 0
    )
    cjk(two, "了", (934, 676, 185, 233), 13)
    poly(two, [(1137, 660), (1233, 660), (1193, 828), (1132, 828)])
    poly(two, [(1127, 847), (1195, 847), (1186, 913), (1117, 913)])
    if wide:
        X, Y, Sx, Sy, shear, tilt = 63, 101, 0.885, 0.840, 0.214, 0.102
    else:
        X, Y, Sx, Sy, shear, tilt = 63, 157, 0.949, 1.035, 0.211, 0.112
    M = f([[Sx, -shear, X + shear * 540], [-tilt, Sy, Y + tilt * 152]])

    def point(x, y):
        return tuple(np.rint(M @ f([x, y, 1])).astype(int))

    # Fast tapered strokes beneath the type block, narrowing towards the chrome sphere.
    base = polylayer(wh)
    t = np.linspace(0, 1, 180)
    xc = 133 + 1125 * t
    yc = 1014 - 28 * t + 14 * np.sin(4.0 * t)
    thickness = 32 * np.sin(math.pi * t) ** 0.74 * (1.4 - 0.75 * t)
    poly(
        base,
        [point(x, y) for x, y in zip(xc, yc)]
        + [point(x, y + b) for x, y, b in zip(xc[::-1], yc[::-1], thickness[::-1])],
    )
    line = base / np.float32(255)
    layer(im, "031234", blur(shifted(line, 0, 9), 7))
    screen(im, blur(line, 13)[:, :, None] * rgb("e75a00"), 0.72)
    layer(
        im,
        ramp(
            np.arange(w)[None, :],
            [(0, "f53e00"), (420, "ff9100"), (838, "ffe549"), (1230, "fffbd4")],
        ),
        line,
    )
    # Render the metal style before the affine tilt so the gloss follows the letters.
    plate = cv.warpAffine(im, cv.invertAffineTransform(M), (W, H), flags=cv.INTER_CUBIC)
    titlepiece(plate, one, False)
    titlepiece(plate, two, True)
    region = sat(
        blur(
            cv.dilate(np.maximum(one, two), np.ones((127, 129), np.uint8)).astype(
                np.float32
            )
            / 255,
            17,
        )
    )
    layer(im, placed(plate, M, wh), sat(placed(region, M, wh)))
    brandM = M @ f([[0.954, 0.116, 45], [0, 1, 26], [0, 0, 1]])
    wordmark(im, brandM)
    flare(im, *point(582, 609), 52, "ffaf29", True)
    flare(im, *point(221, 329), 60, "49bbff", True)
    flare(im, *point(866, 1011), 42, "ffc14d")


def sky(wh, wide):
    w, h = wh
    earth = np.array(Image.open(ART / "earth-stock.png").convert("RGB"))[:, ::-1]
    scale = max(1.09, h / 1152)
    sunx, suny = (720, h * 0.881) if wide else (717, h * 0.864)
    tx = sunx - 780 * scale
    ty = suny - 901 * scale
    im = cv.warpAffine(
        earth,
        f([[scale, 0, tx], [0, scale, ty]]),
        wh,
        flags=cv.INTER_CUBIC,
        borderMode=cv.BORDER_REFLECT_101,
    )
    glow(im, (400, 0), (900, 620), "021052", 0.72)
    glow(im, (1350, 484), (650, 680), "064bdf", 0.52)
    glow(im, (0, h * 0.57), (820, 670), "0b36b4", 0.45)
    glow(im, (1770, h * 0.25), 438, "2091ff", 0.49)
    # Perspective star trails converge near the launch point, behind the cabinet.
    fx, fy = w * 0.808, h * 0.44
    rng = np.random.default_rng(497)
    specks = np.zeros_like(im)
    for i in range(715):
        x, y = rng.uniform(-120, w + 80), rng.uniform(-50, h + 50)
        t = rng.uniform(0.01, 0.15) ** 1.4
        dx = (x - fx) * t
        dy = (y - fy) * t
        v = rng.uniform(0.05, 0.52)
        tone = rgb("c4ebff" if i % 8 == 0 else "48adff") * v
        for j in range(4):
            mix = 0.15 + 0.21 * j
            cv.line(
                specks,
                (round(x + j * 0.25 * dx), round(y + j * 0.25 * dy)),
                (round(x + (j + 1) * 0.25 * dx), round(y + (j + 1) * 0.25 * dy)),
                tuple(map(int, tone * mix)),
                2 if i % 7 == 0 else 1,
                cv.LINE_AA,
            )
    screen(im, blur(specks, 4), 1.7)
    screen(im, specks)
    return im


def stage(wh, wide):
    w, h = wh
    cam = 4 if wide else 0
    board = np.array(Image.open(WORK / f"table-{cam}.png").convert("RGBA"))
    height = 1236 if wide else 1598
    left, top = (827, 71) if wide else (783, 91)
    width = round(board.shape[1] * height / board.shape[0])
    d = cv.resize(board, (width, height), interpolation=cv.INTER_AREA)
    mask = np.zeros((h, w), np.uint8)
    raw = np.zeros((h, w, 3), np.uint8)
    rh, rw = min(h - top, height), min(w - left, width)
    mask[top : top + rh, left : left + rw] = d[:rh, :rw, 3]
    raw[top : top + rh, left : left + rw] = d[:rh, :rw, :3]
    # Deeper ink on the dark paint and cleaner highlights on the chrome hardware.
    z = f(raw) / 255.0
    gray = z.mean(2, keepdims=True)
    z = gray + (z - gray) * 1.42
    z = sat(z)
    z = np.power(z, 1.48) * 1.11
    raw = u8(z * 251)
    # Local glow and backlit inserts from the actual table, not a reconstructed graphic.
    hw = (964, 850) if wide else (816, 850)

    def p(x, y):
        return (left + width * x / hw[0], top + height * y / hw[1])

    bumpers = (
        [(570, 42), (628, 118), (691, 116), (636, 150)]
        if wide
        else [(415, 41), (510, 138), (590, 129), (535, 174)]
    )
    for i, (x, y) in enumerate(bumpers):
        pt = p(x, y)
        glow(raw, pt, (77, 45), "ff4512", 0.54)
        glow(raw, pt, (27, 14), "ffbb2c", 0.47, "plus")
        if i == 1:
            flare(raw, *pt, 47, "ff7c2a", True)
    glow(raw, p(*((426, 220) if wide else (322, 251))), (184, 141), "8238ff", 0.48)
    glow(raw, p(*((220, 388) if wide else (191, 469))), 205, "023bd5", 0.33)
    glow(raw, p(*((588, 552) if wide else (630, 549))), 220, "ed3005", 0.16)
    flare(raw, *p(*((425, 161) if wide else (350, 196))), 66, "b657ff", True)
    for pt in [(212, 443), (601, 652)] if wide else [(164, 515), (666, 593)]:
        flare(raw, *p(*pt), 49, "12cdff", True)
    raw = u8(
        f(raw)
        + blur(np.maximum(0, f(raw) - 197), 5) * 1.04
        + blur(np.maximum(0, f(raw) - 191), 22) * 0.52
    )
    return raw, mask / np.float32(255)


def cabinet(im, wh, wide):
    field, a = stage(wh, wide)
    layer(im, "010112", blur(shifted(a, 16, 47), 46) * 0.94)
    outside = blur(a, 79) - a
    screen(im, np.maximum(0, outside)[:, :, None] * rgb("187cff"), 1.6)
    edge = blur(a, 11) - a
    screen(im, np.maximum(0, edge)[:, :, None] * rgb("61dbff"), 1.72)
    layer(im, field, a)
    strip = cv.dilate(a, np.ones((6, 6), np.uint8)) - cv.erode(
        a, np.ones((4, 4), np.uint8)
    )
    screen(im, strip[:, :, None] * rgb("5fcaff"), 0.76)
    screen(im, blur(strip, 14)[:, :, None] * rgb("0c7bff"), 2.0)
    # Edge darkening is confined to the foreground apron.
    h = a.shape[0]
    y = np.arange(h)[:, None]
    layer(im, "04082a", a * sat((y / h - 0.81) / 0.19) ** 2 * 0.64)
    return field


def ball(im, wide, source):
    h, w = im.shape[:2]
    cx, cy, r, angle = (1547, 588, 226, 18) if wide else (1566, 818, 267, 25)
    inp = np.array(Image.open(ART / "chrome-stock.png").convert("RGB"))
    sc = r / 333.0
    m = cv.getRotationMatrix2D((542.5, 922.5), angle, sc)
    m[:, 2] += f([cx - 542.5, cy - 922.5])
    track = placed(inp, m, (w, h))
    y, x = np.ogrid[:h, :w]
    u = (f(x) - cx) / r
    v = (f(y) - cy) / r
    d = np.sqrt((u * 0.995) ** 2 + (v * 1.004) ** 2)
    a = sat((1.0 - d) * r * 0.5 + 0.5)
    # A curved reflection from this very table links the studio chrome to the playfield.
    z = np.sqrt(sat(1 - u * u - v * v))
    fx = 1 / (0.35 + 0.65 * z)
    rx = (cx - 45) + (u * 0.92 - v * 0.49) * fx * 778
    ry = (cy - 92) + (v * 0.90 + u * 0.43) * fx * 1035
    reflected = cv.remap(
        source, rx, ry, cv.INTER_LINEAR, borderMode=cv.BORDER_REFLECT_101
    )
    dark = 1 - sat(track.mean(2, dtype=np.float32) / 190.0)
    reflected = blur(reflected, 1.05)
    shine = (0.292 * dark**1.75 + 0.032) * a * (0.62 + 0.38 * z)
    screen(track, reflected * shine[:, :, None])
    # Sunward rim, contact shadow and bounce light.
    glow(im, (cx + 10, cy + r * 0.66), (r * 1.15, r * 0.66), "03041a", 0.85, "over")
    glow(im, (cx - 92, cy + 27), r * 1.24, "065dff", 0.65)
    glow(im, (cx + 155, cy - 45), r * 1.07, "ff5508", 0.64)
    glow(im, (cx + r * 0.57, cy - r * 0.63), r * 0.7, "ff8522", 0.42, "plus")
    layer(im, "00000a", blur(a, 18) * 0.47)
    trail = track * (1 - a[:, :, None])
    light = sat(trail[:, :, 0] / 230.0)
    layer(im, "401206", blur(light, 10) * 0.64)
    screen(im, blur(trail, 13), 0.55)
    screen(im, trail, 1.1)
    layer(im, track, a)
    # tiny highlight at the leading edge, aligned to the plate
    glint = m @ f([255, 842, 1])
    flare(im, *glint, 69 if wide else 84, "91caff", True)


def sparks(im):
    h = im.shape[0]
    rng = np.random.default_rng(1082)
    source = np.zeros_like(im)
    for i in range(150):
        t = rng.uniform(0, 1)
        x = 655 + t * 1700
        y = h * (0.95 - t * 0.83 + rng.standard_normal() * 0.07)
        if 0.271 < t < 0.675:
            continue
        dx = rng.uniform(2, 55)
        dy = -dx * rng.uniform(0.2, 0.66)
        tone = rgb("ffad23" if i % 3 else "ff5710") * rng.uniform(0.44, 1.0)
        cv.line(
            source,
            (round(x), round(y)),
            (round(x + dx), round(y + dy)),
            tuple(map(int, tone)),
            int(rng.choice([1, 1, 2, 3, 5])),
            cv.LINE_AA,
        )
    screen(im, blur(source, 6), 1.65)
    screen(im, source)


def compose(wide):
    wh = (2048, 1152) if wide else (2048, 1536)
    size = "16x9" if wide else "4x3"
    im = sky(wh, wide)
    field = cabinet(im, wh, wide)
    sparks(im)
    ball(im, wide, field)
    title(im, wide)
    img = Image.fromarray(im)
    fn = OUT / (
        "太空军校生-B站个人空间-16x9.jpg" if wide else "太空军校生-B站首页推荐-4x3.jpg"
    )
    for quality in (96, 95, 94, 92, 90):
        img.save(fn, quality=quality, subsampling=0, optimize=True, progressive=True)
        if fn.stat().st_size < 1_980_000:
            break
    print(fn, img.size, fn.stat().st_size, flush=True)
    Image.open(fn).resize((1024, wh[1] // 2), Image.Resampling.LANCZOS).save(
        WORK / f"{size}-review.png"
    )
    return Image.open(fn).convert("RGB")


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True, parents=True)
    WORK.mkdir(exist_ok=True, parents=True)
    home, channel = compose(False), compose(True)
    mini = Image.new("RGB", (492, 170), "white")
    mini.paste(home.resize((196, 147), Image.Resampling.LANCZOS), (10, 11))
    mini.paste(channel.resize((256, 144), Image.Resampling.LANCZOS), (224, 11))
    mini.save(WORK / "mobile-check.png")
