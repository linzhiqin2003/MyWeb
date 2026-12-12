"""Read the published binary accessors, independent of bpy mesh and object data."""

import json, struct, math
import numpy as np
from craft import OUT


def vec(p):
    return [round(float(x), 7) + 0.0 for x in p]


def bounds(p):
    return {"min": vec(p.min(0)), "max": vec(p.max(0))}


def close(x, y):
    assert np.allclose(x, y, atol=1e-6, rtol=0), (x, y)


def verify(assets, expected):
    meta = {
        "units": "meters",
        "axes": "right-handed, Y up, +Z toward player, rotations in radians",
        "camera": {"position": [0, 1.58, 1.85], "direction": [0, 0, -1]},
        "architecture": {
            "floorY": 0,
            "apothem": 3.85,
            "wallHeight": 4.2,
            "oculusY": 4.35,
            "windowAxesXZ": [[-2.35, -2.35], [2.35, -2.35]],
        },
        "table": {
            "rimRadius": 1.18,
            "rimHeight": 0.845,
            "velvetRadius": 1.04,
            "velvetHeight": 0.812,
            "inlayRadii": [0.62, 0.97],
            "inlayHeight": 0.8135,
        },
        "rig": {
            "beamAxis": "Z",
            "panLocalAngle": "-beam.rotation.z",
            "drawerAxis": "+Z",
            "drawerRestZ": 0.174,
            "drawerTravel": 0.175,
            "armillaryCenter": [0, 0.56, 0],
        },
        "sockets": {
            "pedestalNW": [-2.05, 0.98, -1.85],
            "pedestalNE": [2.05, 0.98, -1.95],
            "playSurface": [0, 0.812, 0],
            "cardCenter": [0, 0.816, 0],
            "compass": [0, 0.8135, 0.56],
        },
        "card": {
            "size": [0.165, 0.0038, 0.285],
            "front": "+Y",
            "north": "-Z",
            "backFlipAxis": "Z",
            "flipY": False,
            "inset": 0.0035,
            "clearRadius": 0.96,
        },
        "assets": {},
    }
    tr = bt = 0
    for name, (_, origin, yaw, tcap, bcap, anim) in assets.items():
        path = OUT / (name + ".glb")
        data = path.read_bytes()
        magic, ver, length, n, typ = struct.unpack_from("<4sIII4s", data)
        assert (magic, ver, length, typ) == (b"glTF", 2, len(data), b"JSON")
        g = json.loads(data[20 : 20 + n])
        assert not g.get("extensionsRequired")
        assert all(
            "bufferView" in im and im["mimeType"] in ("image/jpeg", "image/png")
            for im in g.get("images", [])
        )

        def read(k):
            a = g["accessors"][k]
            v = g["bufferViews"][a["bufferView"]]
            assert "byteStride" not in v
            return np.frombuffer(
                data,
                {5121: "u1", 5123: "<u2", 5125: "<u4", 5126: "<f4"}[a["componentType"]],
                a["count"] * {"SCALAR": 1, "VEC3": 3, "VEC2": 2}[a["type"]],
                28 + n + v.get("byteOffset", 0) + a.get("byteOffset", 0),
            ).reshape(a["count"], -1)

        c, s = math.cos(yaw), math.sin(yaw)
        rot = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])

        def world(p):
            return np.asarray(p) @ rot.T + origin

        info = meta["assets"][name] = {
            "path": "frontend/src/assets/tarot-atelier/" + path.name,
            "bytes": length,
            "position": origin,
            "rotationXYZ": [0, yaw, 0],
            "animatable": anim,
            "anchors": {},
            "nodes": {},
            "triangles": 0,
        }
        positions = []

        def visit(idx, base, parent):
            ob = g["nodes"][idx]
            node = ob["name"]
            assert "matrix" not in ob
            close(ob.get("rotation", [0, 0, 0, 1]), [0, 0, 0, 1])
            close(ob.get("scale", [1] * 3), [1] * 3)
            t = ob.get("translation", [0, 0, 0])
            p = base + np.array(t)
            q, pr = expected[name][node]
            close(q, p)
            assert pr == parent and node not in info["nodes"]
            rec = info["nodes"][node] = {
                "parent": parent,
                "translation": vec(t),
                "assetPivot": vec(p),
                "worldPivot": vec(world(p)),
                "worldRotationXYZ": [0, yaw, 0],
            }
            if node.startswith("Anchor_"):
                info["anchors"][node] = {"local": vec(p), "world": vec(world(p))}
            if "mesh" in ob:
                points = []
                for part in g["meshes"][ob["mesh"]]["primitives"]:
                    assert part.get("mode", 4) == 4
                    a = part["attributes"]
                    vertices = read(a["POSITION"]) + p
                    uv = read(a["TEXCOORD_0"])
                    normals = read(a["NORMAL"])
                    assert all(np.isfinite(v).all() for v in [vertices, uv, normals])
                    inds = read(part["indices"]).reshape(-1, 3)
                    info["triangles"] += len(inds)
                    points.append(vertices)
                    mat = g["materials"][part["material"]]["name"]
                    x, y, z = vertices.T
                    if mat in ("CardFront", "CardBack", "Masonry"):
                        aa, bb, cc = vertices[inds].transpose(1, 0, 2)
                        fn = np.cross(bb - aa, cc - aa)
                        if mat == "Masonry":
                            # Include all eight facets, not just lintels above the two windows.
                            normals = np.arctan2(fn[:, 0], fn[:, 2]) / (math.pi / 4)
                            assert len(set(np.round(normals).astype(int) % 8)) == 8
                            assert np.linalg.norm(fn, axis=1).sum() / 2 > 94
                            assert np.all((fn[:, [0, 2]] * aa[:, [0, 2]]).sum(1) < 0)
                        else:
                            sign = 1 if mat == "CardFront" else -1
                            close(y, sign * 0.0019)
                            close(normals[:, 1], sign)
                            assert (fn[:, 1] * sign > 0).all()
                            close(uv[:, 0], 0.5 + sign * x / 0.158)
                            close(uv[:, 1], 0.5 + z / 0.278)
                            close(uv.min(0), [0, 0])
                            close(uv.max(0), [1, 1])
                    if mat == "ForestVelvet":
                        close(y.max(), 0.812)
                        close(np.hypot(x, z).max(), 1.04)
                    if node.startswith("Prop_"):
                        assert np.hypot(x, z).min() >= 0.96 - 1e-6
                        assert y.min() >= 0.845 - 1e-6
                    if node == "Observatory" and mat == "Limestone":
                        for px, pz, w in [(-2.05, -1.85, 0.86), (2.05, -1.95, 0.78)]:
                            mask = (
                                (np.abs(x - px) <= w / 2 + 0.001)
                                & (np.abs(z - pz) <= w / 2 + 0.001)
                                & (y < 1.02)
                            )
                            slab = vertices[mask]
                            close(slab[:, 1].max(), 0.98)
                            close(np.ptp(slab, axis=0), [w, 0.98, w])
                    if node == "Scale_Beam" and mat == "Gilt":
                        close(np.ptp(x), 0.58)
                    if node == "DivinationTable" and mat == "Orichalcum":
                        top = np.abs(y - 0.8135) < 1e-6
                        radii = np.hypot(x[top], z[top])
                        for r, w in [(0.62, 0.0045), (0.97, 0.006)]:
                            for edge in [r - w / 2, r + w / 2]:
                                assert np.min(abs(radii - edge)) < 1e-6
                    if node == "DivinationTable":
                        assert y[np.hypot(x, z) <= 0.96].max(initial=0) <= 0.813501
                v = np.concatenate(points)
                if node == "DivinationTable":
                    close(np.max(np.hypot(v[:, 0], v[:, 2])), 1.18)
                    close(v[:, 1].max(), 0.845)
                rec["assetBounds"] = bounds(v)
                rec["worldBounds"] = bounds(world(v))
                positions.append(v)
            for child in ob.get("children", []):
                visit(child, p, node)

        for i in g["scenes"][g.get("scene", 0)]["nodes"]:
            visit(i, np.zeros(3), None)
        assert set(info["nodes"]) == set(expected[name]) and set(anim) <= set(expected[name])
        v = np.concatenate(positions)
        info["bounds"] = bounds(v)
        info["worldBounds"] = bounds(world(v))
        if name == "tarot-card":
            close(v.min(0), [-0.0825, -0.0019, -0.1425])
            close(v.max(0), [0.0825, 0.0019, 0.1425])
            assert [m["name"] for m in g["materials"]] == ["CardFront", "CardBack", "CardGoldEdge"]
            metal = g["materials"][2]["pbrMetallicRoughness"]
            close(metal["metallicFactor"], 0.88)
            close(metal["roughnessFactor"], 0.26)
        elif name != "atelier-room":
            close(v[:, 1].min(), 0)
        if name == "station-cabinet":
            close(np.ptp(v, axis=0), [2.35, 2.75, 0.54])
        if name == "station-armillary":
            for n in anim:
                close(info["nodes"][n]["assetPivot"], [0, 0.56, 0])
        if name == "station-scale":
            for n, t in zip(anim, [[0, 0.62, 0], [-0.26, 0.62, 0], [0.26, 0.62, 0], [0, 0.59, 0]]):
                close(info["nodes"][n]["assetPivot"], t)
        assert info["triangles"] <= tcap and length <= bcap, (name, length, info["triangles"])
        tr += info["triangles"]
        bt += length
    assert sum(len(info["anchors"]) for info in meta["assets"].values()) == 7
    meta["totals"] = {"bytes": bt, "triangles": tr}
    assert tr <= 135000 and bt <= 10000000
    return meta
