import math
from math import cos, pi, radians, sin, sqrt, tau
from zodiac import engrave
from craft import (
    Mesh,
    O,
    T,
    V,
    X,
    Y,
    Z,
    brass,
    candle,
    dark,
    dish,
    ebony,
    gem,
    gold,
    leather,
    paper,
    wood,
)


def stack(b):
    for i, mat in enumerate((leather, "Oxide", "Russet")):
        with b.space(T((-0.34, 0.024 + 0.048 * i, 0.16)) @ Y([0.03, -0.085, 0.052][i])):
            w = 0.176 - 0.011 * i
            b.box(paper, (0, 0, -0.005), (w - 0.008, 0.04, 0.214))
            for s in (-1, 1):
                b.box(mat, (0, 0.021 * s, 0), (w, 0.006, 0.229), 0.0016)
            with b.space(T((0, 0, 0.105)) @ Z(-pi / 2)):
                b.turn(mat, (0, -w / 2, 0), [(0, 0.021), (w, 0.021)], 12)
                for t in (-0.407, -0.35, 0.35, 0.407):
                    b.cyl(gold, (0, t * w, 0), 0.0225, 0.003, 12)
            b.box(mat, (0, 0, 0.124), (0.093, 0.029, 0.004))
            b.frame(brass, (0, 0, 0.126), 0.085, 0.026, 0.001, 0.0015)
            with b.space(T((0, 0, 0.127))):
                b.star(gold, O, 0.011)
    candle(b, (-0.337, 0.144, 0.193), 0.155, "Armillary", 14)


