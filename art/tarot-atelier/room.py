import math
import random
from math import cos, pi, sin, sqrt, tau
from craft import Mesh, O, T, V, X, Y, Z, brass, dark, ebony, gold, stone, wood, wood2

R = 3.85
A = R * math.tan(pi / 8)


def clipping(poly, axis, value, n):
    out = []
    for a, b in zip(poly, poly[1:] + poly[:1]):
        d, e = n * (a[axis] - value), n * (b[axis] - value)
        if d >= 0:
            out.append(a)
        if d * e < 0:
            out.append(a.lerp(b, d / (d - e)))
    return out


def floor(b):
    boundary = [
        V((R * cos(j * pi / 4) - A * sin(j * pi / 4), 0, R * sin(j * pi / 4) + A * cos(j * pi / 4)))
        for j in reversed(range(8))
    ]
    b.face(ebony, [(x, -0.003, z) for x, _, z in boundary])
    for k in range(-24, 24):
        z = k * 0.174
        s = (k % 3) * 0.59
        for j in range(-3, 3):
            x = s + j * 1.77
            p = boundary
            for i, start, w in [(0, x, 1.77), (2, z, 0.174)]:
                p = clipping(p, i, start + 0.001, 1)
                p = clipping(p, i, start + w - 0.001, -1)
            if len(p) >= 3:
                v = random.random()
                b.face(
                    random.choice([wood, dark, dark]),
                    p,
                    [((a - x) / 1.78, v + (c - z) * 0.75) for a, y, c in p],
                )
    for r, w in [(2.08, 0.01), (2.15, 0.022), (2.186, 0.007)]:
        b.ring(brass, (0, 0, 0), r, w, 0.0015, 112)
    for i in range(32):
        with b.space(Y(i * tau / 32)):
            for s in (-1, 1):
                a = 2.08 if s < 0 else 2.187
                d = 0.493 if i % 8 == 0 else 0.273 if i % 4 == 0 else 0.058
                b.face(brass, [(a, 0.001, s * 0.036), (a + s * d, 0.001, 0), (a, 0.001, -s * 0.036)])


def ivy(b, start, length, spread, count):
    x, y, z = start
    path = [
        (
            x + spread * sin(i * 0.81) + 0.025 * sin(i * 1.98),
            y - length * i / count,
            z + 0.014 * cos(i * 0.72),
        )
        for i in range(count + 1)
    ]
    b.tube("Niello", path, [0.009 - 0.006 * i / count for i in range(count + 1)], 5)
    for i, p in enumerate(path[:-1]):
        s = (-1) ** i
        l = random.uniform(0.073, 0.148) * (1 - 0.52 * i / count)
        with b.space(
            T(p) @ Y(random.uniform(-0.81, 0.76)) @ Z(s * random.uniform(0.38, 1.17)) @ X(-0.34)
        ):
            border = [
                (0, 0),
                (-0.52, 0.16),
                (-0.38, -0.205),
                (-0.6, -0.31),
                (-0.24, -0.5),
                (0, -1),
                (0.23, -0.5),
                (0.6, -0.32),
                (0.38, -0.21),
                (0.52, 0.16),
            ]
            for (x1, y1), (x2, y2) in zip(border, border[1:] + border[:1]):
                b.face(
                    "Ivy",
                    [
                        (0, -0.35 * l, 0.21 * l),
                        (x1 * l, y1 * l, -0.25 * y1 * l),
                        (x2 * l, y2 * l, -0.25 * y2 * l),
                    ],
                    [
                        (0.5, 0.51),
                        (0.5 + x1 * 0.81, 0.13 - y1 * 0.86),
                        (0.5 + x2 * 0.81, 0.13 - y2 * 0.86),
                    ],
                )


def wall(b, x1, x2, y1, y2):
    f = [(x1, y1, 0), (x2, y1, 0), (x2, y2, 0), (x1, y2, 0)]
    b.face("Masonry", f, [((x + 1.53) / 2.76, y / 2.23) for x, y, z in f])


