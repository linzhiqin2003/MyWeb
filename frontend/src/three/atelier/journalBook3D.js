import * as T from 'three'
import { journalFontSamples, journalHit, journalSize, journalTexture, paintJournal } from './journalPainter.js'
import { bindJournalShaders } from './journalShaders.js'

const COLUMNS = 21, ROWS = 9

export function isJournalPage(mesh) {
  return mesh.parent?.name === 'Journal_Book' && mesh.material?.name === 'Codex'
}

export function mergeJournalLeaf(source) {
  const geometry = new T.BufferGeometry()
  const { position, uv, normal } = source.attributes
  const base = position.count
  const count = base + COLUMNS * ROWS
  const indices = Array.from(source.index.array)
  const flags = new Float32Array(count)
  flags.fill(1, base)
  geometry.setAttribute('aLeaf', new T.BufferAttribute(flags, 1))
  const edges = [[], []]
  for (let i = 0; i < base; i++) {
    if (uv.getX(i) < 0.5 || (uv.getX(i) === 0.5 && normal.getX(i) > 0)) continue
    edges[uv.getY(i)][Math.round((uv.getX(i) * 2 - 1) * (COLUMNS - 1))] = i
  }
  // Interpolate between the actual top and bottom edges, including the small
  // asymmetry of the binding. No runtime vertex buffer updates are needed.
  for (const key of ['position', 'normal', 'uv']) {
    const attr = source.getAttribute(key), size = attr.itemSize
    const values = new Float32Array(count * size)
    values.set(attr.array)
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLUMNS; x++) {
      const i = base + y * COLUMNS + x
      for (let k = 0; k < size; k++) {
        values[i * size + k] = T.MathUtils.lerp(attr.getComponent(edges[0][x], k),
          attr.getComponent(edges[1][x], k), y / (ROWS - 1))
      }
      if (key === 'position' && x && y) {
        indices.push(i - COLUMNS - 1, i - 1, i, i, i - COLUMNS, i - COLUMNS - 1)
      }
    }
    geometry.setAttribute(key, new T.BufferAttribute(values, size))
  }
  geometry.setIndex(indices)
  geometry.setDrawRange(0, source.index.count)
  return geometry
}

function paperBump() {
  const data = new Uint8Array(128 * 128)
  for (let i = 0; i < data.length; i++) {
    data[i] = Math.random() * 165 + (data[i - 1] || 0) * 0.35
  }
  const bump = new T.DataTexture(data, 128, 128, T.RedFormat)
  bump.wrapS = bump.wrapT = T.RepeatWrapping
  bump.repeat.set(7, 5)
  bump.magFilter = bump.minFilter = T.LinearFilter
  bump.needsUpdate = true
  return bump
}

