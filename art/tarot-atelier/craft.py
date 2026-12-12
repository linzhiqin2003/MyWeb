"""Indexed mesh workshop. All design dimensions, rotations and UV frames use Three.js axes."""

import bpy, random
from contextlib import contextmanager
from pathlib import Path
from math import sin, cos, pi, radians, tau
from mathutils import Vector as V, Matrix as M

BASE = Path(__file__).resolve().parent
OUT = BASE.parents[1] / "frontend/src/assets/tarot-atelier"
I = M.Identity(4)
O = (0, 0, 0)


def T(p):
    return M.Translation(V(p))


def X(a):
    return M.Rotation(a, 4, "X")


def Y(a):
    return M.Rotation(a, 4, "Y")


def Z(a):
    return M.Rotation(a, 4, "Z")


def bl(p):
    return V((p[0], -p[2], p[1]))


def linear(s):
    return tuple(((int(s[i : i + 2], 16) / 255 + 0.055) / 1.055) ** 2.4 for i in range(0, 6, 2))


def tex(tree, name, color=False):
    n = tree.nodes.new("ShaderNodeTexImage")
    n.image = bpy.data.images.load(str(BASE / "textures" / (name + ".jpg")), check_existing=True)
    if not color:
        n.image.colorspace_settings.name = "Non-Color"
    n.location = (-750, 300 - len(tree.nodes) * 90)
    return n.outputs[0]


