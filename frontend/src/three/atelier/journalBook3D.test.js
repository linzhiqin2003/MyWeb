import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { readModel } from './modelFixture.js'
import { createAtelierCamera } from './atelierCamera.js'
import { createJournalBook, isJournalPage, mergeJournalLeaf } from './journalBook3D.js'
import { journalHit, journalSize, journalText, journalTexture, paintJournal } from './journalPainter.js'

const { cards, spreads } = JSON.parse(readFileSync(new URL('../../data/tarotFallback.json', import.meta.url)))
const entries = [
  { question: '旧问', interpretation: '旧版解读' },
  { schema: 2, silent: true, question: '不要印出', beats: [{ text: '逐张解牌' }], synthesis: '合起来看' },
  {
    schema: 3, spreadNameCn: '是非一问', verdict: 'lean_yes', question: '可以启程吗？',
    folio: { overview: '全局', closing_note: '明日再会' }, followups: [{}], clarifier: {},
  },
]
function state(index, turn = 0) {
  return { entries, current: entries[index], rows: entries, start: 0, page: 0, pages: 2, index, turn, dir: 1 }
}

async function pages() {
  const lectern = await readModel('station-lectern')
  lectern.position.set(2.18, 0, 0.25)
  lectern.rotation.y = -1.36
  lectern.updateMatrixWorld(true)
  return lectern.getObjectByName('Journal_Book').children.find(isJournalPage)
}

function canvas() {
  const calls = []
  const c = new Proxy({
    calls, createLinearGradient: () => ({ addColorStop() {} }),
    measureText(s) { return { width: Array.from(s).length * 58 } },
  }, {
    get(target, key) { return target[key] ?? ((...args) => calls.push([key, ...args])) },
  })
  c.canvas = { getContext: () => c, width: 2048, height: 1336 }
  return c.canvas
}

test('one indexed, ungrouped Codex geometry preserves UVs and appends only a 20 × 8 leaf', async () => {
  const { geometry: glb } = await pages()
  const geometry = mergeJournalLeaf(glb)
  assert.equal(geometry.groups.length, 0)
  assert.deepEqual(geometry.drawRange, { start: 0, count: 240 })
  assert.deepEqual(geometry.index.array.slice(0, 240), glb.index.array)
  assert.equal(geometry.index.count, 1200)
  assert.equal(geometry.attributes.position.count, 84 + 189)
  const { aLeaf } = geometry.attributes
  for (let i = 0; i < geometry.index.count; i++) assert.equal(aLeaf.getX(geometry.index.getX(i)), Number(i >= 240))
  for (const key of ['position', 'uv', 'normal']) {
    const src = glb.attributes[key].array, dst = geometry.attributes[key].array
    assert.deepEqual(dst.slice(0, src.length), src)
    assert.ok(dst.every(Number.isFinite))
  }
  assert.equal(geometry.attributes.uv.getY(84), 0)
  assert.equal(geometry.attributes.uv.getY(272), 1)
  geometry.dispose()
})

for (const [w, h, min, max] of [[320,568,275,288], [390,844,340,358], [768,1024,350,368], [1280,800,337,353]]) {
  test('frameJournal projects the curved GLB with HUD and tap clearance at ' + w + ' × ' + h, async () => {
    const mesh = await pages()
    mesh.geometry = mergeJournalLeaf(mesh.geometry)
    const camera = new T.PerspectiveCamera(50, w / h, 0.035, 19)
    const pointer = new T.Vector2()
    const rail = createAtelierCamera(camera, pointer)
    rail.setViewport({ includeStationBounds: () => assert.fail('old station envelope') }, w, h)
    rail.focus('journal', w <= 768)
    const safe = w <= 768 ? 66 : 82, top = h - (w <= 768 ? 60 : 72)
    rail.setDialogueBounds({ safe, top })
    for (const mode of w < 640 ? ['index', 'detail'] : ['spread']) {
      rail.frameJournal(mesh, mode)
      rail.tick(0.016, true)
      camera.updateMatrixWorld()
      const { uv, position, aLeaf } = mesh.geometry.attributes
      const corners = new Map()
      for (let i = 0; i < uv.count; i++) {
        if (aLeaf.getX(i)) continue
        const u = uv.getX(i)
        if ((mode === 'index' && u > 0.5) || (mode === 'detail' && u < 0.5)) continue
        const p = new T.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).project(camera)
        const x = (1 + p.x) * w / 2, y = (1 - p.y) * h / 2
        assert.ok(x >= 16 && x <= w - 16)
        assert.ok(y >= safe && y <= top - 20)
        corners.set(u + '/' + uv.getY(i), { x, y })
      }
      for (const u of mode === 'spread' ? [0, 0.5] : [mode === 'index' ? 0 : 0.5]) {
        for (const v of [0, 1]) {
          const projected = corners.get(u + 0.5 + '/' + v).x - corners.get(u + '/' + v).x
          assert.ok(projected >= min && projected <= max, String(projected))
          assert.ok(projected * 56 / 1024 >= 15)
        }
        const pageHeight = corners.get(u + '/1').y - corners.get(u + '/0').y
        assert.ok(pageHeight * 192 / 1336 > 44)
      }
      const pose = camera.matrixWorld.clone()
      pointer.set(1, -1)
      rail.tick(1, false)
      camera.updateMatrixWorld()
      assert.ok(camera.matrixWorld.equals(pose))
    }
  })
}

