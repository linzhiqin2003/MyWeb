import random
from math import cos, pi, sin, tau
from craft import Mesh, O, T, X, brass, candle, dark, gold, leather, wood, wood2


def emblem(b, i):
    def line(path, r=0.004):
        # Cut triangular ridges catch a continuous highlight even at a glancing angle.
        b.tube(gold, [(x, y, 0.005) for x, y in path], r * 1.21, 4, False)

    def disc(x, y, r):
        with b.space(T((x, y, 0.001)) @ X(pi / 2)):
            b.turn(gold, O, [(0, r), (0.32 * r, 0.76 * r), (0.46 * r, 0)], 10, False)

    def arc(x, y, r, a=0, c=tau, n=16, width=0.004):
        line(
            [(x + r * cos(a + (c - a) * k / n), y + r * sin(a + (c - a) * k / n)) for k in range(n + 1)],
            width,
        )

    def fill(points):
        # Individually sculpted triangular facets around an embossed center.
        x = sum(p[0] for p in points) / len(points)
        y = sum(p[1] for p in points) / len(points)
        for a, c in zip(points, points[1:] + points[:1]):
            if (a[0] - x) * (c[1] - y) < (a[1] - y) * (c[0] - x):
                a, c = c, a
            b.face(gold, [(x, y, 0.015), (*a, 0.003), (*c, 0.003)])

    if i == 0:
        b.star(gold, O, 0.109, 16, 0.39, 0.022)
        with b.space(X(pi / 2)):
            b.turn(brass, O, [(0.002, 0.047), (0.015, 0.042), (0.023, 0.021), (0.024, 0)], 14, False)
        b.star(gold, (0, 0, 0.023), 0.021, 8, 0.32, 0.005)
        arc(0, 0, 0.049)
    elif i == 1:
        for j in range(18):

            def moon(k, a):
                t = pi * k / 18
                return (0.029 - (0.103 if a else 0.067) * sin(t), 0.079 * cos(t), 0.004 if a else 0.009)

            b.face(gold, [moon(j, 1), moon(j + 1, 1), moon(j + 1, 0), moon(j, 0)])
        b.star(gold, (0.044, 0.018, 0), 0.037, 6, 0.24)
    elif i == 2:
        b.star(gold, O, 0.1, 8, 0.19, 0.014)
        arc(0, 0, 0.048, width=0.0024)
        with b.space(T((0, 0, 0.014))):
            disc(0, 0, 0.013)
    elif i == 3:
        fill([(-0.063, 0.061), (0.063, 0.061), (0.049, 0.008), (0, -0.018), (-0.049, 0.008)])
        line([(-0.069, 0.064), (0.069, 0.064)], 0.006)
        line([(0, -0.016), (0, -0.076)], 0.007)
        line([(-0.045, -0.077), (0.045, -0.077)], 0.006)
        disc(0, -0.039, 0.012)
    elif i == 4:
        for s in [-1, 1]:
            line([(s * -0.083, -0.07), (s * 0.047, 0.043)], 0.005)
            for x, y in [(0.065, 0.055), (0.046, 0.071), (0.086, 0.041)]:
                arc(x * s, y, 0.016, n=9)
            line([(-0.075 * s, -0.06), (-0.052 * s, -0.079), (-0.032 * s, -0.062), (-0.054 * s, -0.044)])
    elif i in (5, 10):
        for s in (-1, 1):
            arc(0, 0.003, 0.077, pi * 1.46, pi * 0.68 if s < 0 else pi * 2.32)
            for j in range(9):
                a = -1.38 + j * 0.29
                x, y = s * 0.077 * cos(a), 0.003 + 0.077 * sin(a)
                dx, dy = -s * 0.025 * sin(a), 0.025 * cos(a)
                side = 1 if j % 2 else -1
                fill(
                    [
                        (x, y),
                        (x + dx * 0.4 + side * s * 0.018 * cos(a), y + dy * 0.4 + side * 0.018 * sin(a)),
                        (x + dx + side * s * 0.022 * cos(a), y + dy + side * 0.022 * sin(a)),
                        (x + 0.84 * dx, y + 0.84 * dy),
                    ]
                )
        if i == 10:
            b.star(gold, O, 0.042, 6, 0.42)
    elif i == 6:
        for x, h in [(-0.056, 0.044), (0, 0.086), (0.056, 0.044)]:
            fill([(x - 0.026, -0.065), (x + 0.026, -0.065), (x + 0.02, h), (x - 0.02, h)])
            line(
                [
                    (x - 0.024, h + 0.007),
                    (x - 0.024, h - 0.008),
                    (x - 0.005, h - 0.008),
                    (x - 0.005, h + 0.007),
                    (x + 0.005, h + 0.007),
                    (x + 0.005, h - 0.008),
                    (x + 0.024, h - 0.008),
                    (x + 0.024, h + 0.007),
                ]
            )
            b.box("Niello", (x, 0.002, 0.013), (0.009, 0.037, 0.004))
    elif i == 7:
        for x, h in [(-0.078, 0.03), (0.074, 0.045), (0, 0.089)]:
            # The front ridge sits clear of both foothills, including the snow line.
            with b.space(T((0, 0, 0.015 if x == 0 else 0))):
                fill([(x - 0.068, -0.06), (x + 0.068, -0.06), (x, h)])
                line([(x - 0.068, -0.06), (x, h), (x + 0.068, -0.06)], 0.003)
                with b.space(T((0, 0, 0.008))):
                    line(
                        [
                            (x - 0.019, h - 0.043),
                            (x - 0.009, h - 0.038),
                            (x + 0.01, h - 0.059),
                            (x + 0.023, h - 0.048),
                        ],
                        0.002,
                    )
    elif i == 8:
        line([(-0.04, -0.073), (0, -0.067), (0.04, -0.073)], 0.006)
        line([(0, -0.071), (0, 0.056)], 0.009)
        for j in range(9):
            a = pi * j / 8
            x = 0.079 * cos(a)
            y = 0.013 + 0.051 * sin(a)
            line([(0, -0.035), (x * 0.61, 0.004), (x, y)], 0.004)
            disc(x, y, 0.019)
            disc(x * 0.64, y + 0.014, 0.017)
    elif i == 9:
        fill([(-0.099, 0.029), (0.043, 0.026), (0.049, -0.01), (-0.06, -0.033), (-0.104, -0.007)])
        for x in [-0.074, 0.039]:
            for s in (-1, 1):
                line(
                    [(x, 0), (x + 0.012 * s, -0.034), (x + 0.04 * s, -0.066), (x + 0.054 * s, -0.066)],
                    0.007,
                )
        line([(-0.096, 0.007), (-0.114, 0.021), (-0.126, 0.069), (-0.142, 0.05)])
        b.star(brass, (0.068, 0.036, 0.005), 0.057, 12, 0.71, 0.017)
        line([(-0.1, 0.023), (-0.127, 0.041), (-0.131, 0.071), (-0.112, 0.081), (-0.106, 0.068)], 0.004)
        disc(-0.107, 0.069, 0.007)
        for j in range(4):
            line(
                [(-0.088 + j * 0.028, 0.024), (-0.079 + j * 0.028, 0.001), (-0.072 + j * 0.028, -0.015)],
                0.0023,
            )
        disc(0.077, 0.04, 0.031)
        line([(0.086, 0.045), (0.118, 0.03), (0.101, 0.025)], 0.009)
    else:
        line([(0, -0.07), (0, 0.07)], 0.005)
        line([(-0.042, -0.07), (0.042, -0.07)], 0.005)
        line([(-0.092, 0.045), (0.092, 0.045)], 0.005)
        disc(0, 0.055, 0.013)
        for s in [-1, 1]:
            x = 0.078 * s
            line([(x - 0.034, -0.025), (x, 0.045), (x + 0.034, -0.025)], 0.0025)
            fill(
                [
                    (x - 0.041, -0.024),
                    (x + 0.041, -0.024),
                    (x + 0.025, -0.043),
                    (x, -0.05),
                    (x - 0.025, -0.043),
                ]
            )


