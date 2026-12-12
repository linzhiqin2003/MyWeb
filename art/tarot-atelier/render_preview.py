"""EEVEE proof sheets, using only reimported GLBs and the site's card art."""

import bpy
from math import cos, pi, sin
from craft import BASE, I, M, Mesh, O, OUT, T, V, Y, Z, bl, empty, material
import struct


PUBLIC = BASE.parents[1] / "frontend/public"
SHOTS = [
    "hero-desktop",
    "hero-mobile",
    "closeup-armillary-scale",
    "closeup-cabinet-lectern",
    "closeup-card",
]
C = M.Rotation(pi / 2, 4, "X")


def pose(obj, p, rot=I):
    obj.matrix_world = T(bl(p)) @ C @ rot @ C.inverted()


def camera(s, eye, target, lens, mobile=False, focus_offset=None):
    ob = s.camera
    ob.location = bl(eye)
    ob.rotation_euler = (bl(target) - bl(eye)).to_track_quat("-Z", "Y").to_euler()
    ob.data.lens = lens
    ob.data.dof.use_dof = False
    if focus_offset is not None:
        ob.data.dof.use_dof = True
        ob.data.dof.focus_distance = (bl(target) - bl(eye)).length + focus_offset
        ob.data.dof.aperture_fstop = 2.2
    s.render.resolution_x, s.render.resolution_y = (720, 1280) if mobile else (1280, 720)


def light(name, loc, energy, color, r, target=None, shadow=True):
    d = bpy.data.lights.new(name, "AREA" if target else "POINT")
    d.color = color
    d.energy = energy
    d.use_shadow = shadow
    ob = bpy.data.objects.new(name, d)
    bpy.context.collection.objects.link(ob)
    ob.location = bl(loc)
    if target:
        d.shape = "DISK"
        d.size = r
        ob.rotation_euler = (bl(target) - bl(loc)).to_track_quat("-Z", "Y").to_euler()
    else:
        d.shadow_soft_size = r
    return ob


def settings(draft):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "BLENDER_EEVEE"
    s.eevee.taa_render_samples = 6 if draft else 48
    s.eevee.use_fast_gi = True
    s.eevee.fast_gi_distance = 0.32
    s.eevee.volumetric_tile_size = "4"
    s.eevee.volumetric_samples = 56
    s.eevee.use_volumetric_shadows = True
    s.eevee.fast_gi_quality = 0.75
    s.eevee.shadow_pool_size = "1024"
    s.eevee.shadow_ray_count = 3
    s.eevee.shadow_step_count = 10
    s.render.resolution_percentage = 100
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGB"
    s.view_settings.view_transform = "AgX"
    s.view_settings.look = "AgX - Medium High Contrast"
    s.view_settings.exposure = -0.89
    s.world = bpy.data.worlds.new("Dusk")
    s.world.use_nodes = True
    s.world.node_tree.nodes.get("Background").inputs[0].default_value = (0.084, 0.08, 0.115, 1)
    cam = bpy.data.cameras.new("Camera")
    cam.clip_start = 0.008
    s.camera = bpy.data.objects.new("Camera", cam)
    bpy.context.collection.objects.link(s.camera)
    t = bpy.data.node_groups.new("Bloom", "CompositorNodeTree")
    s.compositing_node_group = t
    t.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    layers = t.nodes.new("CompositorNodeRLayers")
    glare = t.nodes.new("CompositorNodeGlare")
    glare.inputs["Type"].default_value = "Fog Glow"
    glare.inputs["Threshold"].default_value = 1.77
    glare.inputs["Strength"].default_value = 1.04
    glare.inputs["Size"].default_value = 0.48
    t.links.new(layers.outputs["Image"], glare.inputs[0])
    t.links.new(glare.outputs[0], t.nodes.new("NodeGroupOutput").inputs[0])
    return s


