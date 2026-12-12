"""Deterministic seamless maps and engraving plates. Run with Python + numpy + Pillow."""

from pathlib import Path
import random
from math import pi, cos, sin, sqrt
from PIL import Image, ImageDraw, ImageFont
import numpy as np

OUT = Path(__file__).resolve().parent / "textures"
OUT.mkdir(exist_ok=True)
rng = np.random.default_rng(1564)
rand = random.Random(1564)
T = 2 * pi


def grid(n):
    global N, x, y
    N = n
    y, x = np.mgrid[:n, :n].astype(np.float32) / n


def noise(w, h=None):
    """Periodic bicubic value noise."""
    a = rng.standard_normal((h or w, w)).astype("f")
    b = Image.fromarray(np.pad(a, 2, mode="wrap"))
    return np.array(b.resize((N, N), Image.Resampling.BICUBIC, box=(2, 2, w + 2, (h or w) + 2)))


def fBm(start, levels):
    return sum(noise(start * 2**i) * 0.70**i for i in range(levels))


def tint(base, value, contrast=(1, 1, 1)):
    return np.clip(np.array(base) + value[..., None] * contrast, 1, 254).astype("uint8")


def save(name, im, q=86):
    if not isinstance(im, Image.Image):
        im = Image.fromarray(im)
    im.convert("RGB").save(
        OUT / (name + ".jpg"), quality=q, optimize=True, subsampling=0 if q >= 91 else 2
    )


def normal(name, h, s):
    a, b = [(np.roll(h, 1, i) - np.roll(h, -1, i)) * s for i in (1, 0)]
    z = (1 + a * a + b * b) ** -0.5
    save(name, np.clip(np.dstack((a * z, -b * z, z)) * 127 + 128, 0, 255).astype("uint8"), 83)


def surfaces():
    grid(1024)
    bend = 0.028 * noise(3, 4) + 0.012 * noise(6, 11) + 0.002 * noise(11, 22)
    d = y + bend
    for u, v, w in ((0.42, 0.38, 0.025), (0.71, 0.63, 0.042), (0.14, 0.71, 0.019)):
        r = np.hypot((x - u) * 0.42, y - v)
        d += (y - v) * np.exp(-((r / w) ** 2)) * 1.65
    bands = np.sin(T * 28 * d + noise(5, 8) * 1.8)
    fibres = noise(12, 450) * 6 + noise(45, 700) * 4 + noise(5, 88) * 6
    grains = fibres[(d * N).astype(int) % N, (x * N).astype(int) % N]
    figuring = 13 * noise(4, 9) + 12 * bands + grains - 18 * np.maximum(0, bands) ** 10 + noise(512) * 5
    save("walnut", tint([94, 52, 33], figuring, (1, 0.73, 0.49)), 88)
    grid(512)
    pits = fBm(3, 7)
    scuff = noise(5, 380) * 5 + noise(245) * 4
    verdigris = np.clip((-pits - 1.8) * 0.8, 0, 1)
    a = tint([205, 151, 76], pits * 10 + scuff, (1, 1, 0.8)).astype(float)
    save(
        "ormolu",
        (a * (1 - verdigris[..., None] * 0.64) + verdigris[..., None] * [15, 49, 37]).astype("uint8"),
    )
    rough = np.clip(76 + 22 * verdigris - 6 * pits + scuff * 1.3, 38, 155)
    normal("burnish", noise(5, 399) + noise(256) * 0.14, 0.018)
    save("brush", np.dstack((rough, rough, 237 - verdigris * 59)).astype("uint8"), 83)
    hide = fBm(4, 7) * 7 + noise(510) * 6
    save("calf", tint([153, 102, 69], hide), 81)
    normal("tooling", hide, 0.009)
    grid(1024)
    nap = fBm(6, 8) * 5 + fBm(37, 5) * 3 + noise(640) * 7 + noise(990) * 5
    save("velour", tint([10, 48, 37], nap, (0.67, 1, 0.91)), 85)
    grid(512)
    normal("nap", noise(380) + 0.35 * noise(95), 0.12)
    grid(1024)
    pocks = noise(420)
    stone = 8 * fBm(4, 8) + 5 * fBm(52, 5) + pocks * 4 - 22 * (pocks > 1.8)
    save("travertine", tint([178, 149, 119], stone), 84)
    h = stone * 0.06
    # Dressed ashlar, staggered vertical joints and an uneven chiseled arris.
    s = y * 5 + noise(94) * 0.009
    u = x * 3 + np.floor(s) % 5 * 0.405 + noise(88) * 0.006
    seam = np.minimum(np.minimum(s % 1, 1 - s % 1), 1.5 * np.minimum(u % 1, 1 - u % 1))
    bevel = np.clip((0.037 - seam) * 31, 0, 1)
    a = stone - 49 * bevel + 7 * np.cos(T * (np.floor(u) / 3 + np.floor(s) / 5))
    save("ashlar", tint([155, 128, 105], a), 85)
    normal("chisel", h - 7 * bevel, 0.096)
    grid(512)
    p = fBm(7, 6) * 4 + noise(500) * 4
    veins = 12 * np.exp(-(((x - 0.5) / 0.013) ** 2))
    for i in range(5):
        veins += 9 * np.exp(-(((y - 0.08 - i * 0.157 - 0.66 * abs(x - 0.5)) / 0.012) ** 2))
    save("hedera", tint([40, 77, 28], p + veins + 12 * y, (1, 1, 0.55)))
    save("vellum", tint([206, 166, 110], p + 5 * noise(7, 420)))
    save("beeswax", tint([249, 221, 168], noise(48, 4) * 3 + noise(500) * 2))