def material(name, color="ffffff", rough=0.5, metal=0, map=None, bump=None, shine=0, alpha=1, emit=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = name not in ("Ivy", "Quartz", "Ribbon", "Feather")
    tree = mat.node_tree
    link = tree.links.new
    b = tree.nodes.get("Principled BSDF")
    rgb = linear(color) + (1,)
    b.inputs["Base Color"].default_value = rgb
    if map:
        src = tex(tree, map, True)
        if color != "ffffff":
            m = tree.nodes.new("ShaderNodeMix")
            m.data_type = "RGBA"
            m.blend_type = "MULTIPLY"
            m.location = (-355, 320)
            m.inputs[0].default_value = 1
            link(src, m.inputs[6])
            m.inputs[7].default_value = rgb
            src = m.outputs[2]
        link(src, b.inputs["Base Color"])
    if name in ("ForestVelvet", "CardFront", "CardBack"):
        b.inputs["Specular IOR Level"].default_value = 0.24
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    if shine:
        b.inputs["Sheen Weight"].default_value = shine
        b.inputs["Sheen Tint"].default_value = (0.023, 0.062, 0.042, 1)
    if map == "ormolu":
        sep = tree.nodes.new("ShaderNodeSeparateColor")
        sep.location = (-370, -120)
        link(tex(tree, "brush"), sep.inputs[0])
        link(sep.outputs[1], b.inputs["Roughness"])
        link(sep.outputs[2], b.inputs["Metallic"])
    if bump:
        node = tree.nodes.new("ShaderNodeNormalMap")
        node.location = (-310, -430)
        node.inputs["Strength"].default_value = 0.65
        link(tex(tree, bump), node.inputs["Color"])
        link(node.outputs[0], b.inputs["Normal"])
    if alpha < 1:
        b.inputs["Alpha"].default_value = alpha
        mat.surface_render_method = "BLENDED"
    if emit:
        b.inputs["Emission Strength"].default_value = emit
        if map:
            link(src, b.inputs["Emission Color"])
        else:
            b.inputs["Emission Color"].default_value = rgb
    return mat


wood = "Walnut"
dark = "SmokedWalnut"
wood2 = "Burl"
brass = "Orichalcum"
gold = "Gilt"
ebony = "Ebony"
stone = "Limestone"
leather = "Cordovan"
paper = "Vellum"
wax = "IvoryWax"


def palette():
    for name, c in [(wood, "cfc2b6"), (dark, "a3968d"), (wood2, "eadecf")]:
        material(name, c, 0.36, map="walnut")
    material(ebony, "26191a", 0.39)
    material(brass, map="ormolu")
    material(gold, "edbd65", 0.23, 0.88)
    material("Niello", "57321a", 0.34, 0.74)
    material("Lead", "322d30", 0.42, 0.7)
    material(stone, rough=0.72, map="travertine")
    material("Masonry", rough=0.79, map="ashlar", bump="chisel")
    material("Ivy", rough=0.54, map="hedera")
    material("Night", map="vesper", emit=1.1)
    material("Luna", map="selenite", emit=3.6)
    material("Cassone", map="cassone", rough=0.46)
    material("Chart", map="luna", rough=0.81)
    material("ForestVelvet", map="velour", rough=0.96, bump="nap", shine=0.12)
    material("Quartz", "bfdfef", 0.085, 0.38, alpha=0.396)
    material(wax, rough=0.31, map="beeswax")
    material("Wick", "231519")
    for name, c in [(leather, "c58b80"), ("Russet", "e0b295"), ("Oxide", "62848c")]:
        material(name, c, 0.45, map="calf", bump="tooling")
    material("Spines", map="spines")
    material(paper, map="vellum", rough=0.76)
    material("Codex", map="codex", rough=0.73)
    material("Ribbon", "9c1638", 0.38)
    material("Feather", "d8bd85", 0.65, map="vellum")
    material("CardFront", "ffffff", 0.53)
    material("CardBack", "ffffff", 0.68)
    material("CardGoldEdge", "c7a15a", 0.26, 0.88, bump="burnish")


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    random.seed(1519)
    palette()


def empty(name, p=O, parent=None):
    ob = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(ob)
    ob.location = bl(p)
    ob.parent = parent
    ob.empty_display_size = 0.022
    return ob


class Mesh:
    def __init__(self, name, p=O):
        self.name = name
        self.p = V(p)
        self.m = I
        self.v = []
        self.f = []
        self.mat = []
        self.uv = []
        self.index = {}

    @contextmanager
    def space(self, m):
        before = self.m
        self.m = before @ m
        try:
            yield
        finally:
            self.m = before

    def point(self, p):
        return self.m @ V(p)

    def face(self, mat, points, uv=None):
        if uv is None:
            e1 = V(points[1]) - V(points[0])
            e2 = V(points[-1]) - V(points[0])
            n = e1.cross(e2)
            axis = max(range(3), key=lambda j: abs(n[j]))
            a, b = [(2, 1), (0, 2), (0, 1)][axis]
            uv = [(p[a], p[b]) for p in points]
        inds = []
        for q, t in zip(points, uv):
            v = bl(self.point(q) - self.p)
            k = tuple(round(a, 7) for a in v)
            if k not in self.index:
                self.index[k] = len(self.v)
                self.v.append(v)
            i = self.index[k]
            if i not in inds:
                inds.append(i)
                self.uv.extend(t)
        if len(inds) < 3:
            if inds:
                del self.uv[-2 * len(inds) :]
            return
        self.f.append(inds)
        self.mat.append(mat)

    def finish(self, parent=None, angle=40):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.v, [], self.f)
        mats = list(dict.fromkeys(self.mat))
        for name in mats:
            mesh.materials.append(bpy.data.materials[name])
        mesh.polygons.foreach_set("material_index", [mats.index(m) for m in self.mat])
        uv = mesh.uv_layers.new(name="UVMap")
        uv.data.foreach_set("uv", self.uv)
        mesh.update()
        mesh.shade_smooth()
        mesh.set_sharp_from_angle(angle=radians(angle))
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.location = bl(self.p)
        obj.parent = parent
        if parent:
            obj.location -= parent.location
        print("  ", self.name, len(mesh.loop_triangles))
        return obj

    def loft(self, mat, rows, caps=True, closed=True, uvscale=1, swap=False):
        """Cross sections CCW as viewed from the end."""
        s = 0
        for a, b in zip(rows, rows[1:]):
            h = (V(a[0]) - V(b[0])).length * uvscale
            u = 0
            for i in range(len(a) if closed else len(a) - 1):
                j = (i + 1) % len(a)
                l = max((V(a[i]) - V(a[j])).length, (V(b[i]) - V(b[j])).length) * uvscale
                uvs = [(u, s), (u + l, s), (u + l, s + h), (u, s + h)]
                if swap:
                    uvs = [(v, u) for u, v in uvs]
                self.face(mat, [a[i], a[j], b[j], b[i]], uvs)
                u += l
            s += h
        if caps:
            self.face(mat, rows[0][::-1])
            self.face(mat, rows[-1])

    def box(self, mat, p, d, bevel=0, vertical=None):
        x, y, z = p
        w, h, l = [a / 2 for a in d]
        k = min(bevel, w * 0.8, h * 0.8, l * 0.8)

        def row(y, w, l):
            return [(x - w, y, z + l), (x + w, y, z + l), (x + w, y, z - l), (x - w, y, z - l)]

        rows = [row(y - h, w - k, l - k), row(y + h, w - k, l - k)]
        if k:
            rows[1:1] = [row(y - h + k, w, l), row(y + h - k, w, l)]
        i = len(self.uv)
        self.loft(mat, rows, swap=vertical if vertical != None else h > max(w, l))
        if mat in (wood, wood2, dark, stone):
            a, c = random.random(), random.random()
            for j in range(i, len(self.uv), 2):
                self.uv[j] += a
                self.uv[j + 1] += c

    def turn(self, mat, p, profile, n=32, caps=True, start=0, end=tau, vertical=False):
        x, y, z = p
        full = abs(end - start - tau) < 1e-6
        rows = [
            [
                (x + r * cos(a), y + h, z - r * sin(a))
                for a in [start + (end - start) * i / n for i in range(n + int(not full))]
            ]
            for h, r in profile
        ]
        self.loft(mat, rows, caps, full, swap=vertical)

    def cyl(self, mat, p, r, h, n=24):
        self.turn(mat, p, [(0, r), (h, r)], n)

    def ring(self, mat, p, r, w, h, n=48):
        a, b = r - w / 2, r + w / 2
        self.turn(mat, p, [(0, a), (0, b), (h, b), (h, a), (0, a)], n, False)

    def ball(self, mat, p, r, n=14, m=8, scale=(1, 1, 1)):
        with self.space(T(p) @ M.Diagonal((*scale, 1))):
            self.turn(
                mat,
                O,
                [(r * sin(t), r * cos(t)) for t in [pi * (i / m - 0.5) for i in range(m + 1)]],
                n,
                False,
            )

    def tube(self, mat, points, r, n=7, caps=True):
        path = list(map(V, points))
        rows = []
        ref = None
        for i, p in enumerate(path):
            tangent = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
            if ref is None:
                ref = V((0, 0, 1)) if abs(tangent.z) < 0.95 else V((1, 0, 0))
            u = (ref - tangent * ref.dot(tangent)).normalized()
            v = tangent.cross(u)
            ref = u
            radius = r[i] if isinstance(r, (list, tuple)) else r
            rows.append([p + radius * (u * cos(a) + v * sin(a)) for a in [j * tau / n for j in range(n)]])
        self.loft(mat, rows, caps, swap=True)

    def art(self, mat, p, w, h, umin=0, umax=1):
        x, y, z = p
        self.face(
            mat,
            [
                (x - w / 2, y - h / 2, z),
                (x + w / 2, y - h / 2, z),
                (x + w / 2, y + h / 2, z),
                (x - w / 2, y + h / 2, z),
            ],
            [(umin, 0), (umax, 0), (umax, 1), (umin, 1)],
        )

    def frame(self, mat, p, w, h, d, k):
        x, y, z = p
        for s in (-1, 1):
            self.box(mat, (x + s * (w - k) * 0.5, y, z), (k, h, d))
            self.box(mat, (x, y + s * (h - k) * 0.5, z), (w - 2 * k, k, d))

    def star(self, mat, p, r, count=8, inner=0.17, raise_by=0.002):
        x, y, z = p
        for i in range(count * 2):

            def q(i):
                l = r * (inner if i % 2 else 0.73 if i % 4 else 1)
                return (x + l * cos(i * pi / count), y + l * sin(i * pi / count), z)

            self.face(mat, [(x, y, z + raise_by), q(i), q(i + 1)])