def load(meta):
    modules = {}
    for name, info in meta["assets"].items():
        before = set(bpy.data.objects)
        result = bpy.ops.import_scene.gltf(filepath=str(OUT / (name + ".glb")), import_pack_images=True)
        assert "FINISHED" in result
        root = empty("Module_" + name)
        modules[name] = root
        for ob in set(bpy.data.objects) - before - {root}:
            if not ob.parent:
                ob.parent = root
        pose(root, info["position"], Y(info["rotationXYZ"][1]))
    bpy.context.view_layer.update()
    fire = material("Flame", "ffac46", emit=146)
    for root in modules.values():
        for ob in list(root.children):
            if not ob.name.startswith("Anchor_"):
                continue
            b = Mesh("Fire")
            b.turn(
                fire.name,
                O,
                [
                    (0, 0.002),
                    (0.007, 0.009),
                    (0.016, 0.0095),
                    (0.024, 0.007),
                    (0.035, 0.005),
                    (0.05, 0.0001),
                ],
                12,
            )
            flame = b.finish()
            flame.parent = ob
            lamp = light("Candlelight", (0, 0.033, 0), 5.2, (1, 0.342, 0.081), 0.046)
            lamp.parent = ob
            lamp.data.use_shadow = False
            lamp.data.use_custom_distance = True
            lamp.data.cutoff_distance = 1.89
    light("Window NW", (-2.8, 3.1, -2.75), 176, (0.29, 0.51, 1), 1.34, (-1.3, 0.88, -1.2))
    light("Window NE", (2.97, 3.33, -2.72), 106, (0.34, 0.56, 1), 1.35, (1.1, 1.31, -1.8))
    light("Soft lantern", (-0.7, 2.64, 0.73), 52, (1, 0.675, 0.412), 1.66, (0, 0.79, -0.61))
    light("Reflected candlelight", (1.95, 1.96, 0.21), 29, (1, 0.632, 0.376), 1.38, (0, 0.98, -1.24))
    light("Warm key on crest", (-1.16, 2.84, -1.24), 21, (1, 0.551, 0.238), 0.88, (0, 1.89, -3.11))
    light("Overhead softbox", (0.09, 3.61, -2.53), 39, (1, 0.7, 0.44), 1.45, (0, 0.86, 0))
    light("Cool edge", (-2.83, 1.82, -0.23), 29, (0.43, 0.61, 1), 0.68, (0, 0.8, 0))
    light("Side sconce", (2.48, 2.22, -1.24), 24, (1, 0.525, 0.24), 0.48, (1.68, 1.4, -2.03))
    light("Archive fill", (0.731, 2.355, -1.599), 25, (1, 0.68, 0.378), 1.34, (-0.2, 1.886, -3.15))
    light("Reading light", (0.36, 1.691, 0.821), 10, (1, 0.838, 0.641), 0.76, (0, 0.804, 0.1))
    bpy.ops.mesh.primitive_cube_add(size=2, location=(0, 0, 2.21))
    volume = bpy.context.object
    volume.scale = (3.7, 3.67, 2.24)
    volume.name = "Atelier air"
    haze = bpy.data.materials.new("Trace of incense")
    haze.use_nodes = True
    tree = haze.node_tree
    tree.nodes.remove(tree.nodes.get("Principled BSDF"))
    node = tree.nodes.new("ShaderNodeVolumeScatter")
    node.inputs["Density"].default_value = 0.0049
    node.inputs["Anisotropy"].default_value = 0.32
    tree.links.new(node.outputs[0], tree.nodes.get("Material Output").inputs["Volume"])
    volume.data.materials.append(haze)
    return modules


def cards():
    model = bpy.data.objects["TarotCard"]
    model.hide_render = True

    def assign(mat, path):
        tree = mat.node_tree
        texture = tree.nodes.new("ShaderNodeTexImage")
        texture.image = bpy.data.images.load(str(PUBLIC / path), check_existing=True)
        shader = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
        tree.links.new(texture.outputs[0], shader.inputs["Base Color"])

    assign(bpy.data.materials["CardBack"], "mystic/tarot-card-back.jpg")
    samples = {}
    for n in ["thesun", "thehermit", "temperance"]:
        data = model.data.copy()
        samples[n] = data
        idx = data.materials.find("CardFront")
        mat = data.materials[idx].copy()
        data.materials[idx] = mat
        assign(mat, "cards/" + n + ".jpeg")

    def deal(label, p, rot=I, down=False):
        o = bpy.data.objects.new("Proof_" + label, samples[label])
        bpy.context.collection.objects.link(o)
        pose(o, p, rot @ (Z(pi) if down else I))
        return o

    return deal


