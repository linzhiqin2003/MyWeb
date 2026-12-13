import { computed, markRaw, onBeforeUnmount, onMounted, provide, reactive, watch } from 'vue'
import bgmUrl from '../assets/tarot-atelier/atelier-bgm.mp3?url'
import { createAtelierAudio } from '../three/atelier/audio.js'
import { observeAtelierViewport } from './atelierViewport.js'
import { useRouter } from 'vue-router'
import { invocationPlan } from '../three/atelier/invocationScript.js'
import { buildReadingStory } from '../three/atelier/storyScript.js'
import { spreadWhisper } from '../three/atelier/spreadRecommend.js'
import { commitTarotReading, consultTarotOracle, offlineScreenplay, loadDailyOracle, loadTarotCatalog } from './useTarotData.js'
import { attachReadingId, loadJournal, saveJournalEntry, clearJournal, removeJournalEntry, snapshotCards } from './useTarotJournal.js'
import { shuffleDeck, rollReversed, positionLabel, VERDICT_META, TONE_META } from './useTarotDeck.js'

import { useJournalReader } from './useJournalReader.js'
import { useOracleIntake } from './useOracleIntake.js'
import { boundary, reasonFor, silentLabel } from '../three/atelier/intake.js'
import { knowledge } from '../three/atelier/oracleRules.js'
import { useOracleConversation } from './useOracleConversation.js'
import { useOracleClarifier } from './useOracleClarifier.js'

export const destinations = [
  ['ritual', '牌阵仪式', 'cards'], ['daily', '今日神谕', 'sun'], ['yesno', '是非一问', 'scale'],
  ['codex', '星图典藏', 'archive'], ['journal', '占卜手记', 'book'],
]
const names = Object.fromEntries(destinations.map(([id, title]) => [id, title]))
const numerals = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十']
const whispers = {
  listen: '夜色沉下来了。今晚，你想看清什么？',
  pick: '别去算第几张。目光在哪张牌背上停住，就伸手请它出来。',
  dealing: '星阵已合。停一停呼吸，我们一张一张揭开。',
  reveal: '轻触牌面，让它自己开口。',
  reading: '轻点桌上任意一张牌，我再为你细看它眼里的光。',
}

export function createReadingDownload(s, load = () => import('./tarotExport.js')) {
  return async function downloadReading(entry, type) {
    if (s.exporting || !entry) return
    s.exporting = true
    try {
      const { exportReading } = await load()
      const cards = entry.cards || []
      const interpretation = entry.schema === 2
        ? [...(entry.beats || []).map(b => b.text), entry.synthesis].filter(Boolean).join('\n\n') || entry.interpretation
        : entry.interpretation
      const drawn = entry === s.result && s.drawn?.length ? s.drawn : cards.map(card => ({
        card: s.cards.find(c => c.name === card.name) || card, reversed: card.reversed,
      }))
      await exportReading({ ...entry, cards, interpretation }, drawn, type)
    } catch { s.notice = '导出失败，请重试。' }
    finally { s.exporting = false }
  }
}