def font(size, script=False):
    file = "Apple Chancery.ttf" if script else "Baskerville.ttc"
    for path in ("/System/Library/Fonts/Supplemental/" + file, "DejaVuSerif.ttf"):
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            pass
    return ImageFont.load_default(size)


def circle(d, c, r, col, w=1, fill=None):
    x, y = c
    d.ellipse((x - r, y - r, x + r, y + r), fill, col, w)


def polar(c, a, r):
    return c[0] + r * cos(a), c[1] + r * sin(a)


def orbits(d, c, r, col):
    for k in (1, 0.975, 0.9, 0.785, 0.59, 0.47, 0.22, 0.1):
        circle(d, c, k * r, col, 2 if k in (1, 0.9) else 1)
    for i in range(144):
        a = i * T / 144
        d.line((polar(c, a, r * 0.975), polar(c, a, r * (0.90 if i % 3 == 0 else 0.94))), col, 2)
        if i % 12 == 0:
            d.line((c, polar(c, a, r * 0.9)), col)
    for i in range(12):
        a = i * T / 12 + 0.26
        d.text(
            polar(c, a, r * 0.839),
            ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"][i],
            col,
            font(int(r * 0.065)),
            anchor="mm",
        )
    for i in range(57):
        circle(
            d,
            polar(c, rand.random() * T, rand.uniform(0.15, 0.78) * r),
            rand.choice([1, 2, 3]),
            col,
            1,
            col,
        )
    for i in range(16):
        a = i * T / 16
        d.polygon(
            [
                polar(c, a - 0.12, r * 0.082),
                polar(c, a, r * (0.38 if i % 2 == 0 else 0.21)),
                polar(c, a + 0.12, r * 0.082),
            ],
            col,
        )


