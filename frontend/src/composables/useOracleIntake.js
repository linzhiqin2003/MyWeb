import { watch } from 'vue'
import tarotApi from '../api/tarot.js'
import { boundary, offlineIntake, reasonFor, silentNote } from '../three/atelier/intake.js'
import { recommendSpread } from '../three/atelier/spreadRecommend.js'

const PONDER_LINES = [
  '先别急着抽牌，让我把这句话听进烛光里。',
  '话里有两层牵挂，我替你理清最该问的那一处。',
  '烛火快定下来了，再给我一息。',
]

// One request belongs to one draft. Changing the draft, browsing or leaving invalidates it.
export function useOracleIntake(s, phase, select) {
  let request
  let timers = []
  function clearTimers() {
    for (const id of timers) clearTimeout(id)
    timers = []
  }
  function startPonder() {
    clearTimers()
    s.intakeWhisper = PONDER_LINES[0]
    timers.push(setTimeout(() => { if (s.intakePending) s.intakeWhisper = PONDER_LINES[1] }, 1050))
    timers.push(setTimeout(() => { if (s.intakePending) s.intakeWhisper = PONDER_LINES[2] }, 2450))
  }
  function reset() {
    clearTimers()
    request?.abort()
    request = null
    s.intakePending = false
    s.intakeWhisper = ''
    s.framing = null
    s.silent = false
  }
  function cancelIntake() {
    if (!s.intakePending || s.phase !== 'listen') return
    reset()
    s.notice = ''
  }
  function editQuestion() {
    reset()
    s.notice = ''
    phase('listen')
  }
  watch(
    () => s.question,
    () => {
      if (s.phase !== 'listen') return
      reset()
      s.notice = ''
    },
    { flush: 'sync' },
  )

  function advance(question, spreadName, silent = false) {
    reset()
    s.question = silent ? '' : question.trim()
    s.silent = silent
    s.notice = silent ? silentNote : boundary(s.question)
    select(s.spreads.find((item) => item.name === spreadName) || recommendSpread(s.question, s.spreads))
  }

  function adoptQuestion(choice) {
    if (s.phase !== 'frame' || !s.framing || s.framing.crisis) return
    if (choice !== undefined && !s.framing.reframes.includes(choice)) return
    advance(choice ?? s.question, s.framing.recommended_spread)
  }

  function contemplate() {
    if (s.question.trim() || !s.inVeil || s.composing) return
    advance('', s.spread?.name || 'three_card', true)
  }

  async function submitQuestion(browse = false) {
    if (s.composing || s.phase !== 'listen' || !s.spreads.length) return
    const question = s.question.trim()
    const local = offlineIntake(question, s.spreads)
    const crisis = reasonFor(question) === 'crisis'
    if (browse && !crisis) return advance(question, 'three_card')
    if (!question) return contemplate()
    if (s.intakePending) return
    const controller = new AbortController()
    request = controller
    s.intakePending = true
    if (local.mode === 'boundary') s.notice = local.lzq_note
    if (crisis) {
      // Show help at once, even on a slow or disconnected network.
      s.framing = { ...local, crisis: true }
      phase('frame')
    } else {
      startPonder()
    }
    let plan = local
    try {
      const { data } = await tarotApi.intake(question, controller.signal)
      if (
        typeof data?.needs_clarification === 'boolean' &&
        Array.isArray(data.reframes) &&
        s.spreads.some((item) => item.name === data.recommended_spread) &&
        (!data.needs_clarification || (data.lzq_note && data.reframes.length === 2)) &&
        (local.mode !== 'boundary' || data.mode === 'boundary')
      ) {
        plan = data
      }
    } catch {
      // The shared local plan still offers the same exit and safety choices.
    }
    if (request !== controller) return
    clearTimers()
    request = null
    s.intakePending = false
    s.intakeWhisper = ''
    if (crisis) return
    if (!plan.needs_clarification) return advance(question, plan.recommended_spread)
    s.framing = plan
    s.notice = plan.lzq_note
    phase('frame')
  }

  s.intakeWhisper = ''
  Object.assign(s, { editQuestion, cancelIntake, submitQuestion, adoptQuestion, contemplate })
  return reset
}
