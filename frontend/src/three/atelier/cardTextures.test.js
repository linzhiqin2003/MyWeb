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

test('pending faces share warm parchment, then reallocate for a decoded retry without changing bindings', async t => {
  const requests = [], fills = [], uploads = []
  const ctx = {
    createRadialGradient: () => ({ addColorStop() {} }),
    fillRect(...args) { fills.push([this.fillStyle, ...args]) },
  }
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) }
  t.after(() => { delete globalThis.document })
  const loader = { load(url, success, _, error) {
    const tex = { dispose() { this.released = true } }
    requests.push({ url, success, error, tex })
    return tex
  } }
  const cache = new CardTextureCache({ loader, upload: tex => uploads.push(tex) })
  const face = cache.getFace('slow.jpg')
  const placeholder = face.image
  assert.equal(cache.getBack().image, placeholder)
  assert.deepEqual([placeholder.width, placeholder.height], [180, 316])
  assert.equal(fills.filter(([color]) => color === '#dab36d').length, 20)
  assert.ok(face.needsUpdate)
  face.onUpdate()
  requests[0].error()
  await Promise.resolve()
  assert.equal(requests[2].url, '/cards/slow.jpg')
  assert.equal(face.image, placeholder)
  const photo = { width: 600, height: 1040 }
  requests[2].success({ image: photo })
  assert.equal(face.released, true)
  assert.equal(face.image, photo)
  assert.equal(cache.getFace('slow.jpg'), face)
  assert.deepEqual(uploads, [face])
  requests[1].error()
  await Promise.resolve()
  requests[3].error?.()
  await Promise.resolve()
  assert.equal(requests.length, 4)
  assert.equal(cache.getBack().image, placeholder)
  cache.dispose()
})

test('eviction and teardown cancel pending retries and stale completions', async () => {
  const pending = []
  const loader = { load(url, success, _, error) {
    pending.push({ success, error })
    return { dispose() {} }
  } }
  const cache = new CardTextureCache({ max: 1, loader, upload: () => assert.fail('stale upload') })
  cache.getFace('a.jpg')
  pending[0].error()
  cache.getFace('b.jpg')
  await Promise.resolve()
  assert.equal(pending.length, 2)
  pending[1].error()
  await Promise.resolve()
  assert.equal(pending.length, 3)
  cache.getBack()
  pending[3].error()
  cache.dispose()
  await Promise.resolve()
  pending[2].success({ image: {} })
  assert.equal(pending.length, 4)
})