test('UV targets distinguish 5 rows, gutter, page corners, folio, and the empty invitation', () => {
  const s = { ...state(1), rows: Array(5), page: 1, pages: 3, start: 5 }
  const at = (x, y) => journalHit({ x, y }, s)
  for (let i = 0; i < 5; i++) {
    const y = (300 + 192 * i) / 1336
    const item = at(.25, y)
    assert.equal(item.kind, 'entry')
    assert.equal(item.index, i + 5)
    assert.ok(item.rect[1] < y && y < item.rect[3])
    assert.equal(at(.46, y), undefined)
    assert.equal(at(.56, y), undefined)
  }
  assert.deepEqual(at(.1, .93), { kind: 'page', index: -1 })
  assert.deepEqual(at(.375, .93), { kind: 'page', index: 1 })
  assert.equal(at(.7, .51).kind, 'folio')
  s.page = 2
  s.rows = entries
  assert.equal(at(.375, .93), undefined)
  assert.equal(at(.25, .8), undefined)
  s.current = null
  assert.equal(at(.7, .51), undefined)
  assert.equal(at(.77, .72).kind, 'begin')
})

test('paintJournal renders saved v1, v2 and v3 text, including silent, verdict and additions', () => {
  for (const [index, expected] of [
    [0, ['旧版解读']], [1, ['默念一问', '逐张解牌', '合起来看']],
    [2, ['倾向是', '全局', '明日再会', '续谈 1 则　补牌一张']], [3, ['有些问题，', '去起一局 →']],
  ]) {
    const c = canvas().getContext()
    paintJournal(c, state(index))
    const labels = c.calls.filter(([key]) => key === 'fillText').map(([, text]) => text)
    for (const line of expected) assert.ok(labels.includes(line), line)
    assert.ok(!labels.includes('不要印出'))
    assert.ok(!labels.join('').includes('\u25cf'))
    assert.ok(c.calls.some(([key]) => key === 'quadraticCurveTo'))
  }
  const fallback = { opening: '开场', advice: '结语', summary: '摘要', folio: { card_notes: [{ text: '牌意' }] } }
  assert.equal(journalText(fallback).excerpt, '牌意')
  delete fallback.folio
  assert.equal(journalText(fallback).excerpt, '开场')
  assert.equal(journalText(fallback).closing, '结语')
  delete fallback.opening
  assert.equal(journalText(fallback).excerpt, '摘要')
})

test('paintJournal uses real layout positions, crossed and reversed card rotations for all spreads', () => {
  for (const spread of spreads) {
    const c = canvas().getContext()
    const drawn = cards.slice(0, spread.card_count).map((card, i) => ({ ...card, reversed: i === 0 }))
    const images = new Map(drawn.map(card => [card.img, { naturalWidth: 100 }]))
    paintJournal(c, { ...state(0), current: { ...entries[0], cards: drawn }, spread }, images)
    assert.equal(c.calls.filter(([key]) => key === 'drawImage').length, drawn.length)
    const rotations = c.calls.filter(([key]) => key === 'rotate').map(([, a]) => a)
    assert.ok(rotations.includes(Math.PI))
    if (spread.name === 'celtic_cross') {
      const centers = c.calls.filter(([key, , y]) => key === 'translate' && y > 340 && y < 680)
      assert.ok(centers.some(([, x, y], i) => centers.slice(i + 1).some(([, a, b]) => x === a && y === b)))
    }
  }
})

