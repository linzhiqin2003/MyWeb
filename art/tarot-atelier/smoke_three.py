"""Optional native GLTFLoader + WebGL2 test in an isolated Playwright Chromium context."""

from pathlib import Path
from playwright.sync_api import sync_playwright
from urllib.parse import urlparse
from mimetypes import guess_type
import json

ROOT = Path(__file__).resolve().parents[2] / "frontend"
ASSETS = ROOT / "src/assets/tarot-atelier"
MANIFEST = json.loads((ASSETS / "manifest.json").read_text())


def route(request):
    name = urlparse(request.request.url).path[1:]
    if not name:
        return request.fulfill(
            content_type="text/html",
            body="""<!doctype html>
        <script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js"}}</script>""",
        )
    path = (ROOT / name).resolve()
    # A worktree may share its dependency directory with the main checkout.
    roots = (ASSETS, (ROOT / "node_modules/three").resolve())
    if not any(path.is_relative_to(base) for base in roots) or not path.is_file():
        return request.abort()
    request.fulfill(path=str(path), content_type=guess_type(name)[0] or "application/octet-stream")


with sync_playwright() as pw:
    chrome = Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    browser = pw.chromium.launch(
        executable_path=str(chrome) if chrome.is_file() else None,
        headless=True,
        args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
    )
    page = browser.new_page()
    errors = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.route("http://atelier.test/**", route)
    page.goto("http://atelier.test/")
    result = page.evaluate(
        """async manifest=>{
        const T=await import('three')
        const {GLTFLoader}=await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js')
        const loader=new GLTFLoader(), scene=new T.Scene(), nodes={}
        function close(actual,p) {
            if (actual.distanceTo(new T.Vector3(...p))>0.000003) throw Error('Mismatch '+actual.toArray()+' vs '+p)
        }
        let textures=0,triangles=0
        for (const [id, asset] of Object.entries(manifest.assets)) {
            const gltf=await loader.loadAsync('/src/assets/tarot-atelier/'+id+'.glb')
            const root=gltf.scene
            root.rotation.fromArray(asset.rotationXYZ)
            root.position.fromArray(asset.position)
            scene.add(root)
            root.updateMatrixWorld(true)
            const box=new T.Box3().setFromObject(root,true)
            close(box.min,asset.worldBounds.min)
            close(box.max,asset.worldBounds.max)
            for (const [name,info] of Object.entries(asset.nodes)) {
                const obj=root.getObjectByName(name)
                if (!obj) throw Error('Missing '+name)
                nodes[name]=obj
                close(obj.getWorldPosition(new T.Vector3()),info.worldPivot)
                if (obj.quaternion.angleTo(new T.Quaternion())>.00001) throw Error('Unexpected rotation '+name)
            }
            root.traverse(o=>{
                if (!o.isMesh) return
                triangles+=o.geometry.index.count/3
                for (const key of ['map','normalMap','metalnessMap','roughnessMap','emissiveMap']) {
                    const img=o.material[key]
                    if (!img) continue
                    if (!img.image.width||img.image.width>1024||!img.image.height||img.image.height>1024) throw Error('Invalid '+key)
                    textures++
                }
            })
        }
        if(triangles!==manifest.totals.triangles) throw Error('Triangle count mismatch')
        nodes.Scale_Beam.rotation.z=.24
        for(const pan of [nodes.Scale_PanLeft,nodes.Scale_PanRight]) {
            pan.rotation.z=-.24
            close(new T.Vector3(0,1,0).applyQuaternion(pan.getWorldQuaternion(new T.Quaternion())),[0,1,0])
            close(pan.getWorldPosition(new T.Vector3()),[2.05+pan.position.x*Math.cos(.24),1.6+pan.position.x*Math.sin(.24),-1.95])
        }
        nodes.Cabinet_DrawerActive.position.z+=.175
        close(nodes.Cabinet_DrawerActive.getWorldPosition(new T.Vector3()),[0,1.661,-2.801])
        for(const name of manifest.assets['station-armillary'].animatable) {
            nodes[name].rotation.y=.66
            close(nodes[name].getWorldPosition(new T.Vector3()),[-2.05,1.54,-1.85])
        }
        const renderer=new T.WebGLRenderer({antialias:false})
        renderer.setSize(480,270)
        const cam=new T.PerspectiveCamera(58,16/9,.01,22)
        cam.position.fromArray(manifest.camera.position)
        cam.lookAt(0,1.1,0)
        nodes.TarotCard.position.y=.816
        scene.add(new T.HemisphereLight(0xffdcbb,0x807570,1.8))
        renderer.render(scene,cam)
        const gl=renderer.getContext()
        if (gl.getError()!==gl.NO_ERROR) throw Error('WebGL error')
        return {revision:T.REVISION,triangles,objects:Object.keys(nodes).length,textures,draws:renderer.info.render.calls}
    }""",
        MANIFEST,
    )
    print(result)
    browser.close()
    assert not errors, errors
