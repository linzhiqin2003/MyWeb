from zodiac import engrave
import math
from math import cos, pi, sin, tau
from craft import Mesh, O, T, X, Y, Z, brass, candle, dark, dish, gold, wood, wood2


def card():
    b = Mesh("TarotCard")

    def loop(k, y):
        ring = []
        for j in range(4):
            a = (j + 0.5) * pi / 2
            x, z = math.copysign(0.0735, cos(a)), math.copysign(0.1335, -sin(a))
            for i in range(9):
                t = (j + i / 8) * pi / 2
                ring.append((x + (0.009 - k) * cos(t), y, z - (0.009 - k) * sin(t)))
        return ring

    a = loop(0.0035, 0.0019)
    d = loop(0.0035, -0.0019)[::-1]
    b.face("CardFront", a, [(0.5 + x / 0.158, 0.5 - z / 0.278) for x, y, z in a])
    # Flip around the long local Z axis. Keep the north edge at V=1 on both sides.
    b.face("CardBack", d, [(0.5 - x / 0.158, 0.5 - z / 0.278) for x, y, z in d])
    profile = [
        (0.0035, -0.0019),
        (0.0027, -0.0019),
        (0.00241, -0.00177),
        (0.00208, -0.0019),
        (0.00065, -0.0019),
        (0.00017, -0.00166),
        (0, -0.00122),
        (0, 0.00122),
        (0.00017, 0.00166),
        (0.00065, 0.0019),
        (0.00208, 0.0019),
        (0.00241, 0.00177),
        (0.0027, 0.0019),
        (0.0035, 0.0019),
    ]
    offset = len(b.uv)
    b.loft("CardGoldEdge", [loop(k, y) for k, y in profile], False)
    for i in range(offset + 1, len(b.uv), 2):
        b.uv[i] *= 18
    b.finish(angle=24)


def censer():
    p = (-0.92, 0.845, 0.72)
    b = Mesh("Prop_Censer", p)
    with b.space(T(p)):
        for i in range(3):
            with b.space(Y(0.666 + [-1.369, 0, 1.369][i])):
                b.tube(
                    brass,
                    [
                        (0.051, 0, 0),
                        (0.051, 0.008, 0),
                        (0.049, 0.019, 0),
                        (0.043, 0.032, 0),
                        (0.047, 0.044, 0),
                    ],
                    [0.01, 0.011, 0.011, 0.006, 0.012],
                    9,
                )
        b.turn(
            brass,
            O,
            [
                (0.028, 0.032),
                (0.035, 0.052),
                (0.058, 0.073),
                (0.086, 0.081),
                (0.09, 0.085),
                (0.098, 0.086),
                (0.102, 0.074),
                (0.102, 0.069),
                (0.078, 0.07),
                (0.04, 0.04),
            ],
            32,
        )
        b.ring(gold, (0, 0.089, 0), 0.085, 0.002, 0.004, 32)
        # Gently domed glowing charcoal seen through open, alternating ribs.
        b.turn("Ember", O, [(0.093, 0.067), (0.105, 0.058), (0.11, 0.039), (0.113, 0)], 24, False)
        # Reticulated ogee lattice, genuinely open through the dome.
        for i in range(14):
            with b.space(Y(i * tau / 14)):
                for s in (-1, 1):
                    path = []
                    for j in range(7):
                        t = j / 6
                        a = s * 0.215 * sin(t * tau)
                        r = 0.074 * cos(t * 1.36)
                        path.append((r * cos(a), 0.101 + 0.054 * sin(t * 1.36), r * sin(a)))
                    b.tube(
                        brass if s < 0 else gold,
                        path,
                        [0.0031, 0.0024, 0.002, 0.0029, 0.002, 0.0019, 0.0025],
                        5,
                        False,
                    )
                with b.space(T((0.0584, 0.135, 0)) @ Y(pi / 2) @ X(-0.81)):
                    b.star(gold, O, 0.007, 4, 0.43, 0.0026)
                b.tube(gold, [(0.05, 0.036, 0), (0.072, 0.06, 0), (0.081, 0.086, 0)], 0.002, 5, False)
        b.ring(gold, (0, 0.137, 0), 0.055, 0.004, 0.004, 30)
        b.turn(
            brass,
            O,
            [
                (0.151, 0.022),
                (0.158, 0.023),
                (0.16, 0.01),
                (0.173, 0.014),
                (0.183, 0.005),
                (0.189, 0.001),
            ],
            16,
        )
        dish(b, (0.158, 0, 0.085), 0.076)
        for i in range(5):
            with b.space(T((0.158, 0.007, 0.085)) @ Y(i * 2.51) @ Z(0.32 * i - 0.39)):
                b.turn(
                    "Quartz",
                    O,
                    [
                        (0, 0.002),
                        (0.019, 0.011),
                        (0.045 + i * 0.007, 0.014),
                        (0.069 + i * 0.007, 0.0001),
                    ],
                    6,
                )
    b.finish(angle=38)


