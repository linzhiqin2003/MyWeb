import { SRGBColorSpace, TextureLoader } from 'three'

export const CARD_BACK = '/mystic/tarot-card-back.jpg'

// Share one small piece of stationery across all pending images, including
// the permanently bound fan back. Keep an opaque centre under low moonlight.
function parchment() {
  const canvas = globalThis.document?.createElement('canvas')
  if (!canvas) return null
  canvas.width = 180
  canvas.height = 316
  const ctx = canvas.getContext('2d')
  const wash = ctx.createRadialGradient(86, 129, 8, 90, 158, 185)
  wash.addColorStop(0, '#a16d40')
  wash.addColorStop(0.72, '#744729')
  wash.addColorStop(1, '#492a1a')
  ctx.fillStyle = wash
  ctx.fillRect(0, 0, 180, 316)
  ctx.fillStyle = '#dab36d'
  for (const x of [1, -1]) for (const y of [1, -1]) {
    const u = x > 0 ? 8 : 172, v = y > 0 ? 8 : 308
    ctx.fillRect(u, v, 39 * x, y)
    ctx.fillRect(u, v, x, 39 * y)
    ctx.fillRect(u + 5 * x, v + 5 * y, 15 * x, y)
    ctx.fillRect(u + 5 * x, v + 5 * y, x, 15 * y)
    ctx.fillRect(u + 10 * x, v + 10 * y, 3 * x, 3 * y)
  }
  return canvas
}

// The back is permanently bound to the instanced fan. Only faces compete for LRU space.
export class CardTextureCache {
  constructor({ max = 24, maxAniso = 1, loader = new TextureLoader(), upload } = {}) {
    this.max = Math.max(1, max)
    this.anisotropy = Math.min(4, maxAniso)
    this.loader = loader
    this.upload = upload
    this.faces = new Map()
    this.back = null
  }

  load(url, img) {
    const live = () => (img ? this.faces.get(img) : this.back) === texture
    let allocated = false
    const complete = loaded => {
      if (!live()) return
      // GL texStorage2D is immutable. Release a previously uploaded canvas
      // before uploading a differently sized JPEG to the same material slots.
      if (allocated) texture.dispose()
      texture.onUpdate = null
      texture.image = loaded.image
      texture.needsUpdate = true
      this.upload?.(texture)
    }
    const retry = () => queueMicrotask(() => {
      // ImageLoader clears its failed cache entry after the error callback.
      if (live()) this.loader.load(url, complete)
    })
    const texture = this.loader.load(url, complete, undefined, retry)
    this.placeholder ??= parchment()
    if (this.placeholder && !texture.image) {
      texture.image = this.placeholder
      texture.onUpdate = () => { allocated = true }
      texture.needsUpdate = true
    }
    texture.colorSpace = SRGBColorSpace
    texture.flipY = false
    texture.anisotropy = this.anisotropy
    return texture
  }

  getBack() {
    return this.back ??= this.load(CARD_BACK)
  }

  getFace(img) {
    if (!img) return null
    const texture = this.faces.get(img) || this.load('/cards/' + img, img)
    this.faces.delete(img)
    this.faces.set(img, texture)
    if (this.faces.size > this.max) {
      const oldest = this.faces.keys().next().value
      this.faces.get(oldest).dispose()
      this.faces.delete(oldest)
    }
    return texture
  }

  dispose() {
    this.upload = null
    for (const texture of this.faces.values()) texture.dispose()
    this.faces.clear()
    this.back?.dispose()
    this.back = null
  }
}
