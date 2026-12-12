import { SRGBColorSpace, TextureLoader } from 'three'

export const CARD_BACK = '/mystic/tarot-card-back.jpg'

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
    const texture = this.loader.load(url, loaded => {
      if (this.upload && (loaded === this.back || this.faces.get(img) === loaded)) this.upload(loaded)
    })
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
