import { readFileSync } from 'node:fs'
import { Texture } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

// Node has no browser image decoder. Preserve every node, transform, primitive
// and material in the actual Blender exports while stubbing just bitmap decode.
export async function readModel(name) {
  const data = readFileSync(new URL('../../assets/tarot-atelier/' + name + '.glb', import.meta.url))
  const loader = new GLTFLoader()
  loader.register(() => ({ name: 'test-bitmaps', loadTexture: async () => new Texture() }))
  const asset = await loader.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '')
  return asset.scene
}