def plates():
    grid(1024)
    paper = tint(
        [224, 188, 134], 7 * fBm(4, 7) + noise(500) * 6 - 47 * (abs(2 * x - 1) ** 9 + abs(2 * y - 1) ** 9)
    )
    ink = (83, 47, 24)
    faded = (133, 84, 44)
    im = Image.fromarray(paper).resize((768, 1024))
    d = ImageDraw.Draw(im)
    for k in (32, 38, 54):
        d.rectangle((k, k, 767 - k, 1023 - k), outline=ink, width=2)
    d.text((384, 106), "P H A S E S   L V N Æ", ink, font(42), anchor="mm")
    d.text((384, 164), "Tabula  ·  VIII     /     De cursu et lumine", ink, font(25, True), anchor="mm")
    orbits(d, (384, 496), 311, ink)
    for i in range(8):
        c = polar((384, 496), i * T / 8, 191)
        circle(d, c, 45, ink, 3, (212, 174, 118))
        for k in range(-40, 41):
            r = sqrt(40**2 - k * k)
            a, b = (-r, r * cos(i * T / 8)) if i <= 4 else (-r * cos(i * T / 8), r)
            d.line((c[0] + a, c[1] + k, c[0] + b, c[1] + k), ink)
    for cx in (135, 633):
        for cy in (225, 783):
            orbits(d, (cx, cy), 53, faded)
    for i in range(4):
        d.text(
            (384, 865 + 22 * i),
            [
                "Luna per orbes fertur  ·  inter umbras et lumen",
                "Primum mobile      ☽      Meridianus",
                "I   III   V   VII   IX   XI   XIII   XV   XVII   XIX   XXI   XXIII",
                "Anno  M · D · LXIV",
            ][i],
            ink,
            font(19, True),
            anchor="mm",
        )
    save("luna", im, 91)
    im = Image.fromarray(paper).resize((1024, 768))
    d = ImageDraw.Draw(im)
    for j in range(2):
        cx = j * 512 + 256
        for k in (35, 40):
            d.rectangle((cx - 256 + k, k, cx + 256 - k, 767 - k), outline=faded, width=1)
        d.text((cx, 85), ["Sphæra Cœlestis", "De Stella Polaris"][j], ink, font(36, True), anchor="mm")
        orbits(d, (cx, 283), 149, ink)
        if j == 0:
            for i in (57, 100):
                d.ellipse((cx - i, 133, cx + i, 433), outline=ink, width=2)
            d.ellipse((cx - 147, 238, cx + 147, 328), outline=ink, width=3)
        else:
            for i in range(5):
                d.line(
                    (
                        polar((cx, 283), i * T / 5 - 1.57, 115),
                        polar((cx, 283), (i + 2) * T / 5 - 1.57, 115),
                    ),
                    ink,
                    3,
                )
        for i in range(9):
            s = rand.choice(
                [
                    "lumen",
                    "orbis",
                    "nocte",
                    "universi",
                    "cæli",
                    "luna",
                    "astris",
                    "veneris",
                    "sub",
                    "aura",
                    "in",
                    "signum",
                ]
            )
            while d.textlength(s, font=font(18, True)) < 310:
                s += " " + rand.choice(
                    [
                        "lumen",
                        "orbis",
                        "nocte",
                        "universi",
                        "cæli",
                        "luna",
                        "astris",
                        "veneris",
                        "sub",
                        "aura",
                        "in",
                        "signum",
                    ]
                )
            d.text((cx - 181, 457 + i * 24 + rand.uniform(-1, 1)), s, ink, font(18, True))
        d.text((cx, 699), ["XXVII", "XXVIII"][j], ink, font(17), anchor="mm")
    save("codex", im, 88)
    grid(512)
    im = Image.fromarray(tint([128, 66, 36], 9 * fBm(6, 7) + noise(510) * 5))
    d = ImageDraw.Draw(im)
    for k in range(4):
        cx = 64 + k * 128
        gold = (225, 169, 81)
        for i in [19, 28, 91, 105, 209, 223, 398, 412, 477, 486]:
            d.line((cx - 59, i + 4, cx + 59, i + 4), ink, 6)
            d.line((cx - 59, i, cx + 59, i), gold, 3)
        for h in (64, 307, 450):
            for r in (11, 14, 21):
                circle(d, (cx, h), r, gold, 1)
            for a in range(8):
                d.line(((cx, h), polar((cx, h), a * T / 8, 29 if a % 2 == 0 else 13)), gold, 2)
        d.rectangle((cx - 52, 122, cx + 52, 191), fill=(62, 32, 22), outline=gold, width=2)
        d.text(
            (cx, 147), ["L V N A", "O R B I S", "S O L", "S T E L L A"][k], gold, font(15), anchor="mm"
        )
        d.text((cx, 171), ["I", "III", "VI", "XII"][k], gold, font(14), anchor="mm")
    save("spines", im, 90)


