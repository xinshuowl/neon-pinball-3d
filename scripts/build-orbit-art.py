"""Deterministic print layers for the Three cabinet. All dimensions of the
silkscreen are in the DAT table frame (16 x 29), never a stretched screenshot.
Run after build-flight-table.py. Requires Pillow and numpy.
"""

import json
import math
import random
from pathlib import Path

import numpy as np
from orbit_print import Plate, contact_map, engraving, navigation
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public"
DATA = json.loads((OUT / "flight-table.json").read_text())
R = random.Random(94)
N = np.random.default_rng(2004)
pi = math.pi


def noise(w, h, n, ratio=1, steps=8, p=0.58):
    field = np.zeros((h, w), np.float32)
    for j in range(steps):
        a = N.normal(size=(max(2, int(n * ratio)), n)).astype("f")
        field += np.asarray(
            Image.fromarray(a).resize((w, h), Image.Resampling.BICUBIC)
        ) * (p**j)
        n *= 2
    return field


def paint(c, mask, rgb):
    for k, v in enumerate(rgb):
        c[:, :, k] += mask * v


def emit(c):
    return Image.fromarray(
        np.uint8(
            np.clip(
                c + N.normal(scale=1.6, size=c.shape[:2]).astype("f")[:, :, None],
                0,
                255,
            )
        )
    )


def stars(im, n, scale):
    w, h = im.size
    d = ImageDraw.Draw(im, "RGBA")
    for i in range(n):
        x, y = R.randrange(w), R.randrange(h)
        v = R.random() ** 4
        r = scale * (0.28 + v * 1.04)
        col = R.choice(
            [(205, 228, 255), (181, 209, 255), (255, 230, 180), (245, 248, 255)]
        )
        if i % 67 == 0:
            for j in range(12, 1, -1):
                z = j * r
                d.ellipse((x - z, y - z, x + z, y + z), fill=(*col, 3 if j > 6 else 7))
            for u, t in [(7, 0), (0, 6)]:
                d.line(
                    (x - u * r, y - t * r, x + u * r, y + t * r),
                    fill=(*col, 85),
                    width=1,
                )
        d.ellipse((x - r, y - r, x + r, y + r), fill=(*col, int(42 + 200 * v)))


def orbit():
    w, h = 2400, 1500
    x = np.linspace(0, 1, w, dtype="f")[None, :]
    y = np.linspace(0, 1, h, dtype="f")[:, None]
    c = np.zeros((h, w, 3), "f")
    c[:] = [3, 7, 17]
    cloud = noise(w, h, 6, 0.69) + noise(w, h, 16, 0.61) * 0.44
    lane = np.exp(-(((y - 0.6 + 0.35 * x + 0.085 * cloud) / 0.22) ** 2))
    smoke = (np.clip(0.68 + cloud * 0.36, 0, 1.7) ** 2) * lane
    paint(c, smoke, [7, 15, 29])
    paint(c, np.exp(-(((x - 0.49) / 0.32) ** 2)), [5, 13, 22])
    paint(
        c,
        np.maximum(0, cloud + 0.6)
        * np.exp(-(((x - 0.95) / 0.24) ** 2) - ((y - 0.22) / 0.32) ** 2),
        [8, 4, 12],
    )
    im = emit(c)
    stars(im, 4350, 1.06)
    c = np.array(im, dtype="f")
    # Glancing light across a cloud-covered moon. All star and cloud fields
    # are seeded; the night side fades out underneath the control legend.
    dx = (x + 0.15) * 1.60
    dy = y - 1.005
    radius = 0.645
    d = np.sqrt(dx * dx + dy * dy)
    z = np.sqrt(np.maximum(0, radius * radius - d * d))
    edge = radius - d
    sun = np.exp(-(((x - 0.139) / 0.076) ** 2) - ((y - 0.55) / 0.135) ** 2)
    rim = np.exp(-np.abs(edge) * 24)
    paint(c, rim * (1 + 0.9 * sun), [18, 65, 119])
    paint(c, rim**0.28, [6, 18, 34])
    haze = noise(w, h, 14, 1.61, 8, 0.63) + 0.46 * noise(w, h, 32, 0.8, 7, 0.68)
    clouds = np.clip((haze + 0.54) * 0.74, 0, 1) ** 2
    lights = (np.maximum(0, 1 - abs(haze - 0.23) * 7) ** 3) * np.clip(
        N.normal(size=(h, w)) - 0.75, 0, 1
    )
    rock = np.zeros_like(c)
    rock[:] = [3, 7, 18]
    light = np.maximum(0, (0.66 * dx - 0.86 * dy - 1.76 * z)) ** 1.42
    paint(rock, (0.5 + 0.15 * haze) * light, [29, 77, 126])
    paint(rock, clouds * light, [118, 158, 208])
    paint(rock, lights * (1 - light), [125, 70, 30])
    paint(rock, rim**0.58, [10, 36, 61])
    c = np.where((edge > 0)[:, :, None], rock, c)
    paint(c, rim**2, [31, 89, 155])
    paint(c, rim**11, [132, 201, 246])
    paint(c, sun**0.8, [50, 23, 12])
    paint(c, sun**4 * rim**0.45, [227, 110, 38])
    paint(c, sun**21 * rim**1.4, [202, 196, 126])
    paint(c, np.exp(-abs(y - 0.554) * 430 - ((x - 0.139) / 0.111) ** 2), [76, 52, 29])
    c *= (1 - 0.74 * np.clip((y - 0.61) * 4, 0, 1) ** 1.22)[:, :, None]
    # Distant limb on the right, underneath instruments.
    dist = np.hypot((x - 1.19) * 1.6, y - 0.77) - 0.45
    c *= (1 - 0.52 * (dist < 0))[:, :, None]
    paint(
        c,
        np.exp(-np.abs(dist) * 41) * np.exp(-(((y - 0.54) / 0.26) ** 2)),
        [44, 21, 15],
    )
    im = emit(c)
    im.save(OUT / "orbital-sky.webp", quality=91, method=5)


