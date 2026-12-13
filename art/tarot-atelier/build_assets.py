"""Blender 5.2 LTS entry point. See README.md for the fast incremental switches."""

import sys, subprocess, shutil, json, os
from pathlib import Path

BASE = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE))
sys.dont_write_bytecode = True
import bpy
from craft import BASE, O, OUT, reset
from room import room
from instruments import armillary, scale, lectern
from cabinet import cabinet
from table import table, card

# Insertion points are given in Three.js coordinates. Bind rotations are baked in the meshes.
ASSETS = {
    "atelier-room": (room, O, 0, 35000, 2800000, []),
    "divination-table": (table, O, 0, 30000, 2400000, []),
    "station-armillary": (
        armillary,
        (-2.05, 0.98, -1.85),
        0,
        15000,
        1200000,
        ["Armillary_RingOuter", "Armillary_RingMid", "Armillary_RingInner", "Armillary_Core"],
    ),
    "station-cabinet": (cabinet, (0, 0, -3.15), 0, 22000, 1800000, ["Cabinet_DrawerActive"]),
    "station-scale": (
        scale,
        (2.05, 0.98, -1.95),
        0,
        12000,
        1000000,
        ["Scale_Beam", "Scale_PanLeft", "Scale_PanRight", "Scale_Pendulum"],
    ),
    "station-lectern": (lectern, (2.18, 0, 0.25), -1.36, 12000, 1000000, []),
    "tarot-card": (card, O, 0, 1500, 150000, ["TarotCard"]),
}


def export(name, fn):
    reset(name)
    fn()
    bpy.context.view_layer.update()
    expected = {
        o.name: (
            [
                round(float(x), 7)
                for x in (
                    o.matrix_world.translation.x,
                    o.matrix_world.translation.z,
                    -o.matrix_world.translation.y,
                )
            ],
            o.parent.name if o.parent else None,
        )
        for o in bpy.context.scene.objects
    }
    # Keep only materials actually referenced. Pack JPEG originals for portable source files.
    for m in list(bpy.data.materials):
        if m.users == 0:
            bpy.data.materials.remove(m)
    for im in list(bpy.data.images):
        if not im.users:
            bpy.data.images.remove(im)
        elif im.source == "FILE":
            im.pack()
    bpy.ops.wm.save_as_mainfile(filepath=str(BASE / "blend" / (name + ".blend")), compress=True)
    path = OUT / (name + ".glb")
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        export_yup=True,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_image_format="AUTO",
        export_extras=name == "atelier-room",
        export_texcoords=True,
        export_normals=True,
        export_draco_mesh_compression_enable=False,
        export_meshopt_compression_enable=False,
    )
    return expected


def summary(meta):
    print("\nGLB (decimal KB)                                               KB     tris   animation")
    for a in meta["assets"].values():
        print(
            f"{a['path']:58} {a['bytes'] / 1000:8.1f} {a['triangles']:8d}   {', '.join(a['animatable']) or '—'}"
        )
    print("TOTAL", meta["totals"])


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    for d in [OUT, BASE / "blend", BASE / "renders"]:
        d.mkdir(parents=True, exist_ok=True)
    if "--preview-only" not in args:
        if "--reuse-maps" not in args:
            py = (
                os.environ.get("ATELIER_PYTHON") or shutil.which("python3") or "/opt/homebrew/bin/python3"
            )
            subprocess.run([py, str(BASE / "materials.py")], check=True)
        expected = {name: export(name, v[0]) for name, v in ASSETS.items()}
        from verify import verify

        meta = verify(ASSETS, expected)
        summary(meta)
        (OUT / "manifest.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n")
    else:
        meta = json.loads((OUT / "manifest.json").read_text())
    if "--no-render" not in args:
        from render_preview import render

        stills = render(meta, args)
        summary(meta)
        print("Verified PNGs:", ", ".join(stills))