test('PBR book reuses both textures across 40 switches, changes tier, restores chart and disposes', async t => {
  globalThis.document = { createElement: canvas }
  t.after(() => { delete globalThis.document })
  for (const [mobile, level, expected] of [[false, 'high', [2048,1336]], [true, 'high', [1536,1002]], [false, 'low', [1024,668]]]) {
    const size = journalSize(mobile, level)
    assert.deepEqual(size, expected)
    const tex = journalTexture(size, 16)
    assert.equal(tex.colorSpace, T.SRGBColorSpace)
    assert.equal(tex.flipY, false)
    assert.equal(tex.anisotropy, 4)
    assert.equal(tex.minFilter, T.LinearMipmapLinearFilter)
    assert.equal(tex.magFilter, T.LinearFilter)
    tex.dispose()
  }
  const mesh = await pages(), original = mesh.geometry, chart = mesh.material
  const reduced = { matches: false }
  let sounds = 0
  const book = createJournalBook(mesh, { audio: { playPageTurn() { sounds++ } }, reduced, maxAniso: 2 })
  assert.ok(mesh.material.isMeshStandardMaterial && !mesh.material.transparent)
  assert.equal(mesh.material.map, chart.map)
  assert.equal(mesh.material.side, T.DoubleSide)
  const shader = { ...T.ShaderLib.standard, uniforms: {} }
  mesh.material.onBeforeCompile(shader)
  const u = shader.uniforms
  assert.match(shader.vertexShader, /turnLeaf\(objectNormal\)/)
  assert.match(shader.fragmentShader, /journalInk\(vMapUv\)/)
  book.quality(false, 'high')
  book.show(state(0))
  book.tick(1, false)
  const resources = [mesh.material, mesh.geometry, mesh.material.bumpMap, u.uSpread.value, u.uPrevious.value]
  const released = []
  for (const obj of resources) obj.addEventListener('dispose', () => released.push(obj))
  const versions = resources.slice(3).map(v => v.version)
  for (let i = 0; i < 120; i++) {
    book.hover([0, .1, .4, .3])
    book.tick(1 / 60, false)
  }
  assert.deepEqual(versions, resources.slice(3).map(v => v.version))
  for (let i = 1; i <= 40; i++) {
    const previous = u.uSpread.value
    book.show(state(i % 3, i))
    assert.equal(u.uPrevious.value, previous)
    assert.ok(resources.slice(3).includes(u.uSpread.value))
    assert.equal(mesh.geometry.drawRange.count, 1200)
    book.tick(.275, false)
    assert.equal(u.uTurnProgress.value, .5)
    book.tick(.275, false)
    assert.equal(mesh.geometry.drawRange.count, 240)
    const landed = u.uInkReveal.value
    book.tick(.175, false)
    assert.ok(u.uInkReveal.value > landed && u.uInkReveal.value < 1)
    book.tick(.175, false)
    assert.equal(u.uInkReveal.value, 1)
  }
  assert.equal(sounds, 40)
  book.quality(true, 'low')
  assert.equal(released.length, 2)
  assert.equal(u.uSpread.value.image.width, 1024)
  book.hide()
  book.tick(.175, false)
  assert.ok(book.leaving && u.uOpen.value > 0 && u.uOpen.value < 1)
  book.tick(.2, false)
  assert.equal(u.uOpen.value, 0)
  assert.equal(u.uSpread.value, chart.map)
  assert.equal(u.uPrevious.value, chart.map)
  reduced.matches = true
  book.show(state(0))
  book.show(state(1, 1))
  assert.equal(u.uInkReveal.value, 1)
  assert.equal(mesh.geometry.drawRange.count, 240)
  assert.equal(sounds, 40)
  book.hide()
  assert.equal(u.uOpen.value, 0)
  book.dispose()
  assert.equal(released.length, 5)
  assert.equal(mesh.material, chart)
  assert.equal(mesh.geometry, original)
})