def render(meta, args):
    s = settings("--draft" in args)
    modules = load(meta)
    deal = cards()
    stills = []
    for shot in SHOTS:
        if set(args) & set(SHOTS) and shot not in args:
            continue
        for ob in list(bpy.data.objects):
            if ob.name.startswith(("Proof_", "Studio_")):
                bpy.data.objects.remove(ob, do_unlink=True)
        for k, root in modules.items():
            info = meta["assets"][k]
            pose(root, info["position"], Y(info["rotationXYZ"][1]))
        bpy.data.objects["Atelier air"].hide_render = shot == "closeup-card"
        if shot.startswith("hero"):
            mobile = shot.endswith("mobile")
            spin = Y(0.896) if mobile else I
            if mobile:
                camera(s, spin @ V((0, 1.521, 1.207)), spin @ V((0, 0.834, 0.073)), 36.5, True)
            else:
                camera(s, (-0.383, 1.575, 1.949), (0.081, 1.112, -0.51), 18.05)
            for i, n in enumerate(("thehermit", "thesun", "temperance")):
                deal(
                    n,
                    spin @ V(((i - 1) * (0.19 if mobile else 0.243), 0.816, 0.024 if mobile else 0.266)),
                    spin,
                )
            if mobile:
                for i in range(-5, 6):
                    a = i * 0.145
                    deal(
                        "thesun",
                        spin @ V((0.59 * sin(a), 0.8211, 0.56 - 0.59 * (1 - cos(a)))),
                        spin @ Y(a) @ Z(-0.067),
                        True,
                    )
            else:
                for i in range(-5, 6):
                    a = i * 0.274
                    deal("thesun", (0.796 * sin(a), 0.816, 0.063 - 0.796 * cos(a)), Y(-a), True)
        elif shot == "closeup-armillary-scale":
            pose(modules["station-armillary"], (-0.414, 0.812, -0.022), Y(0.196))
            pose(modules["station-scale"], (0.474, 0.812, 0.08), Y(-0.17))
            camera(s, (0.291, 1.641, 2.118), (0.004, 1.318, 0), 34.4, focus_offset=-0.08)
            light("Studio_Rim", (0.56, 1.724, -0.352), 19, (1, 0.72, 0.44), 0.44, (0, 1.21, 0))
            light("Studio_Glint", (-0.316, 1.762, 0.866), 17, (1, 0.744, 0.499), 0.33, (-0.2, 1.31, 0.1))
        elif shot == "closeup-cabinet-lectern":
            pose(modules["station-lectern"], (1.001, 0, -2.027), Y(-0.291))
            camera(s, (0.766, 1.716, -0.195), (0.29, 1.431, -2.596), 18.47)
            light("Studio_Journal", (0.409, 2.1, -0.91), 28, (1, 0.73, 0.51), 0.65, (0.85, 1, -1.58))
        else:
            deal("thesun", (-0.103, 0.816, 0.098), Y(0.097))
            deal("thehermit", (0.11, 0.816, 0.083), Y(-0.115), True)
            camera(s, (0.11, 1.203, 0.613), (0, 0.815, 0.094), 46)
            light(
                "Studio_Sidelight",
                (-0.464, 1.096, -0.202),
                3.3,
                (1, 0.65, 0.31),
                0.189,
                (0, 0.816, 0.072),
            )
        bpy.context.view_layer.update()
        path = BASE / "renders" / (shot + ".png")
        s.render.filepath = str(path)
        assert bpy.ops.render.render(write_still=True) == {"FINISHED"}
        with path.open("rb") as f:
            header = f.read(24)
        assert header[:8] == b"\x89PNG\r\n\x1a\n"
        assert struct.unpack(">II", header[16:]) == (s.render.resolution_x, s.render.resolution_y)
        stills.append(path.name)
    return stills
