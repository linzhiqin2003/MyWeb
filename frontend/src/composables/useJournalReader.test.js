import test from 'node:test'
import assert from 'node:assert/strict'
import { nextTick, reactive } from 'vue'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { useJournalReader } from './useJournalReader.js'
import { readingLines } from './readingExport.js'

function reader(length = 7) {
  const events = []
  const s = reactive({
    journal: Array.from({ length }, (_, i) => ({ id: i + 1, spreadName: 'single', cards: [{ name: 'Moon' }] })),
    spreads: [{ name: 'single' }], cards: [{ name: 'Moon' }],
    go: id => events.push(id), replay: entry => events.push(entry.id),
  })
  const r = useJournalReader(s)
  function key(key, options = {}) {
    let used = false
    r.key({ key, ...options, preventDefault() { used = true } })
    return used
  }
  return { r, s, events, key }
}

test('index selects five per page, flips once per real change, and never wraps past the ends', () => {
  const { r } = reader(40)
  assert.equal(r.focus, 'index')
  assert.equal(r.pages, 8)
  assert.equal(r.rows.length, 5)
  assert.equal(r.snapshot.spread.name, 'single')
  r.pageBy(-1)
  assert.equal(r.turn, 0)
  for (let i = 1; i < 8; i++) {
    r.act('page', 1)
    assert.equal(r.page, i)
    assert.equal(r.current.id, i * 5 + 1)
    assert.equal(r.dir, 1)
  }
  r.pageBy(1)
  assert.equal(r.turn, 7)
  r.act('entry', 39)
  r.act('entry', 39)
  assert.equal(r.turn, 8)
  assert.equal(r.focus, 'detail')
  r.act('focus', -1)
  assert.equal(r.focus, 'index')
  assert.equal(r.dir, -1)
  assert.equal(r.index, 39)
})

test('arrows, Tab, native buttons, replay, folio, Escape and editing shortcuts coexist', t => {
  const { r, key, events } = reader()
  globalThis.window = { matchMedia: () => ({ matches: true }) }
  t.after(() => { delete globalThis.window })
  assert.ok(!key('Tab'))
  assert.ok(!key('Enter', { target: { closest: s => s === 'button,a' } }))
  assert.ok(!key('ArrowRight', { altKey: true }))
  assert.ok(!key('f', { target: { matches: () => true } }))
  key('ArrowRight')
  key('ArrowDown')
  assert.equal(r.index, 6)
  assert.equal(r.rows.length, 2)
  key('Enter')
  assert.deepEqual(events, [7])
  key('ArrowUp')
  key('ArrowLeft')
  assert.equal(r.index, 0)
  r.act('focus', 1)
  for (const shortcut of [' ', 'f', 'F']) {
    assert.ok(key(shortcut))
    assert.ok(r.folio)
    assert.ok(!key('ArrowDown'))
    key('Escape')
    assert.equal(r.focus, 'detail')
    assert.equal(r.index, 0)
    assert.equal(r.folio, false)
  }
  r.menu = 'export'
  key('Escape')
  assert.equal(r.menu, '')
  key('Escape')
  assert.equal(r.focus, 'index')
  key('Escape')
  assert.deepEqual(events, [7, 'overview'])
})

test('local edits keep selection by id, deleting the last page clamps, clearing opens the invitation', async () => {
  const { r, s, key, events } = reader(6)
  r.select(5)
  s.journal = s.journal.slice(1)
  await nextTick()
  assert.equal(r.current.id, 6)
  assert.equal(r.page, 0)
  const { revision } = r.snapshot
  s.journal[4].followups = [{ text: '追问' }]
  await nextTick()
  assert.ok(r.snapshot.revision > revision)
  r.act('folio')
  s.journal = s.journal.slice(0, 4)
  await nextTick()
  assert.equal(r.current.id, 5)
  assert.equal(r.folio, false)
  s.journal = []
  await nextTick()
  assert.equal(r.focus, 'detail')
  assert.equal(r.current, undefined)
  key('Enter')
  r.act('begin')
  assert.deepEqual(events, ['ritual', 'ritual'])
  s.journal = [{ id: 'first' }]
  await nextTick()
  assert.equal(r.focus, 'index')
  assert.equal(r.index, 0)
})

test('downloadReading uses historical snapshots, exports v1/v2/v3, serializes requests and restores errors', async t => {
  const vite = await createServer({
    root: fileURLToPath(new URL('../../', import.meta.url)), configFile: false,
    server: { middlewareMode: true, ws: false, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true },
  })
  t.after(() => vite.close())
  const { createReadingDownload } = await vite.ssrLoadModule('/src/composables/useTarotAtelier.js')
  const records = [], moon = { name: 'Moon', meanings_shadow: ['夜'] }
  const s = { cards: [moon], result: { cards: [{}] }, drawn: [{ card: { name: 'Sun' } }] }
  const downloadReading = createReadingDownload(s, async () => ({
    exportReading(record, drawn, type) { records.push({ record, drawn, type }) },
  }))
  const cards = [{ name: 'Moon', name_cn: '月亮', reversed: true }, { name: 'unlisted' }]
  const v2 = { schema: 2, cards, beats: [{ text: '第一张' }, { text: '第二张' }], synthesis: '小结' }
  await Promise.all([downloadReading(v2, 'txt'), downloadReading(v2, 'png')])
  assert.equal(records.length, 1)
  assert.equal(records[0].record.interpretation, '第一张\n\n第二张\n\n小结')
  assert.equal(v2.interpretation, undefined)
  assert.equal(records[0].drawn[0].card, moon)
  assert.equal(records[0].drawn[0].reversed, true)
  assert.equal(records[0].drawn[1].card, cards[1])
  await downloadReading({ cards, interpretation: '旧记录' }, 'png')
  assert.equal(records[1].record.interpretation, '旧记录')
  assert.equal(records[1].type, 'png')
  await downloadReading({
    cards, schema: 3, folio: { overview: '总览', card_notes: [{ text: '牌意' }], closing_note: '结语' },
    followups: [{ question: '后来呢', text: '续谈' }], clarifier: { card: cards[0], text: '补牌' },
  }, 'txt')
  const lines = readingLines(records[2].record)
  assert.ok(['总览', '月亮 逆位', '牌意', '结语', '续谈', '补牌'].every(s => lines.includes(s)))
  await downloadReading(s.result, 'png')
  assert.equal(records[3].drawn, s.drawn)
  await createReadingDownload(s, async () => { throw Error('offline') })(v2, 'txt')
  assert.match(s.notice, /导出失败/)
  assert.equal(s.exporting, false)
})