def lancet(b, c, w, west):
    rise = 1.056
    spring = 2.74
    face = R - 2.35 * sqrt(2)

    def apex(x):
        return spring + rise * sqrt(max(0, 1 - (0.29 + abs(x) * 0.71 / w) ** 2)) / sqrt(1 - 0.29**2)

    wall(b, -A, c - w, 0, 4.2)
    wall(b, c + w, A, 0, 4.2)
    wall(b, c - w, c + w, 0, 1.15)
    path = [(-w * cos(pi * i / 32), apex(-w * cos(pi * i / 32))) for i in range(33)]
    with b.space(T((c, 0, 0))):
        for (x, y), (u, v) in zip(path, path[1:]):
            f = [(x, y, 0), (u, v, 0), (u, 4.2, 0), (x, 4.2, 0)]
            b.face("Masonry", f, [((a + c + 1.53) / 2.76, h / 2.23) for a, h, z in f])
            b.face(stone, [(x, y, 0), (u, v, 0), (u, v, face), (x, y, face)])
        for s in (-1, 1):
            b.box(stone, (s * (w + 0.083), 1.948, face / 2), (0.166, 1.605, face + 0.013), 0.006)
            for j in range(5):
                b.box(
                    stone,
                    (s * (w + 0.086), 1.309 + j * 0.318, face + 0.026),
                    (0.189, 0.316, 0.135),
                    0.008,
                )
            b.box(stone, (s * (w + 0.078), 2.739, face + 0.045), (0.245, 0.105, 0.201), 0.012)
            b.box(stone, (s * (w + 0.078), 2.658, face + 0.045), (0.214, 0.051, 0.169), 0.006)
            b.cyl(stone, (s * (w + 0.028), 1.196, face + 0.084), 0.042, 1.451, 12)
        b.box(stone, (0, 1.168, face / 2), (w * 2 + 0.422, 0.102, face + 0.31), 0.015)
        b.box(stone, (0, 1.098, face / 2), (w * 2 + 0.344, 0.071, face + 0.198), 0.009)
        b.box(stone, (0, 0.521, 0.19), (w * 2 + 0.251, 1.042, 0.38))
        b.box(stone, (0, 1.044, 0.241), (w * 2 + 0.302, 0.054, 0.516), 0.008)
        for s in (-1, 1):
            b.frame(stone, (s * 0.52 * w, 0.575, 0.394), w * 0.877, 0.767, 0.028, 0.038)
            b.frame("Niello", (s * 0.52 * w, 0.575, 0.411), w * 0.807, 0.709, 0.006, 0.006)
        for k in range(16):
            a, d = path[k * 2], path[k * 2 + 2]

            def outer(p):
                x, y = p
                return (x * (1 + 0.18 / w), y + 0.196 * (y - spring) / rise)

            f = [a, d, outer(d), outer(a)]
            center = sum((V(p) for p in f), V((0, 0))) / 4
            f = [V(p).lerp(center, 0.019) for p in f]
            b.loft(stone, [[(x, y, z) for x, y in f] for z in [-0.012, face + 0.076]])
        for a, d, r, mat in [
            (0, 0.088, 0.032, stone),
            (0.13, 0.091, 0.021, stone),
            (0, -0.015, 0.028, "Lead"),
        ]:
            b.tube(mat, [(x * (1 + a / w), y + a * (y - spring), face + d) for x, y in path], r, 8)
        for i in [-1, -0.34, 0.34, 1]:
            b.box("Lead", (i * w, 1.995, face), (0.042, 1.56, 0.049), 0.004)
        for h in [1.245, 1.893, 2.538]:
            b.box("Lead", (0, h, face), (2 * w, 0.041, 0.051), 0.004)
        for j in [-1, 0, 1]:
            b.tube(
                "Lead",
                [
                    (
                        w * (j * 0.66 - 0.333 * cos(pi * i / 12)),
                        spring + (0.542 if j == 0 else 0.314) * sin(pi * i / 12),
                        face,
                    )
                    for i in range(13)
                ],
                0.025,
                7,
            )
        for s in [-1, 1]:
            b.tube(
                "Lead",
                [
                    (s * w * 0.337, 2.74, face),
                    (s * w * 0.281, 3.084, face),
                    (s * w * 0.41, 3.348, face),
                    (s * w * 0.589, apex(w * 0.589), face),
                ],
                0.024,
                8,
            )
        with b.space(T((0, 3.48, face)) @ X(pi / 2)):
            b.ring("Lead", (0, -0.02, 0), 0.194, 0.037, 0.04, 28)
        if west:
            for j, l in enumerate([1.11, 1.94, 0.9, 0.743]):
                ivy(b, (-w - 0.1 + 0.074 * j, 3.157 + 0.05 * j, face + 0.151 + 0.029 * j), l, 0.066, 14)
            ivy(b, (w + 0.092, 2.84, face + 0.153), 0.574, 0.047, 8)


