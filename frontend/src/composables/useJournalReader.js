import { computed, reactive, watch } from 'vue'

const PER_PAGE = 5

export function useJournalReader(s) {
  const r = reactive({
    index: 0, focus: 'index', turn: 0, dir: 1, revision: 0, folio: false, menu: '',
    current: computed(() => s.journal[r.index]),
    page: computed(() => Math.floor(r.index / PER_PAGE)),
    pages: computed(() => Math.ceil(s.journal.length / PER_PAGE)),
    start: computed(() => r.page * PER_PAGE),
    rows: computed(() => s.journal.slice(r.start, r.start + PER_PAGE)),
    snapshot: computed(() => ({
      entries: s.journal, rows: r.rows, current: r.current, index: r.index,
      start: r.start, page: r.page, pages: r.pages, focus: r.focus,
      turn: r.turn, dir: r.dir, revision: r.revision,
      spread: r.current && s.spreads.find(item => item.name === r.current.spreadName ||
        (!r.current.spreadName && item.name_cn === r.current.spreadNameCn)),
    })),
  })

  function reset() {
    r.index = 0
    r.focus = s.journal.length ? 'index' : 'detail'
    r.menu = ''
    r.folio = false
  }
  reset()
  watch(() => s.journal, (entries, before) => {
    const selected = before[r.index]?.id
    const found = entries.findIndex(entry => entry.id === selected)
    if (!entries.length || !before.length) reset()
    else if (found >= 0) r.index = found
    else {
      r.index = Math.min(r.index, entries.length - 1)
      r.folio = false
      r.focus = 'index'
    }
    r.menu = ''
    r.revision++
  }, { deep: true })

  function select(index, focus = 'detail') {
    if (!s.journal[index] || (r.index === index && focus === r.focus)) return
    r.dir = index === r.index ? (focus === 'detail' ? 1 : -1) : Math.sign(index - r.index)
    r.index = index
    r.focus = focus
    r.menu = ''
    r.turn++
  }

  function page(delta) {
    select((r.page + delta) * PER_PAGE, 'index')
  }

  function act(kind, index) {
    if (r.folio) return
    r.menu = ''
    if (kind === 'begin') s.go('ritual')
    if (kind === 'entry') select(index)
    if (kind === 'page') page(index)
    if (kind === 'focus') select(r.index, index > 0 ? 'detail' : 'index')
    if (kind === 'folio' && r.current) r.folio = true
  }

  function key(e) {
    if (e.ctrlKey || e.altKey || e.metaKey || e.target?.matches?.('textarea, input, select, [contenteditable]')) return
    if (e.key === 'Escape') {
      if (r.folio) r.folio = false
      else if (r.menu) r.menu = ''
      else if (r.current && r.focus === 'detail' && window.matchMedia?.('(max-width: 639px)').matches) act('focus', -1)
      else s.go('overview')
    } else if (r.folio || r.menu || e.key === 'Tab') return
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') select(r.index + (e.key === 'ArrowUp' ? -1 : 1), r.focus)
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') page(e.key === 'ArrowLeft' ? -1 : 1)
    else if (['Enter', ' '].includes(e.key) && e.target?.closest?.('button,a') && !e.target.closest('ol.journal-index')) return
    else if (e.key === 'Enter') {
      if (!r.current) s.go('ritual')
      else if (r.current.cards?.length && s.cards.length) s.replay(r.current)
      else act('folio')
    } else if ([' ', 'f', 'F'].includes(e.key)) act('folio')
    else return
    e.preventDefault()
  }

  return Object.assign(r, { reset, select, pageBy: page, act, key })
}