export function useTarotAtelier(props, root, canvas) {
  const router = useRouter()
  let director, listeners, unobserve, bounds, contextLost = false
  let engine, pendingReplay, shuffled, dailyRequest, alive = true
  let prefetch, omitNarrative = false, serial = 0
  let manualSpread = false, inspectionTimer, restoreTimer, journalFallback
  const s = reactive({
    station: props.initialStation, ready: false, stage: 'loading', fallback: false,
    bgmState: 'locked', cue: 'consecrate', paused: false, aligning: false, muted: false, menu: false, hover: '', question: '', phase: 'listen', allow: true,
    indexOpen: false, positionHint: '', composing: false, silent: false, framing: null, intakePending: false, intakeWhisper: '',
    inVeil: computed(() => s.station === 'ritual' ? ['listen', 'frame', 'select'].includes(s.phase)
      : s.station === 'yesno' && !s.drawn.length),
    cards: [], spreads: [], spread: null, drawn: [], daily: null, selected: null,
    journalUnavailable: false, journal: loadJournal(), result: null, expanded: false, busy: false, notice: '', exporting: false,
    storyBeats: [], storyIndex: 0, fullScroll: false, revealCue: '',
    invocation: '', canSkip: false, instantOpening: false, awaitingBeat: false, clarifying: false,
    revealed: computed(() => s.drawn.filter(item => item.revealed).length),
    verdict: computed(() => VERDICT_META[s.result?.verdict]?.label || ''),
    tone: computed(() => TONE_META[s.result?.tone]?.label || ''),
    currentBeat: computed(() => s.storyBeats[s.storyIndex] || null),
    activeTitle: computed(() => s.hover === 'master' ? '塔罗师 LZQ' : names[s.hover] || '林间观星阁'),
    whisper: computed(() => {
      if (s.notice) return s.notice
      if (s.station === 'ritual' && s.phase === 'listen' && s.intakePending && s.intakeWhisper) return s.intakeWhisper
      if (s.busy && s.station === 'daily') return '让它穿过这一圈晨昏。'
      if (s.busy && s.station === 'yesno') return '听听两边的余音。'
      if (s.busy) return '烛火静了下来。'
      if (s.station === 'ritual') {
        if (s.phase === 'select') return s.positionHint || spreadWhisper(s.spread)
        if (s.phase === 'reveal' && s.revealCue) return s.revealCue
        return whispers[s.phase]
      }
      if (s.station === 'overview') return s.hover ? '走近看看' : '夜色正好，来桌边坐坐。'
      return {
        daily: '今天只有这一张脸。点开它，听晨昏之间的回声。',
        yesno: '把心事收成一句是或否，天平会替你显出倾向。',
        journal: '旧日留下的牌阵，随时可以在桌面上重演。',
        codex: '拖动牌面旋转端详，看看光与影的两面。',
      }[s.station]
    }),
    prompt: computed(() => {
      const i = s.drawn.length
      if (s.phase === 'pick') return '抽选第' + numerals[i] + '张 · ' + positionLabel(s.spread, i)
      if (s.phase === 'reveal') return '翻开牌面 · ' + s.revealed + ' / ' + i
      return s.spread?.name_cn
    }),
  })

  const reader = s.reader = useJournalReader(s)
  watch(() => reader.snapshot, state => {
    if (s.ready && s.station === 'journal') engine?.setJournal(state)
  })

  const resetIntake = useOracleIntake(s, phase, spread => {
    if (manualSpread && s.spread) choose(s.spread)
    else choose(spread, false)
  })
  const conversation = useOracleConversation(s)
  const resetClarifier = useOracleClarifier(s, conversation, () => engine, () => shuffled, () => {
    s.storyBeats = storyFor(s.result)
  })

  function applyStoryBeat(index) {
    if (!s.storyBeats.length) {
      engine?.setStoryBeat(null)
      return
    }
    const clamped = Math.max(0, Math.min(s.storyBeats.length - 1, index))
    s.awaitingBeat = false
    s.storyIndex = clamped
    if (!s.expanded) return
    if (s.station !== 'ritual') {
      const spread = s.spreads.find(x => x.name === s.result.spreadName)
      engine?.replayJournalReading(spread, s.result.cards)
    }
    engine?.setStoryBeat(s.storyBeats[clamped], omitNarrative)
  }

  function storyFor(result) {
    return markRaw(buildReadingStory({ result, drawn: s.drawn, spread: s.spread, station: s.station }))
  }

  function startStory(prepared) {
    s.storyBeats = prepared || storyFor(s.result)
    s.fullScroll = false
    if (!s.storyBeats.length) return
    omitNarrative = !s.storyBeats.some(beat => beat.kind === 'narrative')
    s.expanded = true
    applyStoryBeat(0)
  }

  function stepStory(delta = 1) {
    if (!s.storyBeats.length) return
    const next = s.storyIndex + delta
    if (next < 0) return
    if (next >= s.storyBeats.length) {
      if (s.result?.streaming) s.awaitingBeat = true
      return
    }
    applyStoryBeat(next)
  }

  function jumpStory(index) {
    if (!s.storyBeats.length) return
    s.expanded = true
    applyStoryBeat(index)
  }

  function jumpStoryToCard(cardIndex) {
    if (!s.storyBeats.length && s.result) startStory()
    const idx = s.storyBeats.findIndex(b => b.cardIndex === cardIndex)
    if (idx >= 0) {
      s.expanded = true
      applyStoryBeat(idx)
    }
  }

  function closeStory() {
    s.awaitingBeat = false
    s.expanded = false
    s.fullScroll = false
    engine?.setStoryBeat(null)
  }

  function reopenStory() {
    if (!s.result) return
    if (!s.storyBeats.length) startStory()
    else {
      s.expanded = true
      applyStoryBeat(s.storyIndex)
    }
  }

  function setSpeaking(active) {
    engine?.setSpeaking(active)
  }

  function go(id) {
    s.menu = false
    if (s.station === id) { engine?.focusStation(); return }
    router.push({ name: id === 'overview' ? 'tarot' : 'tarot-' + id })
  }

  function cancelDraw() {
    if (prefetch) {
      clearTimeout(prefetch.deadline)
      clearTimeout(prefetch.holdTimer)
      prefetch.controller?.abort()
      director?.stopInvocation()
    }
    prefetch = null
  }

  function reset() {
    cancelDraw()
    resetIntake()
    conversation.reset()
    resetClarifier()
    clearTimeout(inspectionTimer)
    manualSpread = false
    shuffled = null
    s.invocation = ''
    s.canSkip = s.instantOpening = s.awaitingBeat = s.clarifying = false
    s.aligning = false
    engine?.setStoryBeat(null)
    Object.assign(s, {
      menu: false, hover: '', phase: 'listen', question: '', drawn: [], spread: null, allow: true,
      indexOpen: false, positionHint: '', composing: false,
      expanded: false, fullScroll: false, storyBeats: [], storyIndex: 0, revealCue: '',
      busy: false, result: null, notice: '',
    })
  }

  function phase(next) {
    clearTimeout(inspectionTimer)
    s.positionHint = ''
    s.indexOpen = s.composing = false
    s.phase = next
    engine?.setRitualState(next === 'listen' || next === 'frame' ? 'question' : next, s.spread)
  }

  function restart() {
    reset()
    engine?.setTone('serene')
    if (s.station === 'yesno') {
      engine?.setStation('yesno')
      engine?.setYesNoCard(null)
    } else if (s.station === 'daily') {
      engine?.setStation('daily')
      engine?.setDailyCard(null)
    } else phase('listen')
  }

  function choose(spread, manual = true) {
    if (!spread || !s.inVeil || s.station !== 'ritual') return
    manualSpread = manual
    if (manual && s.silent) s.notice = ''
    if (spread !== s.spread) s.allow = spread.allow_reversed !== false
    s.spread = spread
    phase('select')
  }

  function cycleSpread(delta) {
    if (s.phase !== 'select' || s.menu || s.indexOpen || s.composing) return
    const n = s.spreads.length
    choose(s.spreads[(s.spreads.indexOf(s.spread) + delta + n) % n])
  }

  function shuffle() {
    if (!s.spread || s.phase !== 'select' || !s.cards.length) return
    if (!s.silent && !s.question.trim()) return s.editQuestion()
    if (reasonFor(s.question) === 'crisis') return phase('listen')
    s.notice = ''
    shuffled = shuffleDeck(s.cards)
    s.cue = 'consecrate'
    phase('shuffle')
    if (s.fallback) ceremonyDone('shuffle')
  }

  function ceremonyDone(kind, id) {
    if (kind === 'shuffle' && s.phase === kind) phase('pick')
    if (kind === 'dealing' && s.phase === kind) phase('reveal')
    if (kind === 'reveal' && s.phase === kind && s.revealed === s.drawn.length) {
      beginInvocation(prefetch)
    }
    if (kind === 'invoke' && id === prefetch?.id && s.phase === 'invoke') releaseReading(prefetch)
    if (kind === 'daily' && s.aligning) {
      s.aligning = false
      const { card, reversed } = s.daily
      s.drawn = [{ card, reversed, revealed: true }]
    }
    if (prefetch?.signalled && id === prefetch.id && kind === prefetch.companion) {
      if (kind === 'yesno') s.drawn[0].revealed = true
      releaseReading(prefetch)
    }
  }

  function pickNext() {
    const index = engine?.availableIndex() ?? shuffled.findIndex((_, i) => !s.drawn.some(d => d.source === i))
    if (index >= 0) pick(index)
  }

  function pick(index) {
    if (!shuffled || s.phase !== 'pick' || s.drawn.length >= s.spread.card_count) return
    const used = item => s.drawn.some(d => d.card.name === item.name)
    const card = used(shuffled[index]) ? shuffled.find(c => !used(c)) : shuffled[index]
    if (engine && !engine.placeCard(index, card)) return
    s.drawn.push({ card, reversed: rollReversed(s.allow), revealed: false, source: index })
    if (s.drawn.length === s.spread.card_count) {
      prepareDraw()
      phase('dealing')
      if (s.fallback) ceremonyDone('dealing')
    }
  }

  function undo(index = s.drawn.length - 1) {
    if (!s.drawn[index] || s.drawn.some(item => item.queued || item.revealed) || s.busy) return
    cancelDraw()
    s.drawn.splice(index, 1)
    phase('pick')
    engine?.undoCard(index)
  }

  function reveal(index, delay = 0) {
    const item = s.drawn[index]
    if (!item || item.queued || item.revealed || s.phase !== 'reveal') return
    item.queued = true
    if (s.fallback) {
      revealed(index)
      ceremonyDone('reveal')
    } else engine.revealCard(index, item.card, item.reversed, delay)
  }

  function revealed(index) {
    const item = s.drawn[index]
    if (!item || s.phase !== 'reveal') return
    item.revealed = true
    const pos = positionLabel(s.spread, index)
    const name = item.card.name_cn || item.card.name
    const hint = knowledge(item.card.name)?.flip_cue || '请看牌面上的光影。'
    s.revealCue = `${pos}翻出了「${name}」${item.reversed ? '（逆位）' : ''}——${hint}`
  }

  function revealAll() {
    let delay = 0
    s.drawn.forEach((item, i) => {
      if (item.queued || item.revealed) return
      reveal(i, delay)
      delay += 0.26
    })
  }

  function turnDaily() {
    if (!s.daily || s.aligning || s.drawn.length) return
    s.aligning = true
    if (s.fallback) ceremonyDone('daily')
    else engine.alignArmillary(s.daily)
  }

  function askYesNo() {
    if (!s.question.trim() || s.busy || s.drawn.length || !s.cards.length) return
    s.notice = boundary(s.question)
    if (reasonFor(s.question) === 'crisis') return
    const card = shuffleDeck(s.cards)[0]
    const reversed = rollReversed()
    s.drawn = [{ card, reversed, revealed: false }]
    consult()
  }

  function snapshotDraw() {
    // Ritual prefetch and /commit/ share this snapshot. Keep the seated
    // ceremony while asking the oracle for a real verdict, including offline.
    const mode = s.station === 'ritual' && s.spread?.name === 'yes_no' ? 'yesno' : s.station
    const spread = s.spread || s.spreads.find(x => x.name === (mode === 'yesno' ? 'yes_no' : 'single_card'))
    const silent = mode !== 'daily' && s.silent
    const question = silent ? '' : mode === 'daily' ? '今日指引 · ' + s.daily.date : s.question.trim()
    const cards = snapshotCards(s.drawn, spread)
    return {
      request: { question, silent, cards, spreadType: spread.name, mode, allowReversed: s.allow },
      journal: { question: silent ? silentLabel : question, silent, cards, mode, allowReversed: s.allow, spreadName: spread.name, spreadNameCn: s.spread?.name_cn || names[mode] },
    }
  }

  function planFor(ticket) {
    const data = ticket.result || ticket.partial
    return invocationPlan(ticket.journal.spreadName, ticket.journal.cards, data, ticket.replay)
  }

  function beginInvocation(ticket) {
    if (!ticket || ticket !== prefetch || ticket.started) return
    ticket.started = true
    s.phase = 'invoke'
    s.busy = !ticket.openingReady
    const plan = planFor(ticket)
    ticket.lines = plan.lines
    s.invocation = plan.lines[0]
    if (!engine) return releaseReading(ticket)
    ticket.reduced = engine.beginInvocation(plan, ticket.id, !!ticket.openingReady, s.spread)
    s.canSkip = !!(ticket.openingReady || ticket.reduced)
  }

  function invocationCue(id, act) {
    const ticket = prefetch
    if (!ticket || id !== ticket.id || s.phase !== 'invoke') return
    s.invocation = act === 3 ? '有些话，值得慢一点说。' : ticket.lines[act]
    if (act === 3 && !ticket.openingReady) ticket.holdTimer = setTimeout(() => timeout(ticket), 4000)
  }

  function skipInvocation() {
    if (s.phase !== 'invoke' || !s.canSkip || !prefetch || prefetch.skipped) return
    prefetch.skipped = true
    s.canSkip = false
    engine?.skipInvocation()
  }

  function openingReady(ticket) {
    if (ticket.openingReady) return
    ticket.openingReady = true
    clearTimeout(ticket.deadline)
    clearTimeout(ticket.holdTimer)
    if (ticket.companion) return signalCompanion(ticket)
    if (ticket.started && !ticket.released) {
      s.busy = false
      s.canSkip = !ticket.skipped && !s.fallback
      if (engine) engine.notifyOpeningReady(ticket.id)
      else releaseReading(ticket)
    }
  }

  function refreshStory(beats) {
    const current = s.currentBeat?.id
    const index = beats.findIndex(beat => beat.id === current)
    // A final fallback can differ from the validated captions already read.
    // Keep the live subtitle and page intact without editing the signed result.
    if (index >= 0 && beats[index].text !== s.currentBeat.text)
      beats[index] = { ...beats[index], text: s.currentBeat.text }
    s.storyBeats = beats
    s.storyIndex = Math.max(0, index)
    if (s.awaitingBeat && s.storyIndex + 1 < beats.length) stepStory()
    if (!s.result.streaming) s.awaitingBeat = false
  }

  function progress(ticket, key, value) {
    if (ticket !== prefetch || ticket.result || ticket.controller.signal.aborted) return
    const part = ticket.partial
    if (key === 'beats' || key === 'connections') part[key].push(value)
    else if (key === 'closing') part.advice = value
    else part[key] = value
    if (ticket.started && !ticket.released && (key === 'diagnostics' || key === 'connections'))
      engine?.updateInvocation(ticket.id, planFor(ticket))
    if (key === 'opening' && value?.trim()) openingReady(ticket)
    if (ticket.released && !ticket.finalized && part.opening) showPartial(ticket)
  }

  function showPartial(ticket) {
    const initial = !s.result
    s.busy = false
    s.result = { ...ticket.partial, ...ticket.journal }
    if (initial) startStory()
    else refreshStory(storyFor(s.result))
  }

  function timeout(ticket) {
    if (ticket !== prefetch || ticket.openingReady) return
    if (s.paused) {
      ticket.expired = true
      return
    }
    ticket.controller.abort()
    complete(ticket, offlineScreenplay(ticket.request))
  }

  function complete(ticket, result) {
    if (ticket !== prefetch || ticket.result) return
    ticket.result = result
    ticket.story = storyFor({ ...result, ...ticket.journal })
    if (ticket.started && !ticket.released) engine?.updateInvocation(ticket.id, planFor(ticket))
    openingReady(ticket)
    if (ticket.companion) signalCompanion(ticket)
    if (ticket.released) finalizeOnce(ticket)
  }

  // A scale needs the signed verdict. The armillary can already release
  // on the validated opening. Neither station sends its own second request.
  function signalCompanion(ticket) {
    if (ticket.signalled || (ticket.companion === 'yesno' && !ticket.result)) return
    ticket.signalled = true
    if (!engine) ceremonyDone(ticket.companion, ticket.id)
    else if (ticket.companion === 'yesno') engine.setYesNoVerdict(ticket.result.verdict)
    else engine.finishConjunction()
  }

  function prepareDraw(companion = '') {
    cancelDraw()
    const ticket = {
      ...snapshotDraw(), id: ++serial, controller: new AbortController(), companion,
      result: null, started: false, openingReady: false, released: false, finalized: false,
    }
    ticket.partial = { schema: 3, schema_version: 3, streaming: true, beats: [], connections: [] }
    prefetch = ticket
    if (companion === 'yesno') engine?.startWeighing(s.drawn[0], ticket.id)
    if (companion === 'conjunction') engine?.startConjunction(ticket.id)
    const signal = ticket.controller.signal
    ticket.deadline = setTimeout(() => timeout(ticket), 14000)
    consultTarotOracle(ticket.request, { persist: false, signal, onEvent: (k,v) => progress(ticket,k,v) })
      .then(result => {
        if (!signal.aborted) complete(ticket, result)
      }, error => {
        if (signal.aborted || prefetch !== ticket) return
        if (error.rejected || (ticket.companion === 'yesno' && ticket.partial.opening)) {
          restart()
          s.notice = '这次无法解读，请核对问题和牌阵。'
        } else if (ticket.partial.opening) {
          // Preserve every published sentence. Local notes require an explicit choice.
          ticket.partial.interrupted = true
          ticket.partial.streaming = false
          if (ticket.released) showPartial(ticket)
        } else timeout(ticket)
      })
  }

  function useLocalNotes() {
    if (!prefetch?.partial?.interrupted) return
    const local = offlineScreenplay(prefetch.request)
    s.result = { ...s.result, folio: local.folio, offline: true, source: 'offline', localNotes: true }
  }

  function releaseReading(ticket) {
    if (!ticket || prefetch !== ticket || ticket.released || !ticket.openingReady) return
    ticket.released = true
    s.canSkip = false
    s.invocation = ''
    s.instantOpening = !!ticket.result || ticket.skipped
    if (!ticket.companion) phase('reading')
    if (ticket.replay) {
      s.result = ticket.result
      if (s.result.clarifier?.card) {
        engine?.showClarifier({ ...s.result.clarifier, card_indices: s.result.clarifier.card_indices ?? [] }, false)
      }
      engine?.setTone(s.result.tone)
      startStory()
    } else if (ticket.result) finalizeOnce(ticket)
    else showPartial(ticket)
  }

  function finalizeOnce(ticket) {
    if (ticket !== prefetch || !ticket.released || ticket.finalized) return
    ticket.finalized = true
    const { request, result, journal } = ticket
    const publicResult = { ...result }
    delete publicResult.receipt
    const record = finishReading({ ...publicResult, ...journal }, ticket.story)
    if (result.reading_id == null && result.source !== 'offline' && [2,3].includes(result.schema)) {
      commitTarotReading(request, result, record?.id).then(id => {
        if (!record || !id) return
        attachReadingId(record.id, id)
        if (alive) {
          if (s.result?.id === record.id) s.result.reading_id = id
          s.journal = loadJournal()
        }
      }).catch(() => { /* Local replay remains available without the server. */ })
    }
  }

  function consult() {
    if (s.station === 'ritual' || s.busy || s.result || !s.drawn.length) return
    s.busy = true
    engine?.setDrama('divine')
    prepareDraw(s.station === 'daily' ? 'conjunction' : 'yesno')
  }

  function finishReading(result, prepared) {
    s.busy = false
    engine?.setTone(result.tone)
    let record
    try {
      record = saveJournalEntry(result)
      s.journal = loadJournal()
    } catch { s.notice = '浏览器未能保存手记，请先导出本次解读。' }
    const streaming = s.result?.streaming
    s.result = record || result
    if (!streaming) startStory(prepared)
    else {
      refreshStory(prepared || storyFor(s.result))
      omitNarrative = !s.storyBeats.some(b => b.kind === 'narrative')
    }
    return record
  }

  function inspect(card) {
    s.selected = card
    engine?.setCodexCard(card)
  }

  function replay(entry, { invoke = false } = {}) {
    pendingReplay = { entry, invoke }
    if (s.station === 'ritual') {
      reset()
      return enter()
    }
    go('ritual')
  }

  function enter() {
    if (s.station === 'journal' && contextLost && journalFallback) return journalFallback()
    if (!s.ready) return
    engine?.setStation(s.station)
    if (s.station === 'journal') engine?.setJournal(reader.snapshot)
    if (s.station === 'daily') {
      engine?.setDailyCard(null)
      dailyRequest ??= loadDailyOracle()
      dailyRequest.then(data => { if (alive) s.daily = data })
    }
    if (s.station === 'yesno') engine?.setYesNoCard(null)
    if (s.station === 'ritual' && !pendingReplay) phase('listen')
    if (!s.cards.length) return
    if (s.station === 'codex') inspect(s.selected || s.cards[0])
    if (s.station === 'ritual' && pendingReplay) {
      const { entry, invoke } = pendingReplay
      pendingReplay = null
      const spread = s.spreads.find(x => x.name === entry.spreadName) || s.spreads.find(x => x.card_count === entry.cards.length)
      s.spread = spread
      s.silent = Boolean(entry.silent)
      s.question = s.silent ? '' : entry.question
      s.drawn = entry.cards.map(c => ({ card: s.cards.find(x => x.name === c.name) || c, reversed: c.reversed, revealed: true }))
      engine?.replayJournalReading(spread, entry.cards, invoke)
      if (invoke) {
        prefetch = { id: ++serial, journal: entry, result: entry, replay: true, openingReady: true }
        return beginInvocation(prefetch)
      }
      s.phase = 'reading'
      s.result = entry
      if (entry.clarifier?.card) {
        engine?.showClarifier({ ...entry.clarifier, card_indices: entry.clarifier.card_indices ?? [] }, false)
      }
      engine?.setTone(entry.tone)
      startStory()
    }
  }

  function select(kind, index) {
    if (s.clarifying) return
    if (s.menu) { s.menu = false; return }
    if (s.station === 'journal') return reader.act(kind, index)
    if (s.station === 'overview') go(kind === 'master' ? 'ritual' : kind)
    else if (kind === 'preview' && s.phase === 'select' && index >= 0 && index < s.spread.card_count) {
      clearTimeout(inspectionTimer)
      s.positionHint = '第 ' + (index + 1) + ' 位 · ' + positionLabel(s.spread, index)
      inspectionTimer = setTimeout(() => { s.positionHint = '' }, 2200)
    } else if (kind === 'fan') pick(index)
    else if (kind === 'slot') {
      if (s.phase === 'pick') undo(index)
      else if (s.phase === 'reveal') reveal(index)
      else if (s.phase === 'reading') jumpStoryToCard(index)
    } else if (kind === 'daily') turnDaily()
  }

  function onKey(e) {
    if (e.defaultPrevented || e.isComposing || s.composing || e.keyCode === 229) return
    if (s.phase === 'invoke' && !s.menu && (e.key === ' ' || e.key === 'Enter') &&
        !e.target?.closest?.('.at-top, .at-menu')) {
      e.preventDefault()
      if (!e.repeat) skipInvocation()
      return
    }
    if (s.station === 'journal' && !s.menu && s.ready) return reader.key(e)
    if (s.phase === 'select' && !s.menu && !s.indexOpen && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      const editable = 'input, textarea, [contenteditable]'
      if (e.target?.matches?.(editable) || globalThis.document?.activeElement?.matches(editable)) return
      if (e.altKey || e.ctrlKey || e.metaKey) return
      e.preventDefault()
      cycleSpread(e.key === 'ArrowLeft' ? -1 : 1)
    }
    if (e.key !== 'Escape') return
    if (s.menu) s.menu = false
    else if (s.indexOpen) s.indexOpen = false
    else if (s.phase === 'listen' && s.intakePending) s.cancelIntake()
    else if (s.fullScroll) s.fullScroll = false
    else if (s.clarifying) go('overview')
    else if (s.expanded) closeStory()
    else go('overview')
  }

  function changeJournal(id) {
    const action = id ? '删除这条手记？' : '清空全部手记？'
    if (!window.confirm(action + '只会清除本机记录，无法撤销。服务器上的解读不受影响。')) return
    try {
      if (id) removeJournalEntry(id)
      else clearJournal()
      s.journal = loadJournal()
    } catch { s.notice = '无法更新手记，请检查浏览器存储权限。' }
  }

  const downloadReading = createReadingDownload(s)
  const download = type => downloadReading(s.result, type)

  Object.assign(s, {
    go, choose, shuffle, pick, pickNext, undo, reveal, revealAll, restart, turnDaily, askYesNo, consult,
    cycleSpread, skipInvocation, useLocalNotes,
    inspect, replay, changeJournal, download, downloadReading, stepStory, jumpStory, jumpStoryToCard,
    replayStory: () => startStory(), closeStory, reopenStory, setSpeaking,
    waitForBeat(value) { engine?.waitForBeat(value) },
    triggerSpeakPulse(last) { engine?.triggerSpeakPulse(last) },
    skipShuffle() { if (s.phase === 'shuffle') engine?.skipShuffle() },
    rotate() { engine?.rotateCard(Math.PI / 0.014, 0) },
    audio() {
      s.muted = !s.muted
      director.setMuted(s.muted)
      if (!s.muted) director.playBrassTick()
    },
  })
  provide('atelier', s)

  watch(() => props.initialStation, id => {
    reset()
    reader.reset()
    s.station = id
    enter()
  })

  function syncPause() {
    s.paused = contextLost || Boolean(globalThis.document?.hidden)
    director.setPaused(s.paused)
    if (!s.paused && prefetch?.expired) timeout(prefetch)
  }
  watch(() => s.continuation === 'followup', value => engine?.attend(value))
  watch(() => s.station === 'ritual' && s.phase === 'listen' && s.intakePending, value => {
    director?.duck('intake', value)
    engine?.setPondering(value, !value && s.phase === 'frame' ? 'frame' : '')
  })
  watch(() => s.phase === 'invoke', value => director?.duck('invoke', value))
  watch(() => s.phase === 'shuffle', value => director?.duck('shuffle', value))
  watch(() => s.expanded, value => director?.duck('reading', value))
  watch(() => s.busy, value => director?.duck('busy', value))

  onMounted(() => {
    director = createAtelierAudio({ bgmUrl, onState: value => { s.bgmState = value } })
    // Prepare the noise buffers under the loading curtain on a direct link.
    // Music and room audio still require a user gesture.
    if (s.station === 'journal') director.prepare()
    s.muted = director.isMuted()
    s.bgmState = director.state()
    listeners = new AbortController()
    const capture = { capture: true, signal: listeners.signal }
    for (const event of ['pointerdown', 'pointerup', 'click', 'keydown']) {
      window.addEventListener(event, director.unlock, capture)
    }
    globalThis.document?.addEventListener('visibilitychange', syncPause, capture)
    syncPause()
    if (root.value) {
      unobserve = observeAtelierViewport(root.value, value => {
        bounds = value
        engine?.setDialogueBounds(value)
      })
    }
    window.addEventListener('storage', event => {
      if (!event.key || event.key === 'tarot_journal_v1') s.journal = loadJournal()
    }, { signal: listeners.signal })
    window.addEventListener('keydown', onKey)
    loadTarotCatalog().then(({ cards, spreads }) => {
      if (!alive) return
      // Catalog entries are immutable. Keep the large nested card payloads
      // out of Vue's dependency tracking during shuffle and journal snapshots.
      s.cards = cards.map(markRaw)
      s.spreads = spreads.map(markRaw)
      engine?.setSpreads(s.spreads)
      if (s.ready && (s.station === 'codex' || pendingReplay)) enter()
    })
    function fallback(error) {
      if (!alive) return
      console.warn('ARCANA WebGL', error)
      clearTimeout(restoreTimer)
      journalFallback = null
      engine?.dispose()
      engine = null
      contextLost = false
      syncPause()
      s.fallback = s.ready = true
      s.stage = 'fallback'
      enter()
    }
    // Load Three.js and the WebGL engine after the route mounts so tapping
    // /tarot on mobile immediately shows the midnight curtain instead of
    // freezing on the previous page while three-vendor downloads.
    import('../three/atelier/atelierEngine.js').then(({ createAtelierEngine }) => {
      if (!alive) return
      try {
        engine = createAtelierEngine(root.value, canvas.value, {
          ready() {
            if (!alive) return
            s.ready = true
            s.stage = '0'
            enter()
            engine.setDialogueBounds(bounds)
          },
          streamed(ok) { if (alive) s.stage = ok ? '1' : 'partial' },
          ceremonyDone, revealed, cycleSpread, invocationCue,
          ceremonyCue: kind => { s.cue = kind },
          bookMissing() { s.journalUnavailable = true },
          contextLost(value) {
            if (contextLost !== value) {
              clearTimeout(restoreTimer)
              journalFallback = null
              if (value) restoreTimer = setTimeout(() => {
                journalFallback = () => fallback('WebGL context unavailable')
                if (s.station === 'journal') journalFallback()
              }, 4000)
            }
            contextLost = value
            syncPause()
          },
          select, hover: id => { s.hover = id }, error: fallback,
        }, s.station, director)
        if (s.spreads.length) engine.setSpreads(s.spreads)
      } catch (error) { fallback(error) }
    }).catch(fallback)
  })

  onBeforeUnmount(() => {
    alive = false
    clearTimeout(restoreTimer)
    reset()
    window.removeEventListener('keydown', onKey)
    listeners.abort()
    unobserve?.()
    engine?.dispose()
    director.dispose()
  })
  return s
}