def pedestal(b, x, z, w):
    with b.space(T((x, 0, z))):
        for y, h, k in [
            (0, 0.073, 1),
            (0.073, 0.059, 0.957),
            (0.132, 0.058, 0.866),
            (0.19, 0.582, 0.78),
            (0.772, 0.062, 0.84),
            (0.834, 0.041, 0.9),
            (0.875, 0.029, 0.952),
            (0.904, 0.076, 1),
        ]:
            b.box(stone, (0, y + h / 2, 0), (k * w, h, k * w), min(h * 0.25, 0.012))
        for j in range(4):
            with b.space(Y(j * pi / 2)):
                b.frame(stone, (0, 0.486, 0.393 * w), 0.573 * w, 0.49, 0.018, 0.027)
                b.frame("Niello", (0, 0.486, 0.402 * w), 0.59 * w, 0.5, 0.002, 0.003)
                b.star(brass, (0, 0.493, 0.391 * w), 0.087, 8, 0.25, 0.012)
                for s in [-1, 1]:
                    b.cyl(stone, (s * w * 0.336, 0.191, 0.376 * w), 0.023, 0.58, 8)


def room():
    b = Mesh("Observatory")
    floor(b)
    for j in range(8):
        with b.space(Y(j * pi / 4) @ T((0, 0, -R))):
            if j == 1:
                lancet(b, 0, 0.863, True)
            elif j == 7:
                lancet(b, 0, 0.643, False)
                with b.space(T((-1.139, 2.418, 0.49))):
                    b.box(stone, (0, 0, -0.245), (0.551, 1.204, 0.49), 0.013)
                    b.box(dark, O, (0.576, 0.917, 0.086), 0.014)
                    b.art("Chart", (0, 0, 0.044), 0.533, 0.861)
                    b.frame(brass, (0, 0, 0.05), 0.552, 0.886, 0.019, 0.016)
                    for y in [-0.446, 0.446]:
                        b.tube(wood, [(-0.305, y, 0.051), (0.305, y, 0.051)], 0.019, 12)
            else:
                wall(b, -A, A, 0, 4.2)
            b.box(dark, (0, 0.547, 0.038), (2 * A, 1.09, 0.074))
            for y, d, h, mat in [
                (0.06, 0.156, 0.12, wood),
                (0.145, 0.111, 0.054, wood2),
                (1.018, 0.102, 0.06, wood),
                (1.068, 0.13, 0.053, dark),
                (1.124, 0.152, 0.052, wood2),
                (1.087, 0.145, 0.009, brass),
                (3.983, 0.113, 0.081, stone),
                (4.072, 0.186, 0.101, stone),
                (4.159, 0.237, 0.08, stone),
            ]:
                b.box(mat, (0, y, d / 2), (2 * A, h, d), 0.008)
            for k in range(5):
                x = (k - 2) * 0.58
                b.box(wood, (x, 0.582, 0.078), (0.506, 0.744, 0.042), 0.009)
                b.frame(wood2, (x, 0.582, 0.102), 0.448, 0.672, 0.016, 0.016)
            b.box(stone, (A - 0.085, 2.077, 0.085), (0.212, 4.154, 0.211), 0.014)
            b.cyl(stone, (A - 0.162, 0.179, 0.159), 0.128, 3.659, 14)
            for y, r, h in [
                (0, 0.182, 0.165),
                (0.165, 0.156, 0.092),
                (1.097, 0.155, 0.082),
                (3.742, 0.144, 0.078),
                (3.82, 0.178, 0.116),
                (3.936, 0.204, 0.122),
            ]:
                b.cyl(stone, (A - 0.162, y, 0.159), r, h, 14)
            for k in range(8):
                # The vault is closed with inward (downward) faces.
                def vault(t, s):
                    return (s * A * (1 - t * 0.853), 4.19 + 0.242 * sin(t * pi * 0.74), R * 0.853 * t)

                b.face(
                    dark,
                    [vault(k / 8, -1), vault((k + 1) / 8, -1), vault((k + 1) / 8, 1), vault(k / 8, 1)][
                        ::-1
                    ],
                )
            b.tube(wood2, [vault(k / 12, 1) for k in range(13)], 0.086, 9)
    b.ring(brass, (0, 4.312, 0), 0.58, 0.113, 0.112, 64)
    b.ring(gold, (0, 4.305, 0), 0.57, 0.071, 0.018, 64)
    b.cyl("Night", (0, 4.399, 0), 0.542, 0.011, 48)
    pedestal(b, -2.05, -1.85, 0.86)
    pedestal(b, 2.05, -1.95, 0.78)
    b.tube(
        "Niello",
        [
            (-2.455, 0.987, -1.724),
            (-2.429, 0.992, -1.442),
            (-2.326, 0.977, -1.397),
            (-2.22, 0.968, -1.399),
        ],
        0.007,
        5,
    )
    for j, length in enumerate([0.52, 0.233, 0.37]):
        ivy(b, (-2.431 + j * 0.098, 0.974, -1.399), length, 0.038, 8 - j)
    for j in range(4):
        ivy(
            b,
            (0.767 + 0.089 * j, 2.301, -2.903 + 0.022 * j),
            [0.23, 0.342, 0.475, 0.271][j],
            0.043,
            7 + j * 2,
        )
        b.tube(
            "Niello",
            [
                (0.743, 2.334, -3.016),
                (0.767 + 0.089 * j, 2.318, -2.974),
                (0.767 + 0.089 * j, 2.301, -2.903 + 0.022 * j),
            ],
            0.008,
            5,
        )
    b.finish()
    b = Mesh("Vesper_Sky")
    for i in range(48):
        a, c = (i / 48 - 0.5) * pi, ((i + 1) / 48 - 0.5) * pi
        f = [(5.68 * sin(t), h, -5.68 * cos(t)) for t, h in [(a, 0.3), (c, 0.3), (c, 5.6), (a, 5.6)]]
        b.face("Night", f, [(i / 24, 0), ((i + 1) / 24, 0), ((i + 1) / 24, 1), (i / 24, 1)])
    with b.space(T((-3.342, 2.56, -4.374)) @ Y(0.449) @ X(0.192)):
        for j in range(56):
            a, c = j * tau / 56, (j + 1) * tau / 56
            b.face(
                "Luna",
                [(0, 0, 0), (0.213 * cos(a), 0.213 * sin(a), 0), (0.213 * cos(c), 0.213 * sin(c), 0)],
                [
                    (0.5, 0.5),
                    (0.5 + 0.5 * cos(a), 0.5 + 0.5 * sin(a)),
                    (0.5 + 0.5 * cos(c), 0.5 + 0.5 * sin(c)),
                ],
            )
    b.finish()