def engravings():
    # Scuffed surround of each drawer, punched corners and inset gold thread.
    grid(768)
    grain = np.array(Image.open(OUT / "walnut.jpg").resize((768, 768))).astype(float)
    depth = np.minimum(np.minimum(x, 1 - x) * 1.46, np.minimum(y, 1 - y))
    worn = np.exp(-(((depth - 0.047) / 0.029) ** 2))
    stain = 0.65 + 0.23 * fBm(3, 5) * 0.27 + noise(481) * 0.075 + 0.15 * x
    patina = worn * (12 + 13 * fBm(9, 6)) + (noise(530) > 1.87) * 29
    grain = grain * stain[..., None] + patina[..., None] * [1, 0.79, 0.53]
    im = Image.fromarray(np.clip(grain, 2, 255).astype("uint8")).resize((768, 512))
    d = ImageDraw.Draw(im)
    for k in (13, 19, 28):
        d.rounded_rectangle(
            (k, k, 767 - k, 511 - k),
            radius=24,
            outline=(121, 82, 43) if k != 19 else (46, 23, 11),
            width=2,
        )
    for x0, y0 in ((35, 35), (35, 477), (733, 35), (733, 477)):
        dx, dy = (1 if x0 < 370 else -1), (1 if y0 < 240 else -1)
        for j in range(2):
            for n, c in enumerate([(181, 131, 67), (114, 64, 25)]):
                pts = []
                for k in range(97):
                    t = k / 96
                    a = t * 10
                    r = 27 * (1 - t)
                    u, v = (36 + r * sin(a), 26 - r * cos(a))
                    if j:
                        u, v = v, u
                    pts.append((x0 + dx * u, y0 + dy * v + n * 2))
                d.line(pts, c, 2)
        for k in (4, 8, 13):
            circle(d, (x0 + dx * 14, y0 + dy * 14), k, (170, 119, 65))
        for j in range(7):
            for k in (0, 1):
                t = 66 + j * 11
                u, v = (6, t) if k else (t, 6)
                circle(d, (x0 + dx * u, y0 + dy * v), 4 - j * 0.46, (157, 103, 48), 1)
    save("cassone", im, 89)
    grid(512)
    terrain = fBm(5, 7)
    terrain += np.maximum(0, noise(6, 5)) * 2
    value = terrain * 10 + noise(400) * 5 - 24 * np.hypot(x - 0.5, y - 0.5)
    save("selenite", tint([178, 195, 225], value), 83)


def heavens():
    grid(1024)
    h = y**2
    sky = (
        np.array([12, 19, 49])
        + h[..., None] * [76, 83, 97]
        + (noise(5, 9) * 6 + noise(16, 44) * 4 + noise(44, 98) * 2)[..., None]
    )
    im = Image.fromarray(np.clip(sky, 0, 255).astype("uint8"))
    d = ImageDraw.Draw(im)
    for i in range(1810):
        c = (rand.randrange(1024), rand.randrange(920))
        r = rand.choices([0.32, 0.51, 1.02], [0.71, 0.26, 0.03])[0]
        a = rand.randrange(67, 183)
        circle(d, c, r, (a, a, min(255, a + 31)), 1, (a, a, a))
        if i % 157 == 0:
            for j in range(4):
                d.line((c, polar(c, j * T / 4, 5)), (149, 164, 194))
    for k in range(3):
        for i in range(1024):
            high = 850 + 38 * k + sin(i * 0.019 - k) * 35 + cos(i * 0.039) * 9 - rand.randrange(16)
            d.line((i, high, i, 1024), (35 - k * 8, 45 - 9 * k, 71 - 12 * k))
            if k == 1 and i % 11 == 0 and rand.random() < 0.46:
                d.rectangle((i, high - 22, i + 15, high + 20), (31, 33, 54))
                d.polygon(
                    [(i - 2, high - 22), (i + 8, high - rand.randrange(24, 45)), (i + 17, high - 22)],
                    (22, 28, 48),
                )
                for j in range(3):
                    d.rectangle((i + 3 + j * 4, high - 15, i + 4 + j * 4, high - 12), (199, 134, 74))
    save("vesper", im, 88)


if __name__ == "__main__":
    surfaces()
    plates()
    engravings()
    heavens()
