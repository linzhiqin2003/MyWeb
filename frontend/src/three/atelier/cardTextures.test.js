import test from 'node:test'
import assert from 'node:assert/strict'
import { SRGBColorSpace } from 'three'
import { CardTextureCache, CARD_BACK } from './cardTextures.js'

test('card texture cache loads lazily, promotes hits and disposes evictions exactly once', () => {
  const disposed = [], loads = []
  const loader = { load(url) {
    loads.push(url)
    return { url, dispose() { disposed.push(url) } }
  } }
  const cache = new CardTextureCache({ max: 2, maxAniso: 16, loader })
  assert.equal(loads.length, 0)
  const back = cache.getBack()
  const first = cache.getFace('one.jpg')
  for (const texture of [first, back]) {
    assert.equal(texture.flipY, false)
    assert.equal(texture.colorSpace, SRGBColorSpace)
    assert.equal(texture.anisotropy, 4)
  }
  cache.getFace('two.jpg')
  assert.equal(cache.getFace('one.jpg'), first)
  cache.getFace('three.jpg')
  assert.deepEqual(disposed, ['/cards/two.jpg'])
  assert.equal(cache.getBack(), back)
  assert.equal(loads.length, 4)
  cache.dispose()
  cache.dispose()
  assert.deepEqual(disposed, ['/cards/two.jpg', '/cards/one.jpg', '/cards/three.jpg', CARD_BACK])
})

test('default face budget is 24, independent of the shared back', () => {
  let evictions = 0
  const cache = new CardTextureCache({ maxAniso: 2, loader: { load: () => ({ dispose() { evictions++ } }) } })
  assert.equal(cache.getBack().anisotropy, 2)
  for (let i = 0; i < 78; i++) cache.getFace(i + '.jpg')
  assert.equal(evictions, 54)
  cache.dispose()
  assert.equal(evictions, 79)
})

test('only live selections receive a GPU upload when async preload completes', () => {
  const callbacks = [], uploaded = []
  const cache = new CardTextureCache({
    max: 1,
    loader: { load(url, onLoad) {
      const texture = { url, dispose() {} }
      callbacks.push(() => onLoad(texture))
      return texture
    } },
    upload: texture => uploaded.push(texture.url),
  })
  cache.getFace('removed.jpg')
  cache.getFace('kept.jpg')
  cache.getBack()
  callbacks[0]()
  callbacks[1]()
  cache.dispose()
  callbacks[2]()
  assert.deepEqual(uploaded, ['/cards/kept.jpg'])
})
