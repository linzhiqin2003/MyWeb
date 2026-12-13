# ARCANA · Candlelit Atelier / 林间观星阁

Run `./run.sh` here with Blender 5.2.3 LTS installed at `/opt/homebrew/bin/blender`. The full build regenerates the JPEG maps with a separate Python 3 interpreter, creates seven packed source files under `blend/`, exports uncompressed glTF 2.0 binaries to `../../frontend/src/assets/tarot-atelier/`, reads the binaries to write `manifest.json`, and renders five EEVEE proofs in `renders/`.

The external Python needs NumPy and Pillow. Set `ATELIER_PYTHON` to select it. The original bake used Python 3.14, NumPy 2.4.2, Pillow 12.1.1, Baskerville and Apple Chancery on macOS. A fallback font can change the engraving layout. For the same plate artwork on a different machine, keep the supplied textures and use `--reuse-maps`.

```sh
./run.sh --no-render
blender -b --factory-startup --python-exit-code 1 -P character/build_tarot_master.py -- --check
python3 verify.py
./run.sh --reuse-maps --no-render
./run.sh --preview-only --draft hero-desktop
./run.sh --preview-only
python3 smoke_three.py
```

The character has its own builder and manifest. Run both builders after a clean checkout. Use `--reuse-maps` only after generating the current maps locally. Running `python3 verify.py` reads the published files without touching them. It compares both manifests with the eight binaries and checks the combined decimal byte and triangle limits, then prints the sum of the individual gzip sizes.

The optional browser test uses Python Playwright, Chrome or Playwright Chromium, and the project's installed Three.js package. It serves files to an isolated headless browser using request interception. It checks loading, image decoding, world bounds, nodes, motion, triangle counts and WebGL rendering. No application server or geometry decoder is needed.

## Working in meters

- All modeling helpers in `craft.py` take Three.js coordinates and convert them to Blender coordinates once at mesh creation. Rest rotations are baked into the vertices. Each module inserts at its own origin.
- Apply the manifest's `position` and `rotationXYZ` to the loaded GLTF scene root. Node `translation` is parent-relative. `assetPivot` includes the parent transform, and `worldPivot` includes the scene placement. Bounds use actual vertex positions.
- `atelier-room` includes the sky shell beyond the octagon and a dark underlay 3 mm below its planks. The walking surface is at Y = 0. The architectural dimensions and interaction sockets are separate from the visual bounds.
- Place a card instance at `sockets.cardCenter` for a 0.6 mm clearance above the brass. Assign site artwork by material name. Set an externally loaded image texture's `flipY = false` and `colorSpace = THREE.SRGBColorSpace`. Clone the front material per distinct card. Roll around local Z by π to show the back with the north edge still pointing toward −Z.
- Use `getObjectByName` on the loaded scene. GLTFLoader groups the material primitives under the named node when a mesh has several materials. Rotate that node around its calibrated pivot.
- Set `Scale_Beam.rotation.z` to the tilt and both pan nodes' local `rotation.z` to its negative. The pendulum has an independent fulcrum. Each armillary part rotates about the same center. Drive `Cabinet_DrawerActive.position.z` from 0.174 to 0.349 for a 175 mm stroke.
- The seven `Anchor_Flame_*` empties locate wick tips. The `Observatory` node holds 16 lamp glass centers as flat XYZ triples in `extras.lampCenters`. The runtime shares one glow batch across both sets. The preview creates lights, flames and a trace of participating media after import. Those effects are independent of the game meshes.

## Proofs

Both hero views use the installed station transforms. The wide camera steps slightly to the left to include the lectern. The vertical camera looks toward the northwest over the fan. For the close-ups the instruments share the velvet table, the lectern moves in front of the cabinet, and the two cards share the same geometry. These arrangements only affect their respective renders. The artwork is loaded from the existing public card and mystic directories at render time.

`verify.py` reads JSON and BIN chunks, follows the node hierarchy, and checks individual and aggregate budgets, face winding, wall coverage, slab dimensions, prop clearance, contact heights, material slots and upright face UVs. `materials.py` packs brass roughness into green and metalness into blue of one JPEG. Blender may report a shared sampler for these two channels. Both use the same repeat settings.