def drawer(b, i, x, y):
    with b.space(T((x, y, 0.174))):
        # Front-facing radiused moulding, bevelled along all four rails.
        b.box(wood2, (0, 0, -0.006), (0.448, 0.322, 0.032), 0.004)
        b.moulding(
            wood2,
            (0, 0, 0.009),
            0.447,
            0.321,
            [(0, 0), (0.006, 0.009), (0.015, 0.014), (0.021, 0.014), (0.027, 0.007)],
        )
        b.box(dark, (0, 0, 0.023), (0.401, 0.282, 0.014), 0.006)
        b.box(wood, (0, 0, 0.029), (0.38, 0.261, 0.012), 0.004)
        b.art("Cassone", (0, 0, 0.03515), 0.371, 0.252)
        b.moulding(brass, (0, 0, 0.035), 0.378, 0.26, [(0, 0), (0.002, 0.002), (0.005, 0)])
        for s in [-1, 1]:
            for t in [-1, 1]:
                with b.space(T((0.172 * s, 0.113 * t, 0.036))):
                    b.star(gold, O, 0.013, 4, 0.43)
                    # Swept foliate spandrels, set into the stamped corner scroll.
                    b.tube(
                        brass,
                        [
                            (-s * a, -t * c, 0.0015)
                            for a, c in [
                                (0.049, 0),
                                (0.023, 0),
                                (0.011, 0.006),
                                (0.006, 0.011),
                                (0, 0.023),
                                (0, 0.039),
                            ]
                        ],
                        [0.0009, 0.002, 0.0026, 0.0026, 0.002, 0.0009],
                        3,
                        False,
                    )
        with b.space(T((0, 0.024, 0.036))):
            # Blind-stamped sunburst surrounds, broken above the escutcheon.
            for j in range(24):
                if 16 <= j <= 20:
                    continue
                with b.space(T((0, 0, 0.001)) @ X(pi / 2)):
                    b.turn(
                        brass,
                        O,
                        [(0, 0.095), (0.001, 0.092)],
                        1,
                        False,
                        j * tau / 24,
                        (j + 0.91) * tau / 24,
                    )
            for x in (-0.145, 0.145):
                b.star(gold, (x, 0, 0.0002), 0.016, 4, 0.26, 0.003)
            with b.space(T((0, 0, 0.002))):
                emblem(b, i)
        with b.space(T((0, -0.096, 0.035)) @ X(pi / 2)):
            b.turn(
                brass,
                O,
                [
                    (0, 0.035),
                    (0.003, 0.035),
                    (0.006, 0.031),
                    (0.007, 0.023),
                    (0.011, 0.014),
                    (0.018, 0.009),
                    (0.021, 0.015),
                    (0.024, 0.011),
                    (0.03, 0.023),
                    (0.043, 0.026),
                    (0.054, 0.018),
                    (0.056, 0.007),
                ],
                12,
            )
            b.turn(gold, O, [(0.005, 0.034), (0.008, 0.029)], 12, False)
            b.turn(gold, O, [(0.052, 0.021), (0.057, 0.011), (0.058, 0)], 12, False)
        if i == 4:
            b.box(dark, (0, -0.127, -0.177), (0.414, 0.022, 0.318))
            for s in [-1, 1]:
                b.box(wood, (s * 0.201, -0.008, -0.177), (0.015, 0.232, 0.316))
            b.box(wood, (0, -0.008, -0.326), (0.407, 0.233, 0.019))