def candle(b, p, h, label, n=18):
    """Socket at the charred end, independent of preview flames."""
    with b.space(T(p)):
        s = h * 0.57
        r = min(0.034, h * 0.092)
        b.turn(
            brass,
            O,
            [
                (s * a, r * w)
                for a, w in [
                    (0, 1.93),
                    (0.045, 2.04),
                    (0.09, 1.95),
                    (0.13, 1.54),
                    (0.21, 1.05),
                    (0.29, 0.58),
                    (0.36, 0.58),
                    (0.4, 0.92),
                    (0.46, 0.95),
                    (0.52, 0.53),
                    (0.71, 0.43),
                    (0.76, 0.83),
                    (0.8, 0.88),
                    (0.87, 0.8),
                    (0.93, 1.21),
                    (0.965, 1.53),
                    (1, 1.5),
                    (1, 1.04),
                ]
            ],
            n,
        )
        b.cyl(gold, (0, s * 0.13, 0), r * 1.65, s * 0.023, n)
        b.turn(
            wax,
            (0, s, 0),
            [
                (0, r),
                (0.39 * h, r),
                (0.427 * h, r * 1.03),
                (0.43 * h, 0.89 * r),
                (0.416 * h, 0.58 * r),
                (0.411 * h, 0.22 * r),
            ],
            n,
        )
        for i in range(8):
            a = i * tau / 8
            u, v = r * 0.96 * cos(a), r * 0.96 * sin(a)
            b.tube(
                wax,
                [
                    (u, h - 0.003, v),
                    (u, h - r * 0.41, v),
                    (u, h - r * (0.56 + 0.56 * (i % 4)), v),
                    (u, h - r * (0.68 + 0.56 * (i % 4)), v),
                ],
                [r * 0.15, r * 0.173, r * 0.137, r * 0.04],
                6,
            )
        tip = (0.003, h + 0.012, 0)
        b.tube("Wick", [(0, h - 0.013, 0), (0.003, h + 0.007, 0), tip], 0.0019, 6)
        empty("Anchor_Flame_" + label, b.point(tip))


def gem(b, p, h, r):
    with b.space(T(p)):
        b.turn("Quartz", O, [(0, 0.0001), (h * 0.69, r), (h * 0.77, r), (h, 0.0001)], 6)
        b.ring(gold, (0, h * 0.725, 0), r, 0.002, 0.004, 6)
        b.cyl(brass, (0, h * 0.94, 0), r * 0.29, h * 0.08, 8)


def dish(b, p, r, n=32):
    b.turn(
        brass,
        p,
        [
            (r * y, r * w)
            for y, w in [
                (0, 0.53),
                (0.05, 0.54),
                (0.06, 0.64),
                (0.145, 0.86),
                (0.25, 1),
                (0.28, 1),
                (0.28, 0.96),
                (0.19, 0.84),
                (0.09, 0.61),
                (0.065, 0.35),
            ]
        ],
        n,
    )
    b.ring(gold, V(p) + V((0, 0.24 * r, 0)), r * 0.99, r * 0.035, r * 0.02, n)
