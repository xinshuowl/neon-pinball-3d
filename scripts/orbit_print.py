"""Original silkscreen artwork in table coordinates. No photographic or game assets.

The Y axis of the print goes down the cabinet; the DAT's X axis is reversed.
Keep the edges and decals registered with the table if the print is resampled.
"""

import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont


class Plate:
    def __init__(self, image):
        self.image = image
        self.draw = ImageDraw.Draw(image, "RGBA")
        self.unit = image.width / 16

    def xy(self, x, y):
        return round((8 + x) * self.unit), round((14 + y) * self.unit)

    def points(self, ps):
        return [self.xy(*p) for p in ps]

    def path(self, ps, ink, width=0.028):
        self.draw.line(
            self.points(ps), ink, max(1, round(width * self.unit)), joint="curve"
        )

    def contour(self, ps, ink, stroke=None, w=0.04):
        self.draw.polygon(self.points(ps), fill=ink)
        if stroke:
            self.path([*ps, ps[0]], stroke, w)

    def dot(self, x, y, r, ink):
        self.draw.ellipse([self.xy(x - r, y - r), self.xy(x + r, y + r)], fill=ink)

    def text(self, x, y, s, size, ink, angle=0, font="ARIALNBI"):
        face = ImageFont.truetype(
            str(Path("C:/Windows/Fonts") / (font + ".ttf")), round(size * self.unit)
        )
        w = round(face.getlength(s) + 2 * self.unit * size)
        h = round(2 * self.unit * size)
        layer = Image.new("RGBA", (w, h))
        ImageDraw.Draw(layer).text(
            (w // 2, h // 2), s, fill=ink, font=face, anchor="mm", stroke_width=0
        )
        if angle:
            layer = layer.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True)
        sx, sy = self.xy(x, y)
        self.image.paste(layer, (sx - layer.width // 2, sy - layer.height // 2), layer)

    def arc(self, x, y, r, a, b, ink, w=0.028):
        self.draw.arc(
            [self.xy(x - r, y - r), self.xy(x + r, y + r)],
            a,
            b,
            ink,
            max(1, round(w * self.unit)),
        )


def spectrum(t, stops):
    """Linearly interpolate spot inks at each parameter value."""
    return np.stack(
        [
            np.interp(t, [p[0] for p in stops], [p[1][j] for p in stops])
            for j in range(3)
        ],
        axis=-1,
    ).astype("f")


def cubic(a, b, c, d, n=42):
    return [
        tuple(
            (1 - t) ** 3 * p
            + 3 * t * (1 - t) ** 2 * q
            + 3 * t * t * (1 - t) * r
            + t**3 * s
            for p, q, r, s in zip(a, b, c, d, strict=True)
        )
        for t in np.linspace(0, 1, n)
    ]


def saturn(plate):
    # Banded atmosphere, a thin illuminated limb, ring shadow on the globe,
    # and the inverse eclipse on the far side of the rings.
    rng = np.random.default_rng(520)
    x0, y0 = plate.xy(-8, -12.49)
    x1, y1 = plate.xy(3.95, -1.67)
    width = x1 - x0
    height = y1 - y0
    X = (np.arange(x0, x1, dtype="f")[None, :] / plate.unit - 8 + 3.85) / 2.36
    Y = (np.arange(y0, y1, dtype="f")[:, None] / plate.unit - 14 + 6.38) / 2.36
    x = X * 0.903 - Y * 0.429
    y = X * 0.429 + Y * 0.903
    r = np.hypot(x, y)
    z = np.sqrt(np.maximum(0, 1 - r**2))
    canvas = np.asarray(plate.image.crop((x0, y0, x1, y1)), dtype="f").copy()
    haze = np.exp(-np.abs(r - 1) * 6.8) * np.clip(0.8 + 0.55 * x - 0.65 * y, 0, 1.45)
    canvas += haze[:, :, None] * np.array([110, 46, 16], dtype="f")
    lat = (
        y * 0.96
        - z * 0.28
        + 0.008 * np.sin(x * 7 + y * 35)
        + 0.0017 * np.sin(17 * x + 84 * y)
    )
    wisps = np.zeros_like(r)
    for k in range(5):
        pixels = rng.normal(0, 1, (42 * 2**k, 7 * 2**k)).astype("f")
        wisps += (
            np.asarray(
                Image.fromarray(pixels).resize(
                    (width, height), Image.Resampling.BILINEAR
                )
            )
            * 0.59**k
        )
    bands = (
        np.sin(70 * lat + wisps) * 0.035
        + 0.026 * np.sin(189 * lat + 1.6 * wisps)
        + wisps * 0.046
    )
    surface = spectrum(
        lat + bands * 0.31,
        [
            (-1, (237, 153, 125)),
            (-0.72, (247, 156, 89)),
            (-0.6, (169, 62, 64)),
            (-0.53, (255, 157, 90)),
            (-0.3, (255, 185, 105)),
            (-0.18, (176, 53, 49)),
            (-0.15, (255, 121, 57)),
            (0.16, (222, 74, 57)),
            (0.25, (255, 139, 63)),
            (0.4, (185, 47, 63)),
            (0.7, (133, 38, 67)),
            (1, (177, 69, 94)),
        ],
    )
    light = np.clip((0.75 * x - 0.54 * y + 0.41 * z) * 0.94 + 0.27, 0, 1)
    surface = surface * (light * (0.81 + bands))[:, :, None] + np.array(
        [21, 18, 43], dtype="f"
    )
    # Rings cross the illuminated side and cast two distinct arcing shadows.
    shade = y - 0.27 * z
    surface *= np.where(
        ((shade > -0.06) & (shade < 0.074)) | ((shade > 0.105) & (shade < 0.141)),
        0.68,
        1,
    )[:, :, None]
    surface += ((r**14) * np.clip(0.67 + x - y, 0, 1))[:, :, None] * np.array(
        [72, 89, 85], dtype="f"
    )
    surface += np.clip((r - 0.966) * 30, 0, 1)[:, :, None] * np.array(
        [69, 40, 32], dtype="f"
    )
    canvas = np.where((r <= 1)[:, :, None], surface, canvas)
    ring = np.hypot(x, y / 0.241)
    ringColor = spectrum(
        ring,
        [
            (1.14, (144, 59, 56)),
            (1.23, (245, 132, 73)),
            (1.4, (167, 57, 48)),
            (1.52, (254, 181, 103)),
            (1.63, (255, 216, 146)),
            (1.71, (209, 112, 69)),
            (1.82, (255, 162, 81)),
            (1.97, (157, 85, 80)),
            (2.15, (89, 64, 91)),
        ],
    )
    gain = 0.86 + 0.13 * np.sin(ring * 221) + 0.045 * np.sin(ring * 641)
    gain *= np.where((x < -0.56) & (y < 0), 0.54, 1)
    widthMask = (
        ((ring > 1.14) & (ring < 1.42))
        | ((ring > 1.466) & (ring < 1.722))
        | ((ring > 1.783) & (ring < 1.966))
        | (np.abs(ring - 2.023) < 0.012)
        | (np.abs(ring - 2.089) < 0.009)
    )
    covered = widthMask & ((y > 0) | (r > 1))
    canvas = np.where(covered[:, :, None], ringColor * gain[:, :, None], canvas)
    # Small offset halftone, not an all-over screen-space grain filter.
    screen = (np.sin((X * 1.9 + Y) * 147) + np.sin((Y * 1.9 - X) * 147) > 1.3) & (
        (r < 1) | covered
    )
    canvas[screen] *= 0.79
    plate.image.paste(
        Image.fromarray(np.clip(canvas, 0, 255).astype("uint8")), (x0, y0)
    )


def airframe(p):
    """Hand-drawn twin nacelle courier banking away towards the bumpers."""
    dark = "#06152d"
    slate = "#29446b"
    steel = "#59889e"
    light = "#bfced0"
    sun = "#ffe5ac"
    red = "#e34427"
    orange = "#fc8535"
    ice = "#7fdfe8"

    # The near wing opens out, the far one is foreshortened.
    def local(x, y):
        return 0.48 + 0.827 * x + 0.57 * y, -0.08 + 0.56 * x - 0.822 * y

    def path(ps, ink, w=0.026):
        p.path([local(*q) for q in ps], ink, w)

    def poly(ps, ink, outline=None, w=0.04):
        p.contour([local(*q) for q in ps], ink, outline, w)

    def panel_gradient(ps, stops, axis=(1, 0), stroke=dark, w=0.06):
        pts = p.points([local(*q) for q in ps])
        left, top = map(min, zip(*pts, strict=True))
        right, bot = map(max, zip(*pts, strict=True))
        a, b = local(0, 0)
        u, v = local(*axis)
        coord = (np.arange(left, right + 1, dtype="f")[None, :] / p.unit - 8 - a) * (
            u - a
        ) + (np.arange(top, bot + 1, dtype="f")[:, None] / p.unit - 14 - b) * (v - b)
        a1, b1 = p.xy(a, b)
        values = [(x - a1) * (u - a) + (y - b1) * (v - b) for x, y in pts]
        lo, hi = min(values) / p.unit, max(values) / p.unit
        col = spectrum((coord - lo) / max(0.0001, hi - lo), stops)
        mask = Image.new("L", (right - left + 1, bot - top + 1))
        ImageDraw.Draw(mask).polygon([(x - left, y - top) for x, y in pts], 255)
        p.image.paste(Image.fromarray(np.uint8(col)), (left, top), mask)
        if stroke:
            path([*ps, ps[0]], stroke, w)

    # Velocity lines converge into two bell nozzles and disappear below the
    # rank medallion. A thin blue corona over a vermilion screen-print pass.
    for k in (-1, 1):
        for w, c in [
            (0.51, (72, 171, 222, 85)),
            (0.33, "#1d759b"),
            (0.22, "#40b9d6"),
            (0.125, "#8bc2b9"),
        ]:
            start = local(k * 0.67, -1.64)
            end = (-4.52 + k * 0.23, 6.04 + k * 0.47)
            trail = cubic(
                start, (start[0] - 0.61, start[1] + 1.05), (-3.23, 2.94 + k * 0.38), end
            )
            p.contour(
                [
                    *[
                        (x - w * (1 - j / 44), y - w * 0.55 * (1 - j / 44))
                        for j, (x, y) in enumerate(trail)
                    ],
                    *[
                        (x + w * (1 - j / 44), y + w * 0.55 * (1 - j / 44))
                        for j, (x, y) in reversed(list(enumerate(trail)))
                    ],
                ],
                c,
            )
    metal = [
        (0, (240, 210, 149)),
        (0.13, (209, 219, 207)),
        (0.38, (222, 220, 192)),
        (0.49, (151, 184, 192)),
        (0.53, (84, 128, 158)),
        (0.79, (39, 73, 112)),
        (0.95, (102, 160, 173)),
        (1, (23, 46, 77)),
    ]
    for side in (-1, 1):
        span = 0.82 if side < 0 else 1.12

        def wing(x, y, s=side, f=span):
            return (s * f * x, y + (0.18 * x if s < 0 else -0.18 * x))

        def panel(points, col, outline=None, width=0.045, wing=wing):
            poly([wing(*q) for q in points], col, outline, width)

        # Three distinct intersections: main swept aerofoil, leading-edge
        # spar and lower trailing flaps. One double stripe on each wing.
        panel(
            [
                (0.24, 1.1),
                (0.66, 0.45),
                (1.98, -0.76),
                (2.11, -1.45),
                (1.01, -1.21),
                (0.29, -1.68),
            ],
            slate,
            dark,
            0.104,
        )
        panel(
            [
                (0.24, 1.13),
                (0.66, 0.51),
                (1.98, -0.76),
                (2.05, -1.24),
                (1.01, -1.09),
                (0.29, -1.34),
            ],
            "#d5d1b2" if side < 0 else "#96b0b9",
            dark,
        )
        panel([(0.35, 0.96), (2.01, -0.83), (2.05, -1.19), (1.88, -1.02)], sun)
        panel([(0.43, 0.51), (1.73, -0.87), (1.04, -0.73), (0.74, -0.22)], steel)
        panel([(0.48, 0.06), (1.28, -0.83), (0.59, -0.9)], slate)
        panel([(1.32, -0.08), (1.58, -0.34), (1.89, -1.24), (1.53, -1.16)], red)
        panel([(1.18, 0.039), (1.255, -0.047), (1.466, -1.15), (1.375, -1.14)], orange)
        panel([(1.9, -0.668), (2.056, -0.79), (2.19, -1.68), (1.99, -1.36)], red, dark)
        panel([(1.97, -0.735), (2.035, -0.784), (2.155, -1.52)], sun)
        for j in range(3):
            path(
                [
                    wing(0.94 + j * 0.105, -0.39 - j * 0.10),
                    wing(0.99 + j * 0.113, -0.76 - j * 0.037),
                ],
                dark,
                0.021,
            )
        path([wing(0.77, -1.02), wing(1.8, -1.15)], dark, 0.031)

        # Titanium engine ducts and independent thrust bells.
        def nac(x, y, s=side):
            return (s * (0.68 + x), y + (0.15 if s < 0 else -0.03))

        def pod(q, col, stroke=None, nac=nac):
            poly([nac(*pt) for pt in q], col, stroke)

        pod(
            [(-0.29, -1.37), (0.31, -1.37), (0.199, -1.97), (-0.203, -1.97)],
            slate,
            dark,
        )
        pod([(-0.21, -1.7), (0.22, -1.7), (0.19, -1.9), (-0.18, -1.9)], ice, dark)
        pod([(-0.17, -1.93), (0.16, -1.93), (0, -2.74)], "#eff0d5")
        for j in (-1, 0, 1):
            path([nac(0.117 * j, -1.54), nac(0.091 * j, -1.84)], dark, 0.035)
        body = [
            nac(x, y)
            for x, y in [
                (-0.24, 0.47),
                (-0.04, 0.817),
                (0.12, 0.63),
                (0.26, -0.12),
                (0.29, -1.21),
                (0.229, -1.63),
                (-0.24, -1.63),
                (-0.28, -0.9),
            ]
        ]
        panel_gradient(body, metal)
        pod(
            [
                (-0.21, 0.43),
                (-0.06, 0.71),
                (0.11, 0.595),
                (0.18, 0.17),
                (0.013, 0.31),
                (-0.21, 0.19),
            ],
            red,
            dark,
        )
        pod(
            [
                (-0.16, 0.299),
                (0.015, 0.43),
                (0.121, 0.316),
                (0.15, 0.15),
                (-0.019, 0.253),
                (-0.21, 0.18),
            ],
            dark,
        )
        pod(
            [(-0.245, -1.17), (0.252, -1.17), (0.244, -1.47), (-0.226, -1.47)],
            red,
            dark,
        )
        pod(
            [(-0.198, -1.199), (-0.061, -1.199), (-0.08, -1.425), (-0.196, -1.425)],
            orange,
        )
        path([nac(-0.185, -0.044), nac(-0.15, -0.924)], sun, 0.04)
        for j in range(3):
            path(
                [nac(-0.18, -0.44 - j * 0.175), nac(0.183, -0.5 - j * 0.175)],
                dark,
                0.041,
            )
        # Dorsal stabilizers.
        pod(
            [
                (0.014, -1.08),
                (0.09, -0.57),
                (0.33, -1.23),
                (0.42, -1.901),
                (0.194, -1.68),
            ],
            slate,
            dark,
        )
        pod([(0.088, -0.668), (0.292, -1.281), (0.374, -1.816), (0.21, -1.26)], red)
        path([nac(0.07, -0.7), nac(0.23, -1.56)], sun, 0.023)
    # Long chine running from the needle nose to the two-tail keel.
    outline = [
        (0, 3.79),
        *cubic((0.024, 3.63), (0.177, 3.09), (0.378, 2.03), (0.443, 0.98)),
        (0.55, -0.32),
        (0.39, -1.22),
        (0.135, -1.77),
        (-0.16, -1.71),
        (-0.414, -1.22),
        (-0.515, -0.12),
        (-0.362, 1.5),
        *cubic((-0.362, 1.5), (-0.32, 2.11), (-0.141, 3.3), (0, 3.79)),
    ]
    panel_gradient(outline, metal, w=0.075)
    poly([(-0.051, 3.57), (0.21, 2.64), (-0.222, 2.64)], red)
    poly([(-0.044, 3.528), (-0.02, 3.339), (-0.11, 2.699), (-0.195, 2.68)], orange)
    path([(-0.225, 2.58), (0.201, 2.55)], dark, 0.039)
    path([(-0.25, 2.33), (-0.327, 1.45), (-0.4, 0.04), (-0.33, -0.59)], sun, 0.047)
    path([(0.29, 2.02), (0.39, 0.23), (0.368, -0.84)], slate, 0.042)
    glass = [
        *cubic((-0.016, 2.134), (0.14, 2.076), (0.305, 1.53), (0.284, 0.92)),
        (0.256, 0.29),
        (0.01, 0.01),
        (-0.245, 0.257),
        (-0.278, 0.883),
        *cubic((-0.278, 0.883), (-0.3, 1.393), (-0.162, 2.053), (-0.016, 2.134)),
    ]
    panel_gradient(
        glass,
        [
            (0, (12, 24, 46)),
            (0.35, (10, 65, 102)),
            (0.49, (36, 152, 182)),
            (0.53, (251, 142, 41)),
            (0.83, (168, 47, 29)),
            (1, (26, 43, 71)),
        ],
        (0.29, 1),
    )
    path([(-0.175, 0.47), (-0.189, 1.15), (-0.057, 1.83)], "#ffeda4", 0.047)
    path([(-0.259, 0.72), (0, 0.86), (0.265, 0.74)], dark, 0.062)
    poly([(-0.34, 0.12), (-0.08, -0.145), (-0.22, -1.352), (-0.412, -0.891)], red, dark)
    poly(
        [(0.383, 0.12), (0.069, -0.145), (0.213, -1.354), (0.424, -0.891)],
        "#83202d",
        dark,
    )
    poly(
        [
            (0, -0.14),
            (0.186, -0.98),
            (0.077, -1.696),
            (0, -2.1),
            (-0.094, -1.7),
            (-0.175, -0.98),
        ],
        light,
        dark,
    )
    poly([(0, -0.3), (0.157, -1.08), (0, -2.051)], slate)
    for j in range(3):
        path([(-0.065, -0.85 - j * 0.15), (0.079, -0.85 - j * 0.15)], dark, 0.049)
    p.text(*local(-0.075, -0.48), "03", 0.29, dark, -34)
    path([(0.008, 3.61), (0.008, 4.18)], sun, 0.025)
    p.dot(*local(0.008, 4.1), 0.044, "#ffd7ab")


def navigation(plate):
    """Secondary print kept below exposed bulb and ball brightness."""
    p = plate
    night = "#08142d"
    orange = "#ed6f33"
    cream = "#ffcf83"
    for side in (-1, 1):
        # Nested shock fronts meet under the rank wheel and open into the
        # inlanes, leaving a clean margin around the slingshot rubbers.
        for j, col in enumerate(
            ["#142849", "#284465", "#497290", "#d67442", "#8e3531"]
        ):
            a = 4.88 - j * 0.175
            rail = cubic(
                (side * a, 8.33),
                (side * (a + 0.62), 5.71),
                (side * (4.1 - j * 0.23), 2.8),
                (side * 1.45, 2.11 + j * 0.22),
            )
            p.path(rail, col, 0.118 if j in (0, 4) else 0.041)
        # Upper re-entry arch under switch blades
        for j in range(4):
            p.path(
                [
                    (side * (0.15 + j * 0.36), -10.32),
                    (side * (0.15 + j * 0.36), -9.11),
                    (side * (0.25 + j * 0.38), -8.79),
                ],
                "#547499",
                0.029,
            )
        for j in range(2):
            p.arc(
                0,
                -4.61,
                7.16 - j * 0.108,
                207 if side < 0 else 281,
                259 if side < 0 else 335,
                "#ae703d" if j == 0 else "#5f6885",
                0.031,
            )
        for j in range(13):
            a = math.radians(285 + j * 3.3 if side > 0 else 255 - j * 3.3)
            p.path(
                [
                    (r * math.cos(a), -4.61 + r * math.sin(a))
                    for r in (7, 6.85 if j % 4 else 6.75)
                ],
                cream,
                0.036,
            )
    # Swooping stripes and broken trails tracking the rollovers.
    for off, col in [(0, "#4b241f"), (0.073, orange), (0.119, cream)]:
        p.path(
            cubic(
                (5.06 + off, -2.04),
                (5.81 + off, -4.82),
                (6.38 + off, -7.54),
                (3.2 + off, -10.29),
            ),
            col,
            0.062 if not off else 0.033,
        )
    # Contrail field. Offset the vanishing point from the playable arrows.
    for j in range(24):
        a = 1.859 + j * 0.091
        start = 1.7 + (j * 11 % 8) * 0.57
        p.path(
            [
                (0.77 + r * math.cos(a), -1.21 + r * math.sin(a))
                for r in (start, start + 0.39 + (j % 3) * 0.41)
            ],
            (125, 189, 225, 99),
            0.021,
        )
    saturn(p)
    # Silhouetted relay station and glancing stars against the outer rim.
    for x, y, k in [
        (-2.65, -8.23, 0.145),
        (-5.7, -9.19, 0.189),
        (2.95, -6.87, 0.177),
        (1.08, -8.48, 0.102),
        (-1.9, -3.5, 0.172),
        (3.68, 3.54, 0.135),
        (-2.73, 2.72, 0.112),
    ]:
        p.contour(
            [
                (x + i * k, y + j * k)
                for i, j in [
                    (-1, 0),
                    (-0.2, -0.13),
                    (0, -1.32),
                    (0.182, -0.14),
                    (1, 0),
                    (0.18, 0.131),
                    (0, 1.33),
                    (-0.18, 0.14),
                ]
            ],
            "#ffcb79",
        )
    # A far crescent frames the starboard arc of red lamp inserts.
    p.dot(2.84, -5.81, 1.39, "#2b547d")
    p.dot(2.86, -5.76, 1.333, "#163057")
    p.dot(3.02, -5.61, 1.31, night)
    p.arc(2.84, -5.81, 1.384, 152, 302, "#60c5d1", 0.036)
    # A printed tracking grid inside the far crescent. Low contrast leaves
    # the on/off state of the nearby physical lamps clear when the ball moves.
    for i in range(1, 5):
        p.arc(3.02, -5.61, 0.23 * i, 26, 341, "#274565" if i % 2 else "#344866", 0.025)
    for j in range(12):
        a = math.radians(j * 30 + 4)
        if j % 3 != 2:
            p.path(
                [
                    (3.02 + r * math.cos(a), -5.61 + r * math.sin(a))
                    for r in (0.21, 1.18)
                ],
                "#28405b",
                0.021,
            )
        p.arc(
            3.02,
            -5.61,
            1.072,
            j * 30 + 4,
            j * 30 + 13,
            "#a36d4f" if j % 4 == 0 else "#455677",
            0.029,
        )
    p.arc(3.02, -5.61, 0.68, 208, 284, "#607687", 0.031)
    p.dot(2.76, -5.93, 0.036, "#e3a46a")
    p.dot(3.48, -5.52, 0.049, "#98674e")
    p.text(3.08, -5.47, "NAV", 0.242, "#58728f")
    for j, col in enumerate(["#167181", "#173c5b", "#87b5a0"]):
        p.path(
            cubic(
                (-7.63 - j * 0.08, -5.36),
                (-4.31, -4.44),
                (-3.8, -2.68),
                (-0.78, 0.86 + j * 0.13),
            ),
            col,
            0.058 - j * 0.013,
        )
    for j in range(7):
        p.path(
            cubic(
                (-2 + j * 0.063, 4.18),
                (0.71 + j * 0.29, 2.59),
                (1.6 + j * 0.37, -1.48),
                (2.91 + j * 0.093, -4.62),
            ),
            (84, 164, 206, 112),
            0.028,
        )
    airframe(p)
    # Flanking pilot wings. Irregular stepped cut-outs echo the original
    # flight insignia on the apron rather than another glowing outline.
    for side in (-1, 1):
        for j in range(4):
            y = 4.22 + 0.435 * j
            u = 4.52 - 0.13 * j
            path = [
                (side * x, z)
                for x, z in [
                    (1.84, y + 0.89),
                    (2.99, y + 0.3),
                    (u, y),
                    (u - 0.29, y + 0.359),
                    (3.08, y + 0.545),
                    (1.97, y + 1.09),
                ]
            ]
            p.contour(
                path, ["#da7629", "#ae4c26", "#933534", "#622736"][j], night, 0.045
            )
            p.path(path[:3], cream if not j else "#de823c", 0.05)
    for j in range(6):
        x = 6.48 + j * 0.16
        p.path([(x, -5.09), (x, 12.58)], "#223e62", 0.034)
    p.path([(6.58, -4.93), (6.58, 11.99)], "#b0774d", 0.05)
    p.path([(7.71, -4.93), (7.71, 11.99)], "#ff9c50", 0.04)
    for j in range(33):
        x = 7.68
        y = 11.4 - j * 0.49
        p.path([(x, y), (x - 0.165 - (j % 4 == 0) * 0.101, y - 0.09)], "#c2884a", 0.025)
    p.text(7.48, 5.53, "L A U N C H", 0.254, "#f3b875", 90)


def engraving(p, models):
    # Datum ticks and silhouettes, not lights: these stay dark during play.
    for o in models:
        if not o["name"].startswith("a_bump") or o["field"] != 1:
            continue
        x, y, r = o["circle"]
        x = -x
        for j in range(12):
            a = math.radians(j * 30 + 7)
            p.path(
                [
                    (x + k * r * math.cos(a), y + k * r * math.sin(a))
                    for k in (2.38, 2.76 if j % 3 == 0 else 2.53)
                ],
                "#dfaa6e",
                0.034,
            )
        for j in range(3):
            p.arc(x, y, 0.725, j * 120 + 10, j * 120 + 60, "#b0623d", 0.051)
    for j in range(18):
        a = math.radians(10 + j * 20)
        p.path(
            [(r * math.cos(a), 6 + r * math.sin(a)) for r in [2.32, 2.79]],
            "#476486",
            0.029,
        )
        for radius in (2.29, 2.776):
            p.arc(0, 6, radius, j * 20 - 7, j * 20 + 7, "#c57734", 0.024)
    for side in (-1, 1):
        for j in range(5):
            a = math.radians(18 + j * 6)
            p.path(
                [
                    (side * r * math.cos(a), 6 + r * math.sin(a))
                    for r in [3.12, 3.27 + j * 0.028]
                ],
                "#fabe7c",
                0.053,
            )
        # Polished red return lane and a large printed slash by the pivot.
        for k, col in [(0, "#682333"), (0.1, "#e65929"), (0.19, "#ffb459")]:
            p.path(
                [
                    (side * (2.31 + k), 11.71),
                    (side * (5.07 + k), 9.76),
                    (side * (5.08 + k), 7.52),
                ],
                col,
                0.086 if not k else 0.057,
            )
        for j in range(4):
            p.contour(
                [
                    (side * x, y + j * 0.356)
                    for x, y in [
                        (5.51, 7.6),
                        (5.87, 7.82),
                        (6.14, 7.61),
                        (6.14, 7.81),
                        (5.87, 8.041),
                        (5.51, 7.81),
                    ]
                ],
                ["#7c3834", "#ae4931", "#df6537", "#ff9f4f"][j],
            )
        p.path(
            [(side * 0.2, 12.95), (side * 1.61, 10.7), (side * 2.29, 10.46)],
            "#fee095",
            0.025,
        )
    p.contour(
        [(0, 10.48), (0.591, 11.33), (0, 12.42), (-0.591, 11.33)],
        "#0d1d36",
        "#eb883b",
        0.046,
    )
    p.contour([(0, 10.63), (0.337, 11.34), (0, 11.12), (-0.337, 11.34)], "#ffad59")
    p.text(0, 11.55, "03", 0.462, "#ffdea7")


def contact_map(models, output):
    """One projected texture: local shadow, clearcoat wear and grain in RGB."""
    rng = np.random.default_rng(701)
    w, h = 896, 1624

    def mark(x, y):
        return round((8 - x) * w / 16), round((y + 14) * h / 29)

    mask = Image.new("L", (w, h))
    m = ImageDraw.Draw(mask)
    shadow = Image.new("L", (w, h))
    sh = ImageDraw.Draw(shadow)
    for o in models:
        if o["field"] != 1:
            continue
        if "circle" in o and o["kind"] in (1010, 1005, 1012):
            x, y, r = o["circle"]
            m.ellipse([mark(x + r, y - r), mark(x - r, y + r)], 255)
            if o["kind"] == 1005:
                sh.ellipse(
                    [
                        mark(x + r + 0.138, y - r - 0.138),
                        mark(x - r - 0.138, y + r + 0.138),
                    ],
                    241,
                )
        if "points" in o and o["kind"] in (1000, 1019, 1006, 1018):
            pts = [mark(x, y) for x, y in o["points"]]
            if len(pts) > 2:
                m.polygon(pts, 237)
            elif o["kind"] != 1018:
                m.line(pts, 202, 5)
    m.rectangle((0, 0, w - 1, h - 1), outline=255, width=9)
    occ = np.zeros((h, w), dtype="f")
    for source, blur, gain in [
        (mask, 2.3, 0.44),
        (mask, 7, 0.46),
        (mask, 17, 0.31),
        (shadow, 5, 0.54),
        (shadow, 14, 0.47),
    ]:
        occ += np.array(source.filter(ImageFilter.GaussianBlur(blur)), dtype="f") * gain
    dust = rng.normal(size=(h, w)).astype("f")
    scratch = Image.new("L", (w, h))
    sc = ImageDraw.Draw(scratch)
    for _ in range(1720):
        x, y = rng.integers(0, [w, h])
        a = rng.uniform(-2, 2)
        length = rng.uniform(1, 11)
        sc.line(
            [(x, y), (x + length * math.sin(a), y + length * math.cos(a))],
            int(rng.integers(12, 103)),
            1,
        )
    first = np.clip(255 - occ, 15, 255)
    second = np.clip(162 + np.asarray(scratch) + dust * 13, 50, 255)
    # Slightly polished high traffic perimeter; do not bake a shadow for the ball.
    for x in (49, 847, 797):
        second -= np.exp(-(((np.arange(w) - x) / 22) ** 2)) * 44
    height = np.clip(128 + dust * 21 - np.asarray(scratch) * 0.68, 0, 255)
    Image.fromarray(np.stack([first, second, height], axis=2).astype("uint8")).save(
        output, lossless=True, method=4
    )