def cabinet():
    b = Mesh("Cabinet")
    b.box(dark, (0, 0.353, -0.015), (2.27, 0.7, 0.478), 0.018)
    for y, w, d, h, mat in [
        (0.035, 2.33, 0.53, 0.07, wood),
        (0.093, 2.302, 0.506, 0.044, wood2),
        (0.638, 2.31, 0.5, 0.037, wood),
        (0.678, 2.326, 0.51, 0.05, dark),
        (0.708, 2.35, 0.54, 0.024, wood2),
    ]:
        b.box(mat, (0, y, 0), (w, h, d), 0.008)
    for j in range(5):
        x = (j - 2) * 0.441
        b.box(wood, (x, 0.367, 0.227), (0.423, 0.473, 0.044), 0.009)
        b.box(dark, (x, 0.367, 0.248), (0.365, 0.411, 0.023), 0.008)
        b.frame(brass, (x, 0.367, 0.259), 0.346, 0.386, 0.002, 0.003)
        b.box(wood2, (x, 0.367, 0.26), (0.311, 0.349, 0.018), 0.007)
        b.star(brass, (x, 0.367, 0.269), 0.062, 8, 0.26, 0.001)
    b.box(dark, (0, 1.488, -0.242), (2.287, 1.54, 0.055), 0.006)
    for j in range(5):
        b.box(wood, (0, 0.806 + j * 0.342, -0.012), (1.435, 0.017, 0.398))
    for j in range(4):
        b.box(dark, ((j - 1.5) * 0.462, 1.49, -0.016), (0.014, 1.364, 0.408))
    for i in range(12):
        x, y = (i % 3 - 1) * 0.462, 2.003 - (i // 3) * 0.342
        if i == 4:
            m = Mesh("Cabinet_DrawerActive", (x, y, 0.174))
            drawer(m, i, x, y)
            m.finish()
        else:
            drawer(b, i, x, y)
    for s in [-1, 1]:
        b.box(wood, (1.125 * s, 1.49, -0.083), (0.051, 1.54, 0.37), 0.007)
        b.box(wood, (0.737 * s, 1.49, -0.043), (0.072, 1.54, 0.4), 0.008)
        b.turn(
            wood2,
            (s * 0.757, 0.72, 0.171),
            [
                (0, 0.079),
                (0.05, 0.08),
                (0.068, 0.066),
                (0.103, 0.068),
                (0.133, 0.049),
                (1.319, 0.05),
                (1.347, 0.068),
                (1.38, 0.063),
                (1.437, 0.082),
                (1.49, 0.082),
            ],
            18,
            vertical=True,
        )
        for k in [-2, -1, 0, 1, 2]:
            a = k * 0.59
            b.tube(
                dark,
                [(s * 0.757 + 0.05 * sin(a), y, 0.171 + 0.05 * cos(a)) for y in [0.869, 2.023]],
                0.005,
                5,
            )
        for h in [0.785, 0.835, 2.091, 2.149]:
            b.cyl(brass, (s * 0.757, h, 0.171), 0.071, 0.009, 20)
        for j in range(4):
            y = 0.761 + 0.355 * j
            b.box(wood2, (s * 0.949, y, -0.05), (0.383, 0.038, 0.314), 0.006)
            for k in range(5):
                x = s * (0.819 + 0.062 * k)
                height = random.uniform(0.194, 0.31)
                z = 0.065 - random.uniform(0.002, 0.029)
                b.box(
                    [leather, dark, "Russet", "Oxide"][k % 4],
                    (x, y + 0.019 + height / 2, z - 0.103),
                    (0.057, height, 0.206),
                )
                q = random.randint(0, 3)

                # Convex calfskin with two proud gilded sewing supports.
                def spine(u, t, bias=0):
                    return (
                        x + 0.056 * (u - 0.5),
                        y + 0.019 + t * height,
                        z + 0.0006 + 0.006 * sin(pi * u) + bias,
                    )

                for j0 in range(3):
                    a, c = j0 / 3, (j0 + 1) / 3
                    b.face(
                        "Spines",
                        [spine(a, 0), spine(c, 0), spine(c, 1), spine(a, 1)],
                        [((q + u) / 4, t) for u, t in [(a, 0), (c, 0), (c, 1), (a, 1)]],
                    )
                    for t in (0.19, 0.81):
                        b.face(
                            gold,
                            [
                                spine(a, t),
                                spine(c, t),
                                spine(c, t + 0.018, 0.002),
                                spine(a, t + 0.018, 0.002),
                            ],
                        )
        candle(b, (s * 0.98, 0.72, 0.198), 0.368, "Cabinet" + ("Left" if s < 0 else "Right"), 14)
    for y, h, w, d, mat in [
        (2.205, 0.056, 2.32, 0.514, wood2),
        (2.25, 0.052, 2.35, 0.54, wood),
        (2.28, 0.013, 2.335, 0.513, brass),
    ]:
        b.box(mat, (0, y, 0), (w, h, d), 0.006)
    profile = []
    for j in range(33):
        x = (j - 16) * 0.065
        y = 2.316 + 0.398 * (0.5 + 0.5 * cos(min(pi, abs(x) * 3.56))) ** 1.29
        profile.append((x, y))
    for (x, y), (u, v) in zip(profile, profile[1:]):
        for z in [0.164, -0.22]:
            f = [(x, 2.27, z), (u, 2.27, z), (u, v, z), (x, y, z)]
            b.face(wood, f if z > 0 else f[::-1])
        b.face(wood, [(x, y, 0.164), (u, v, 0.164), (u, v, -0.22), (x, y, -0.22)])
    for s in [-1, 1]:
        b.box(wood, (s * 1.035, 2.294, -0.027), (0.01, 0.044, 0.382))
    for v, r, z, mat in [
        (0, 0.036, 0.167, wood2),
        (-0.038, 0.009, 0.194, brass),
        (-0.064, 0.019, 0.17, dark),
    ]:
        b.tube(mat, [(x, y + v, z) for x, y in profile], r, 8)
    b.finish()
    b = Mesh("Cabinet_Sunburst", (0, 2.469, 0.17))
    with b.space(T((0, 2.469, 0.168))):
        b.star(gold, O, 0.196, 20, 0.4, 0.036)
        with b.space(X(pi / 2)):
            b.ring(brass, (0, 0.015, 0), 0.085, 0.009, 0.019, 36)
            b.ring(gold, (0, 0.014, 0), 0.094, 0.003, 0.01, 36)
        b.ball(brass, (0, 0, 0.025), 0.083, 24, 10, (1, 1, 0.53))
        for s in [-1, 1]:
            b.tube(
                "Niello",
                [(s * 0.013, 0.013, 0.067), (s * 0.029, 0.02, 0.066), (s * 0.047, 0.013, 0.061)],
                0.0035,
                6,
            )
            b.ball("Niello", (s * 0.029, 0.006, 0.066), 0.009, 10, 4, (1.55, 0.68, 0.33))
            b.ball(gold, (s * 0.029, 0.006, 0.068), 0.005, 8, 4)
        b.tube(gold, [(0, 0.01, 0.065), (0, -0.016, 0.077), (0, -0.019, 0.07)], [0.004, 0.011, 0.006], 9)
        b.tube(
            "Niello", [(-0.019, -0.033, 0.063), (0, -0.036, 0.066), (0.019, -0.033, 0.063)], 0.0029, 6
        )
        for s in (-1, 1):
            with b.space(T((s * 0.329, -0.102, 0.002))):
                path = [
                    (s * (0.049 + t * 0.18 + 0.027 * cos(t * tau)), 0.021 * (1 + sin(t * tau)), 0.004)
                    for t in [k / 20 for k in range(21)]
                ]
                b.tube(brass, path, 0.003, 5)
                for k in range(5):
                    b.star(
                        brass,
                        (s * (0.042 + 0.041 * k), 0.057 - 0.009 * k, 0.002),
                        0.014 - 0.001 * k,
                        4,
                        0.37,
                        0.004,
                    )
    b.finish()