def table():
    b = Mesh("DivinationTable")
    b.turn(
        wood,
        O,
        [
            (0.702, 0.42),
            (0.667, 0.82),
            (0.623, 0.86),
            (0.632, 0.891),
            (0.649, 0.892),
            (0.66, 0.872),
            (0.687, 0.882),
            (0.699, 0.94),
            (0.71, 1.052),
            (0.724, 1.078),
            (0.749, 1.09),
            (0.76, 1.13),
            (0.776, 1.15),
            (0.785, 1.146),
            (0.798, 1.17),
            (0.812, 1.18),
            (0.832, 1.18),
            (0.842, 1.173),
            (0.845, 1.16),
            (0.8446, 1.1599),
            (0.8446, 1.056),
            (0.84, 1.047),
            (0.83, 1.04),
            (0.808, 1.04),
        ],
        96,
    )
    # Interleaved brass and wood faces share a continuous rim, avoiding depth fights.
    limits = [1.056, 1.061, 1.065, 1.071, 1.073, 1.139, 1.141, 1.148, 1.154, 1.16]
    for k, (r1, r2) in enumerate(zip(limits, limits[1:])):
        h = 0.84469 if k == 4 else 0.845
        b.turn(brass if k % 2 else wood2, O, [(h, r2), (h, r1)], 96, False)
    for y, r, w, h in [
        (0.779, 1.15, 0.008, 0.006),
        (0.815, 1.18, 0.0, 0.007),
        (0.826, 1.04, 0.004, 0.005),
    ]:
        a = min(r, 1.178) - max(0.004, w) / 2
        c = a + max(0.004, w)
        lip = [(y, a), (y, c), (y + h, c), (y + h, a)]
        b.turn(brass, O, lip if r > 1.05 else lip[2:] + lip[:1], 96, False)
    b.cyl("ForestVelvet", (0, 0.808, 0), 1.04, 0.004, 128)
    for r, w in [(0.62, 0.0045), (0.97, 0.006), (0.983, 0.0015), (1.022, 0.003)]:
        b.turn(
            brass,
            O,
            [(0.812, r + w / 2), (0.8135, r + w / 2), (0.8135, r - w / 2), (0.812, r - w / 2)],
            112,
            False,
        )
    with b.space(T((0, 0.8135, 0.56)) @ X(-pi / 2)):
        b.star(gold, (0, 0, -0.0004), 0.05, 8, 0.103, 0.0004)
    # Two-degree scale, with longer strokes at ten and thirty degrees.
    # The bevels stay below the 0.8135 m plane even in the inner play area.
    for i in range(180):
        with b.space(Y(i * tau / 180)):
            radius = 0.916 if i % 15 == 0 else 0.93 if i % 5 == 0 else 0.95
            b.face(gold, [(radius, 0.813, 0), (0.963, 0.8129, 0.0027), (0.963, 0.8129, -0.0027)])
    for i in range(12):
        with b.space(Y((i + 0.5) * tau / 12) @ T((0.875, 0.81244, 0)) @ X(-pi / 2) @ Z(pi / 2)):
            engrave(b, i, gold, 0.037, 0.00091)
        with b.space(Y(i * tau / 12) @ T((0.875, 0.81252, 0)) @ X(-pi / 2)):
            b.star(brass, O, 0.036, 4, 0.173, 0.00089)
            for sign in (-1, 1):
                b.star(gold, (0, 0.056 * sign, 0), 0.0061, 4, 0.35, 0.00059)
    with b.space(T((0, 0.81269, 0.56))):
        for r in (0.052, 0.056):
            b.turn(gold, O, [(0, r + 0.00086), (0, r - 0.00086)], 36, False)
        for i in range(32):
            with b.space(Y(i * tau / 32)):
                b.face(
                    gold, [(0.034 if i % 2 == 0 else 0.045, 0, 0), (0.051, 0, 0.002), (0.051, 0, -0.002)]
                )
    for i in range(48):
        with b.space(Y(i * tau / 48)):
            with b.space(T((1.107, 0.84473, 0)) @ X(-pi / 2)):
                b.star(brass, O, 0.025 if i % 3 == 0 else 0.013, 8 if i % 3 == 0 else 4, 0.23, 0.00027)
                if i % 3 == 0:
                    for s in (-1, 1):
                        b.star(gold, (0, s * 0.042, 0), 0.0055, 4, 0.32, 0.00014)
            with b.space(T((1.176, 0.806, 0)) @ Y(pi / 2)):
                b.star(wood2, O, 0.019, 4, 0.46, 0.0035)
            if i % 3 == 0:
                with b.space(T((1, 0.813, 0)) @ X(-pi / 2)):
                    b.star(gold, O, 0.014, 4, 0.2, 0.00045)
    b.turn(
        dark,
        O,
        [
            (0.062, 0.14),
            (0.075, 0.18),
            (0.103, 0.18),
            (0.134, 0.164),
            (0.182, 0.146),
            (0.208, 0.173),
            (0.23, 0.176),
            (0.245, 0.147),
            (0.252, 0.133),
            (0.29, 0.123),
            (0.379, 0.102),
            (0.409, 0.109),
            (0.427, 0.146),
            (0.46, 0.165),
            (0.505, 0.16),
            (0.55, 0.119),
            (0.584, 0.135),
            (0.612, 0.187),
            (0.649, 0.28),
            (0.664, 0.354),
            (0.707, 0.42),
        ],
        36,
        vertical=True,
    )
    b.turn(brass, O, [(0.638, 0.894), (0.644, 0.894)], 80, False)
    for i in range(48):
        with b.space(Y(i * tau / 48) @ T((0.887, 0.676, 0)) @ Y(pi / 2)):
            b.star(wood2, O, 0.021, 4, 0.36, 0.006)
    for y, r in [(0.119, 0.178), (0.244, 0.157), (0.385, 0.112), (0.566, 0.132), (0.652, 0.33)]:
        b.cyl(brass, (0, y, 0), r, 0.009, 36)
    for i in range(4):
        with b.space(Y((i + 0.5) * pi / 2)):
            path = [
                (0.102, 0.345, 0),
                (0.193, 0.312, 0),
                (0.278, 0.224, 0),
                (0.368, 0.144, 0),
                (0.485, 0.103, 0),
                (0.588, 0.091, 0),
                (0.628, 0.065, 0),
            ]
            b.tube(wood, path, [0.079, 0.072, 0.054, 0.045, 0.039, 0.05, 0.052], 12)
            b.tube(brass, [(x, y + 0.033, z + 0.033) for x, y, z in path], 0.004, 6)
            b.turn(
                brass,
                (0.625, 0, 0),
                [(0, 0.063), (0.009, 0.069), (0.024, 0.064), (0.044, 0.05), (0.059, 0.053)],
                20,
            )
            b.tube(
                wood,
                [
                    (0.115, 0.48, 0),
                    (0.235, 0.522, 0),
                    (0.36, 0.629, 0),
                    (0.561, 0.69, 0),
                    (0.66, 0.7, 0),
                ],
                [0.065, 0.037, 0.04, 0.046, 0.047],
                10,
            )
    b.finish()
    for label, x, z, h in [
        ("LeftNear", -0.98, 0.48, 0.387),
        ("BackLeft", -1.02, -0.46, 0.257),
        ("BackRight", 1.02, -0.46, 0.232),
    ]:
        p = (x, 0.845, z)
        b = Mesh("Prop_Candle" + label, p)
        candle(b, p, h, label)
        b.finish()
    censer()
    p = (0.98, 0.845, 0.66)
    b = Mesh("Prop_BrassTray", p)
    # Inset foot bears on the rim even where the lip projects past the walnut.
    with b.space(T(p) @ Y(-0.59)):
        b.cyl("Niello", (-0.054, 0, 0), 0.032, 0.008, 28)
        dish(b, (0, 0.008, 0), 0.113, 48)
        b.ring(gold, (0, 0.0154, 0), 0.038, 0.003, 0.001, 40)
    b.finish()