def armillary():
    b = Mesh("Armillary_Cradle")
    b.turn(
        brass,
        O,
        [
            (0, 0.205),
            (0.013, 0.211),
            (0.02, 0.207),
            (0.028, 0.183),
            (0.038, 0.183),
            (0.047, 0.142),
            (0.054, 0.139),
            (0.059, 0.105),
            (0.071, 0.081),
            (0.097, 0.055),
            (0.109, 0.056),
            (0.12, 0.039),
        ],
        36,
    )
    b.turn(gold, O, [(0.02, 0.207), (0.024, 0.204), (0.025, 0.192)], 40, False)
    b.turn(
        brass,
        O,
        [
            (0.042, 0.167),
            (0.048, 0.159),
            (0.049, 0.145),
            (0.055, 0.139),
            (0.056, 0.109),
            (0.068, 0.094),
            (0.081, 0.074),
            (0.088, 0.078),
            (0.092, 0.064),
        ],
        40,
        False,
    )
    for i in range(24):
        with b.space(Y(i * tau / 24) @ T((0.125, 0.057, 0)) @ X(-pi / 2)):
            b.star(gold, O, 0.014 if i % 3 == 0 else 0.008, 4, 0.33, 0.0025)
    b.turn(gold, O, [(0.09, 0.079), (0.096, 0.075), (0.096, 0.055)], 36, False)
    p = (0, 0.56, 0)
    arc = [
        (0.446 * cos(a), 0.56 + 0.446 * sin(a), 0)
        for a in [-pi - 0.06 + (pi + 0.12) * i / 44 for i in range(45)]
    ]
    b.tube(brass, arc, 0.012, 8)
    for s in (-1, 1):
        b.ball(gold, (s * 0.446, 0.585, 0), 0.019, 10, 5)
        b.tube(brass, [(s * 0.417, 0.56, 0), (s * 0.449, 0.56, 0)], 0.009, 10)
    stack(b)
    b.finish()
    for name, r, rot, w in [
        ("Outer", 0.42, X(1.283), 0.045),
        ("Mid", 0.35, Z(-0.23) @ X(0.21), 0.036),
        ("Inner", 0.27, Y(-0.94) @ X(1.13), 0.031),
    ]:
        b = Mesh("Armillary_Ring" + name, p)
        with b.space(T(p) @ rot):
            b.ring(brass, (0, -w / 2, 0), r, 0.013, w, 64)
            for j in range(96):
                with b.space(Y(j * tau / 96)):
                    l = 0.010 if j % 4 == 0 else 0.005
                    for side in (-1, 1):
                        y = side * (w / 2 + 0.00012)
                        f = [
                            (r - 0.005, y, 0.0015),
                            (r - 0.005 + l, y, 0.0015),
                            (r - 0.005 + l, y, -0.0015),
                            (r - 0.005, y, -0.0015),
                        ]
                        b.face("Niello", f if side > 0 else f[::-1])
            for s in [-1, 1]:
                # Only the exposed half of the rolled rim is needed.
                y = s * w * 0.44
                b.turn(
                    gold,
                    O,
                    [
                        (y - 0.002, r + 0.006),
                        (y - 0.001, r + 0.008),
                        (y + 0.001, r + 0.008),
                        (y + 0.002, r + 0.006),
                    ],
                    64,
                    False,
                )
            for i in range(120):
                with b.space(Y(i * tau / 120)):
                    x = r + 0.0068
                    h = w * (0.31 if i % 5 == 0 else 0.17)
                    if i % 10 == 0:
                        with b.space(T((x, 0, 0)) @ Y(pi / 2)):
                            engrave(b, i // 10, "Niello", w * 0.34, 0.0007, 0.107)
                    elif i % 10 not in (1, 9):
                        for side in (-1, 1):
                            y = w * 0.39 * side
                            pts = [(x, y, 0.0016), (x, y - h * side, 0), (x, y, -0.0016)]
                            b.face("Niello", pts if side == 1 else pts[::-1])
        b.finish()
    b = Mesh("Armillary_Core", p)
    b.ball(brass, p, 0.075, 24, 14)
    with b.space(T(p) @ Z(0.245)):
        b.cyl(gold, (0, -0.414, 0), 0.006, 0.863, 12)
        for s in (-1, 1):
            b.cyl(brass, (0, s * 0.413 - 0.009, 0), 0.016, 0.018, 12)
        b.turn(
            brass,
            (0, 0.431, 0),
            [(0, 0.018), (0.017, 0.011), (0.024, 0.019), (0.032, 0.017), (0.062, 0.002)],
            12,
        )
        for r in (0.166, 0.218):
            b.ring(gold, (0, 0, 0), r, 0.005, 0.006, 48)
        b.tube(brass, [(-0.218, 0, 0), (0.218, 0, 0)], 0.003, 8)
        for side in [-1, 1]:
            b.ball(gold, (side * 0.218, 0, 0), 0.008, 10, 5)
        for h in [-0.039, 0, 0.039]:
            b.ring(gold, (0, h, 0), sqrt(0.075**2 - h**2), 0.0016, 0.002, 36)
    b.finish()


def chain(b, p, q, count):
    a = V(p)
    v = V(q) - a
    # Alternating closed oval links. Their major axes overlap by one wire
    # diameter, so daylight shows through each link instead of a solid core.
    u = v.normalized().cross(V((0, 0, 1))).normalized()
    w = v.normalized().cross(u)
    for i in range(count):
        m = a + v * ((i + 0.5) / count)
        t = (u if i % 2 else w) * 0.0046
        path = [m + t * sin(j * tau / 8) + v * (0.609 * cos(j * tau / 8) / count) for j in range(9)]
        b.tube(brass if i % 2 == 0 else gold, path, 0.00123, 3, False)


def scale():
    b = Mesh("Scale_Standard")
    b.turn(
        brass,
        (0, 0, -0.05),
        [
            (0, 0.148),
            (0.009, 0.154),
            (0.015, 0.148),
            (0.022, 0.126),
            (0.03, 0.127),
            (0.039, 0.096),
            (0.045, 0.079),
            (0.066, 0.052),
            (0.083, 0.041),
            (0.097, 0.042),
            (0.105, 0.029),
            (0.128, 0.041),
            (0.145, 0.034),
            (0.168, 0.018),
            (0.513, 0.014),
            (0.536, 0.021),
            (0.544, 0.024),
            (0.559, 0.018),
            (0.58, 0.026),
            (0.61, 0.024),
            (0.653, 0.022),
            (0.671, 0.029),
            (0.68, 0.016),
            (0.702, 0.013),
            (0.712, 0.024),
            (0.73, 0.015),
            (0.768, 0.001),
        ],
        28,
        vertical=True,
    )
    for y, r in [(0.024, 0.13), (0.096, 0.046), (0.166, 0.023), (0.522, 0.02), (0.667, 0.031)]:
        b.cyl(gold, (0, y, -0.05), r, 0.004, 24)
    # The two inlays share the existing scale atlas and the standard pivot.
    for kind, profile in [
        (
            "PedestalWood",
            [(0, 0.152), (0.006, 0.165), (0.012, 0.168), (0.021, 0.165), (0.028, 0.151), (0.029, 0.136)],
        ),
        (
            "PedestalMarble",
            [(0.029, 0.145), (0.033, 0.148), (0.045, 0.143), (0.049, 0.136), (0.05, 0.115)],
        ),
    ]:
        b.turn(kind, (0, 0, -0.05), profile, 36, False)
    b.turn(brass, (0, 0, -0.05), [(0.05, 0.116), (0.053, 0.091), (0.053, 0.067)], 36, False)
    b.turn(gold, (0, 0, -0.05), [(0.028, 0.154), (0.032, 0.153), (0.034, 0.146)], 36, False)
    for i in range(24):
        with b.space(T((0, 0, -0.05)) @ Y(tau * i / 24) @ T((0.166, 0.016, 0)) @ Y(pi / 2)):
            b.star(gold, O, 0.008, 4, 0.45, 0.002)
    for i in range(10):
        with b.space(T((0, 0, -0.05)) @ Y(tau * i / 10)):
            b.tube(gold, [(0.017, 0.168, 0), (0.013, 0.519, 0)], 0.002, 6)
    b.tube(brass, [(0, 0.62, -0.063), (0, 0.62, 0.024)], 0.013, 16)
    b.finish()
    b = Mesh("Scale_Beam", (0, 0.62, 0))
    for s in (-1, 1):
        path = [
            (s * x, 0.62 + y, 0)
            for x, y in [
                (0, 0),
                (0.047, 0.005),
                (0.085, 0.022),
                (0.12, 0.026),
                (0.16, 0.017),
                (0.196, 0.003),
                (0.222, -0.001),
                (0.26, 0),
                (0.283, 0.011),
            ]
        ]
        b.tube(brass, path, [0.022, 0.014, 0.01, 0.011, 0.009, 0.008, 0.008, 0.01, 0.007], 12)
        b.tube(gold, [(x, y + 0.006, 0.006) for x, y, z in path], 0.002, 6)
        b.ball(gold, (s * 0.282, 0.633, 0), 0.008, 10, 6)
        with b.space(T((s * 0.26, 0.62, 0)) @ X(pi / 2)):
            b.ring(brass, (0, -0.004, 0), 0.014, 0.006, 0.008, 16)
    b.ball(brass, (0, 0.62, 0.019), 0.027, 20, 10, scale=(1, 1, 0.54))
    b.star(gold, (0, 0.62, 0.033), 0.02, 8, 0.32, 0.004)
    beam = b.finish()
    for s, name in [(-1, "Left"), (1, "Right")]:
        x = s * 0.26
        b = Mesh("Scale_Pan" + name, (x, 0.62, 0))
        dish(b, (x, 0.32, 0), 0.103, 28)
        for i in range(3):
            a = i * tau / 3 + 0.4
            chain(b, (x, 0.609, 0), (x + 0.098 * cos(a), 0.345, 0.098 * sin(a)), 16)
            b.ball(gold, (x + 0.098 * cos(a), 0.346, 0.098 * sin(a)), 0.0055, 6, 3)
        b.ball(gold, (x, 0.607, 0), 0.007, 8, 5)
        b.finish(beam)
    b = Mesh("Scale_Pendulum", (0, 0.59, 0))
    chain(b, (0, 0.59, 0), (0, 0.442, 0), 9)
    gem(b, (0, 0.28, 0), 0.164, 0.042)
    b.ball(gold, (0, 0.59, 0), 0.009, 10, 6)
    b.finish(angle=26)


def lectern():
    b = Mesh("Lectern")
    for s in (-1, 1):
        x = s * 0.243
        b.box(dark, (x, 0.039, 0), (0.126, 0.078, 0.505), 0.018)
        b.turn(
            wood,
            (x, 0.069, 0),
            [
                (0, 0.073),
                (0.029, 0.075),
                (0.048, 0.064),
                (0.057, 0.053),
                (0.106, 0.056),
                (0.15, 0.036),
                (0.17, 0.054),
                (0.198, 0.05),
                (0.229, 0.036),
                (0.52, 0.034),
                (0.547, 0.044),
                (0.558, 0.043),
                (0.59, 0.03),
                (0.62, 0.043),
                (0.647, 0.053),
                (0.668, 0.042),
                (0.687, 0.054),
                (0.707, 0.068),
                (0.748, 0.07),
            ],
            24,
            vertical=True,
        )
        for y, r in [(0.134, 0.056), (0.276, 0.05), (0.621, 0.047), (0.771, 0.064)]:
            b.cyl(brass, (x, y, 0), r, 0.012, 24)
        b.box(wood, (x, 0.819, 0), (0.109, 0.083, 0.111), 0.007)
    b.tube(wood, [(-0.243, 0.226, 0), (0.243, 0.226, 0)], 0.039, 16)
    b.tube(brass, [(-0.243, 0.797, 0), (0.243, 0.797, 0)], 0.023, 18)
    tilt = radians(26)
    pose = T((0, 1.05 - 0.29 * sin(tilt), 0)) @ X(tilt)
    with b.space(pose):
        b.box(wood, (0, -0.039, 0), (0.88, 0.078, 0.58), 0.014)
        b.box(dark, (0, -0.006, 0), (0.822, 0.015, 0.538), 0.005)
        b.box(brass, (0, 0.013, 0.246), (0.785, 0.043, 0.022), 0.005)
        for s in (-1, 1):
            for t in (-1, 1):
                b.box(brass, (s * 0.38, 0.003, t * 0.257), (0.092, 0.009, 0.027), 0.003)
                b.box(brass, (s * 0.412, 0.003, t * 0.215), (0.027, 0.009, 0.071), 0.003)
                b.ball(gold, (s * 0.41, 0.008, t * 0.251), 0.007, 10, 5)
    b.tube(
        brass,
        [
            (-0.36, 0.876, -0.036),
            (-0.449, 0.88, -0.036),
            (-0.484, 0.915, -0.036),
            (-0.484, 0.976, -0.036),
        ],
        0.013,
        10,
    )
    candle(b, (-0.484, 0.976, -0.036), 0.25, "Lectern")
    b.tube(brass, [(0.39, 0.813, 0.126), (0.456, 0.82, 0.126), (0.47, 0.85, 0.126)], 0.012, 10)
    # Octagonal ink pot, gilt ferrule and a feather curved back over the
    # right-hand margin. Keep the tip clear of the journal's overlay.
    ink = (0.47, 0.85, 0.126)
    b.turn(brass, ink, [(0, 0.041), (0.009, 0.053), (0.016, 0.053), (0.017, 0.045)], 8)
    b.turn(ebony, ink, [(0.013, 0.047), (0.039, 0.052), (0.065, 0.038), (0.07, 0.029)], 8)
    b.turn(
        brass,
        ink,
        [(0.063, 0.042), (0.071, 0.032), (0.079, 0.035), (0.084, 0.031), (0.084, 0.021), (0.074, 0.021)],
        8,
        False,
    )
    b.cyl(ebony, (0.47, 0.924, 0.126), 0.022, 0.002, 12)
    for i in range(8):
        with b.space(T(ink) @ Y(i * tau / 8) @ T((0.05, 0.04, 0)) @ Y(pi / 2)):
            b.star(gold, O, 0.016, 4, 0.42, 0.003)
    with b.space(T((0.47, 0.925, 0.126)) @ Z(0.37) @ X(-0.44)):

        def shaft(u):
            return (0.021 * sin(pi * u), 0.061 + 0.234 * u, -0.025 * u * u)

        b.tube(
            gold,
            [O] + [shaft(j / 8) for j in range(9)],
            [0.0032, 0.0032, 0.003, 0.0028, 0.0026, 0.0025, 0.0023, 0.002, 0.0015, 0.0008],
            6,
        )
        for i in range(25):
            u = i / 25
            width = 0.031 * sin(pi * (u + 0.016)) ** 0.66
            for side in (-1, 1):
                cut = 0.64 if (i + side * 3) % 8 == 0 else 1

                def vane(v, scale):
                    x, h, z = shaft(v)
                    f = side * scale * width * (1.17 if side == 1 else 0.82)
                    return (x + f, h + abs(f) * 0.93, z + abs(f) * 0.35)

                b.face("Feather", [shaft(u), vane(u, cut), vane(u + 0.04, 0.92), shaft(u + 0.04)])
                b.tube(paper, [shaft(u), vane(u, 0.86 * cut)], [0.00084, 0.00027], 3, False)
    b.finish()
    b = Mesh("Journal_Book", pose @ V((0, 0, 0)))
    with b.space(pose):
        b.box(leather, (0, 0.0145, 0.008), (0.676, 0.026, 0.454), 0.007)
        for side in (-1, 1):
            for end in (-1, 1):
                z = 0.008 + 0.216 * end
                b.box(brass, (side * 0.306, 0.029, z), (0.058, 0.007, 0.019), 0.002)
                b.box(brass, (side * 0.33, 0.027, z - end * 0.023), (0.015, 0.012, 0.057), 0.002)
                b.ball(gold, (side * 0.327, 0.033, z), 0.005, 8, 4)
            for k in range(2):
                z = -0.099 + k * 0.198
                b.box(brass, (side * 0.326, 0.039, z), (0.026, 0.04, 0.027), 0.004)
                b.tube(
                    gold,
                    [
                        (side * 0.345, 0.022, z),
                        (side * 0.345, 0.063, z),
                        (side * 0.312, 0.071, z),
                        (side * 0.299, 0.074, z),
                    ],
                    0.003,
                    7,
                )
            for k in range(6):
                b.box("Russet", (side * 0.159, 0.032 + k * 0.0049, 0.21558), (0.303, 0.00045, 0.00044))
        for s in (-1, 1):
            b.box(paper, (s * 0.16, 0.047, 0.008), (0.309, 0.039, 0.415), 0.006)
            for i in range(4):
                b.box("Russet", (s * 0.31, 0.035 + i * 0.008, 0.008), (0.01, 0.0012, 0.403))
        for j in range(40):

            def edge(i, z):
                u = i / 40
                t = abs(2 * u - 1)
                return (
                    (u - 0.5) * 0.644,
                    0.066
                    + 0.046 * sin(pi * t**0.62)
                    - 0.016 * math.exp(-t * 40)
                    + 0.003 * sin(t * 15 + z * 4),
                    z,
                )

            z1, z2 = -0.202, 0.218
            a, c, d, e = edge(j, z2), edge(j + 1, z2), edge(j + 1, z1), edge(j, z1)
            b.face(
                "Codex", [a, c, d, e], [(j / 40, 0), ((j + 1) / 40, 0), ((j + 1) / 40, 1), (j / 40, 1)]
            )
            for l, r in [(a, c), (d, e)]:
                face = [(l[0], 0.03, l[2]), (r[0], 0.03, r[2]), r, l]
                b.face(paper, face if l[2] > 0 else face[::-1])
        for i in (-1, 1):
            b.box(paper, (i * 0.317, 0.047, 0.008), (0.01, 0.038, 0.419))
        # Cambered silk catches the key on its folded selvage. Gold is
        # confined to the edges so the crimson pile stays dark in the fold.
        ribbon = [
            (0, 0.083, 0.096),
            (0.001, 0.086, 0.185),
            (0.003, 0.086, 0.218),
            (0.009, 0.052, 0.249),
            (0.012, 0.045, 0.287),
            (0.017, -0.022, 0.307),
            (0.026, -0.068, 0.315),
            (0.032, -0.107, 0.304),
        ]
        for i in range(len(ribbon) - 1):

            def edge(p, t):
                x, y, z = p
                return (x + t * 0.0125, y + 0.0016 * (1 - t * t), z + 0.002 * (1 - t * t))

            for left, right, mat in [
                (-1, -0.88, gold),
                (-0.88, 0, "Ribbon"),
                (0, 0.88, "Ribbon"),
                (0.88, 1, gold),
            ]:
                b.face(
                    mat,
                    [
                        edge(ribbon[i], left),
                        edge(ribbon[i + 1], left),
                        edge(ribbon[i + 1], right),
                        edge(ribbon[i], right),
                    ],
                )
        b.star(gold, (0.029, -0.087, 0.318), 0.009, 4, 0.35, 0.0015)
    b.finish()