def deck():
    unit = 112
    w, h = unit * 16, unit * 29
    X = np.linspace(-8, 8, w, dtype="f")[None, :]
    Y = np.linspace(-14, 15, h, dtype="f")[:, None]
    c = np.zeros((h, w, 3), np.float32)
    c[:] = [7, 17, 36]
    n = noise(w, h, 6, 2.1, 9, 0.63)
    gas = np.exp(-(((X + 0.41 * Y + 0.71 * n) / 2.4) ** 2))
    paint(c, (0.95 + n * 0.3) * gas, [9, 39, 67])
    paint(c, np.exp(-(((X - 3 - 0.35 * Y) / 2) ** 2)) * (0.72 + 0.4 * n), [21, 14, 41])
    paint(
        c,
        np.exp(-(((X + 4) / 1.9) ** 2) - ((Y + 2) / 10) ** 2) * (0.75 + n * 0.28),
        [21, 14, 51],
    )
    paint(c, np.exp(-(((Y - 11) / 2.5) ** 2) - (X / 3) ** 2), [57, 12, 34])
    im = emit(c)
    stars(im, 4250, 1.72)
    d = ImageDraw.Draw(im, "RGBA")

    def pt(x, y):
        return (round((8 + x) * unit), round((14 + y) * unit))

    def pts(a):
        return [pt(x, y) for x, y in a]

    def box(x, y, r):
        return (*pt(x - r, y - r), *pt(x + r, y + r))

    def line(P, fill, width):
        d.line(pts(P), fill, width=max(1, int(unit * width)), joint="curve")

    def circle(x, y, r, col, width=0):
        if width:
            d.ellipse(box(x, y, r), outline=col, width=max(1, int(width * unit)))
        else:
            d.ellipse(box(x, y, r), fill=col)

    def arc(x, y, r, a, b, col, width=0.024):
        d.arc(box(x, y, r), a, b, fill=col, width=max(1, int(width * unit)))

    def label(x, y, text, size, color, angle=0, face="consolab"):
        font = ImageFont.truetype(
            str(Path("C:/Windows/Fonts") / (face + ".ttf")), round(unit * size)
        )
        L = int(font.getlength(text) + size * unit * 2)
        H = round(unit * size * 2)
        m = Image.new("RGBA", (L, H))
        ImageDraw.Draw(m).text((L / 2, H / 2), text, font=font, anchor="mm", fill=color)
        if angle:
            m = m.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True)
        a, b = pt(x, y)
        im.paste(m, (a - m.width // 2, b - m.height // 2), m)

    def arrow(x, y, r, colour, a=0):
        v = math.radians(a)
        P = []
        for i, j in [
            (0, -0.57),
            (0.65, 0.34),
            (0.58, 0.5),
            (0, 0.13),
            (-0.58, 0.5),
            (-0.65, 0.34),
        ]:
            P.append(
                (
                    x + r * (i * math.cos(v) - j * math.sin(v)),
                    y + r * (i * math.sin(v) + j * math.cos(v)),
                )
            )
        d.polygon(pts(P), fill=colour)

    ink = "#08152d"
    cyan = "#66e4ff"
    orange = "#ff8649"
    brass = "#fbc171"
    cream = "#ffe9bb"
    # Orbital paths and plotted approach vectors, kept dark beneath the ball.
    for i in range(1, 19):
        arc(0, 6, 1.4 * i, 175 + (i % 6) * 7, 339, (125, 192, 229, 56), 0.013)
    plate = Plate(im)
    navigation(plate)
    for side in [-1, 1]:
        for x in [6.48, 6.58, 6.88, 7.36]:
            line([(side * x, -5), (side * x, 10.9)], "#3a5275", 0.022)
        for j in range(49):
            y = -4.5 + j * 0.33
            line(
                [(side * 7.42, y), (side * (7.26 if j % 4 == 0 else 7.34), y)],
                brass if j % 5 == 0 else "#6684ac",
                0.035,
            )
        for j in range(12):
            a = pi * j / 12
            line(
                [
                    (side * 0.5, 9.8),
                    (side * (0.5 + 3 * math.cos(a)), 10.3 + 2.7 * math.sin(a)),
                ],
                (184, 75, 87, 60),
                0.018,
            )
        d.polygon(
            pts(
                [
                    (side * 0.16, 12.73),
                    (side * 1.66, 9.45),
                    (side * 1.4, 10.92),
                    (side * 2.58, 10.2),
                    (side * 0.68, 12.82),
                ]
            ),
            fill="#be413a",
        )
        line([(side * 0.41, 12.8), (side * 1.33, 10.29)], "#ffab59", 0.064)
        line(
            [(side * 2.5, 11.9), (side * 1.7, 11.1), (side * 1.07, 11.1)],
            "#ec8053",
            0.044,
        )
        for z in [9.19, 9.52, 9.85]:
            arrow(side * 2.12, z, 0.35, orange, side * -15)
        for i in range(2):
            path = [
                (side * (2.82 + i * 0.12), 9.7),
                (side * (4.1 + i * 0.12), 6.53),
                (side * (4.64 + i * 0.12), 6.1),
            ]
            line(path, "#4c7bad", 0.035)
    for j in range(9):
        arrow(6.94, 10 - j * 1.63, 0.48, "#eb893a")
    # Underprint for the actual launch and hyperspace insert locations.
    for x, y in [(-1.53, 2.93), (-1.90, 2.13), (-2.17, 1.38)]:
        arrow(x, y, 0.43, "#9368cd", -25)
    for x, y in [(2.02, 1.48), (2.47, 0.62), (2.94, -0.26), (3.62, -1.22)]:
        arrow(x, y, 0.43, "#c26439", 28)
    # Concentric flight director. A separately shaded gas sphere, brass
    # compass rose and polar scale surrounded by the actual two lamp rings.
    for r, col in [
        (3.02, "#0a1530"),
        (2.99, "#48728a"),
        (2.94, ink),
        (2.85, "#bd7942"),
        (2.8, "#071531"),
        (2.29, "#3474a0"),
        (2.22, "#0a1833"),
        (2.12, "#1b4764"),
        (2.08, ink),
        (1.5, "#d59b5c"),
        (1.46, "#0b162a"),
        (1.33, "#5ac3e6"),
        (1.29, ink),
    ]:
        circle(0, 6, r, col)
    for j in range(120):
        a = pi * j / 60
        r = 2.98
        line(
            [
                (x * math.cos(a), 6 + x * math.sin(a))
                for x in (r, r - (0.19 if j % 5 == 0 else 0.061))
            ],
            cream if j % 5 == 0 else "#8bc2db",
            0.032,
        )
        if not j % 3:
            arc(0, 6, 1.39, j * 3, j * 3 + 6, "#ffc760", 0.065)
    for j in range(12):
        arc(0, 6, 2.21, j * 30, j * 30 + 23, cyan if j % 3 else orange, 0.049)
        if j % 3 == 0:
            arc(0, 6, 3.04, j * 30 - 13, j * 30 + 13, orange, 0.06)
    Q = round(unit * 2.46)
    u = np.linspace(-1, 1, Q, dtype="f")
    v = u[:, None]
    r = u * u + v * v
    z = np.sqrt(np.maximum(0, 1 - r))
    k = noise(Q, Q, 6, 2.2, 6, 0.61)
    P = np.zeros((Q, Q, 3), "f")
    P[:] = [3, 22, 49]
    light = np.maximum(0, -u * 0.65 - v * 0.73 + z * 0.23)
    paint(P, light * (0.76 + 0.3 * k), [32, 155, 201])
    paint(P, np.clip(k + 0.2, 0, 1) * light, [110, 72, 60])
    paint(P, (np.clip(r, 0, 1) ** 4) * (0.2 + light), [44, 113, 143])
    mask = Image.fromarray(np.uint8((r < 1) * 255))
    im.paste(emit(P), pt(-1.23, 4.77), mask)
    for a in range(0, 360, 90):
        arc(0, 6, 0.81, a + 7, a + 78, (175, 245, 255, 135), 0.024)
    # Delta-wing navigation mark and its twin orbital trails.
    for side in [-1, 1]:
        d.polygon(
            pts([(0, 5.13), (side * 0.69, 6.52), (side * 0.18, 6.22), (0, 6.56)]),
            fill=cream if side < 0 else orange,
        )
        d.polygon(pts([(0, 5.66), (side * 0.15, 6.19), (0, 6.4)]), fill=ink)
    for j in range(14):
        y = -8.4 + j * 0.65
        line([(4.75, y), (4.98, y - 0.21)], orange, 0.06)
    for x, y, text, w, c, a in [
        (0, 9.45, "R A N K", 2.14, cyan, 0),
        (-3.27, 2.04, "MISSION", 1.97, brass, 0),
        (2.78, 1.88, "HYPER", 1.66, "#ffb581", 60),
        (-4.05, -3.54, "FUEL", 1.19, cyan, 0),
        (-0.3, -11.53, "R E - E N T R Y", 3.52, cream, 0),
    ]:
        if not a:
            d.rounded_rectangle(
                (*pt(x - w / 2, y - 0.23), *pt(x + w / 2, y + 0.23)),
                radius=9,
                fill=ink,
                outline=c,
                width=2,
            )
        label(x, y, text, 0.31, c, a)
    for j in range(5):
        arrow(5.9, -4 - j * 1.02, 0.42, "#ee7539", -7)
    # Silk-screened floor contacts sit under their respective physical mechanisms.
    for o in DATA["models"]:
        if not o["name"].startswith("a_bump"):
            continue
        x, y, r = o["circle"]
        x = -x
        for size, col in [
            (2.48, "#0e1c34"),
            (2.38, "#4b7888"),
            (2.26, ink),
            (1.8, "#60abda"),
        ]:
            circle(x, y, r * size, col, 0.04)
    for k in (0, 1, 2):
        for side in [-1, 1]:
            x = side * (5.99 + k * 0.43)
            line([(x, 12.3), (x - 0.45, 13.5)], brass, 0.09)
    engraving(plate, DATA["models"])
    contact_map(DATA["models"], OUT / "flight-relief.webp")
    label(0, 10.15, "S P A C E   C A D E T", 0.288, "#bedceb")
    label(0, 14.26, "O R B I T A L     /     0 3", 0.255, "#7f9fbd")
    im.save(OUT / "flight-deck.webp", quality=94, method=5)


if __name__ == "__main__":
    orbit()
    deck()