export function createJournalBook(mesh, { audio, maxAniso = 1, reduced = { matches: false } } = {}) {
  const original = mesh.geometry, chart = mesh.material
  const vellum = mesh.parent.children.find(m => m.material?.name === 'Vellum')?.material.map?.image
  const geometry = mesh.geometry = mergeJournalLeaf(original)
  const material = mesh.material = chart.clone()
  material.side = T.DoubleSide
  material.roughness = 0.74
  material.bumpMap = paperBump()
  material.bumpScale = 0.052
  const p = geometry.attributes.position
  const offset = original.attributes.position.count
  const top = new T.Vector3().fromBufferAttribute(p, offset)
  const up = top.sub(new T.Vector3().fromBufferAttribute(p, offset + COLUMNS * (ROWS - 1))).normalize()
  const u = bindJournalShaders(material, new T.Vector3(1, 0, 0).cross(up))
  const images = new Map(), fontSlices = new Set()
  let state, buffers, size = journalSize(false, 'high'), dirty = false, disposed = false
  let turn = 0, reveal = 0, fade = 0, delay = 0, revealFrom = 0

  function repaint() {
    dirty = false
    const texture = buffers[0]
    paintJournal(texture.image.getContext('2d'), state, images, vellum)
    texture.needsUpdate = true
  }

  function allocate() {
    buffers = [journalTexture(size, maxAniso), journalTexture(size, maxAniso)]
    repaint()
    // Prime both canvas contexts and both GPU slots on entry. Otherwise the
    // first gesture pays for a new backing store and the first text raster.
    buffers[1].image.getContext('2d').drawImage(buffers[0].image, 0, 0)
    u.uSpread.value = buffers[0]
    u.uPrevious.value = buffers[1]
  }

  function loadFonts(next) {
    if (!document.fonts?.load) return
    const pending = []
    for (const [spec, sample] of journalFontSamples(next)) {
      if (!sample) continue
      const chars = Array.from(new Set(Array.from(sample))).join('')
      const key = spec + '|' + chars
      if (fontSlices.has(key)) continue
      fontSlices.add(key)
      if (!document.fonts.check(spec, chars)) pending.push(document.fonts.load(spec, chars))
    }
    if (!pending.length) return
    Promise.allSettled(pending).then(results => {
      if (state && !disposed && results.some(r => r.status === 'fulfilled' && r.value?.length)) {
        dirty = true
      }
    })
  }

  function loadThumbnails() {
    for (const card of state.current?.cards || []) {
      if (!card.img || images.has(card.img)) continue
      const image = new Image()
      images.set(card.img, image)
      image.onload = () => {
        if (state?.current?.cards?.some(c => c.img === card.img)) dirty = true
      }
      image.src = '/cards/' + card.img
    }
  }

  function hover(rect) {
    if (rect) u.uHoverRect.value.fromArray(rect)
    else u.uHoverRect.value.set(0, 0, 0, 0)
  }

  function endTurn() {
    geometry.setDrawRange(0, original.index.count)
    u.uTurnDir.value = u.uTurnProgress.value = turn = 0
  }

  function releasePages() {
    u.uPrevious.value = u.uSpread.value = chart.map
    buffers?.forEach(texture => texture.dispose())
    buffers = null
  }

  function quality(mobile, level) {
    const next = journalSize(mobile, level)
    if (size?.[0] === next[0]) return
    size = next
    if (state) {
      endTurn()
      releasePages()
      allocate()
    }
  }

  function show(next) {
    if (disposed) return
    const opening = !state
    const move = !opening && next.turn !== state.turn && !reduced.matches
    const edited = !opening && (next.entries !== state.entries || next.revision !== state.revision)
    const changed = opening || edited || next.index !== state.index || next.spread !== state.spread
    state = next
    fade = 0
    hover()
    if (opening) {
      revealFrom = 0
      delay = reduced.matches ? 0 : 0.4
      u.uOpen.value = u.uInkReveal.value = reveal = reduced.matches ? 1 : 0
      if (document.fonts?.status === 'loading') document.fonts.ready.then(() => { if (state) dirty = true })
    }
    if (edited && !move && u.uTurnDir.value) {
      endTurn()
      reveal = u.uInkReveal.value = 1
    }
    if (move) {
      if (!u.uTurnDir.value) audio?.playPageTurn()
      turn = 0
      u.uTurnDir.value = next.dir
      u.uTurnProgress.value = 0
      u.uInkReveal.value = revealFrom = 0.62
      reveal = delay = 0
      geometry.setDrawRange(0, geometry.index.count)
    }
    if (changed) {
      loadThumbnails()
      loadFonts(next)
      if (!buffers) allocate()
      else {
        if (move) {
          buffers.reverse()
          u.uSpread.value = buffers[0]
          u.uPrevious.value = buffers[1]
        }
        repaint()
      }
    } else if (move) {
      // A mobile pan can reveal the other half of the exact same painting.
      u.uPrevious.value = u.uSpread.value
    }
  }

  function hide() {
    if (!state) return
    state = null
    endTurn()
    hover()
    for (const image of images.values()) image.onload = null
    images.clear()
    dirty = false
    fade = reduced.matches ? 0 : u.uOpen.value
    if (!fade) {
      u.uInkReveal.value = u.uOpen.value = 0
      releasePages()
    }
  }

  function tick(dt, still) {
    if (fade) {
      fade = still ? 0 : Math.max(0, fade - dt / 0.35)
      u.uOpen.value = fade
      u.uInkReveal.value = fade
      if (!fade) releasePages()
      return
    }
    if (!state) return
    if (dirty) repaint()
    if (delay > 0) {
      const wait = Math.min(delay, dt)
      delay = still ? 0 : delay - wait
      if (delay > 0) return
      dt -= wait
    }
    if (u.uTurnDir.value) {
      const remaining = (1 - turn) * 0.55
      turn = still ? 1 : Math.min(1, turn + dt / 0.55)
      u.uTurnProgress.value = T.MathUtils.smoothstep(turn, 0, 1)
      if (turn < 1) return
      dt = Math.max(0, dt - remaining)
      endTurn()
    }
    if (reveal < 1) {
      reveal = still ? 1 : Math.min(1, reveal + dt / 0.35)
      u.uOpen.value = Math.max(u.uOpen.value, Math.min(1, 3 * reveal))
      u.uInkReveal.value = T.MathUtils.lerp(revealFrom, 1, reveal)
    }
  }

  return {
    mesh, show, hide, hover, tick, quality,
    get leaving() { return fade > 0 },
    hit(ray, hits) {
      if (!state || u.uTurnDir.value || delay > 0) return
      ray.intersectObject(mesh, false, hits)
      return journalHit(hits[0]?.uv, state)
    },
    dispose() {
      disposed = true
      hide()
      releasePages()
      material.bumpMap.dispose()
      material.dispose()
      geometry.dispose()
      mesh.geometry = original
      mesh.material = chart
    },
  }
}
