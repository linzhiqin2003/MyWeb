import { watch } from 'vue'
import tarotApi from '../api/tarot.js'
import { boundary, offlineIntake, reasonFor, silentNote } from '../three/atelier/intake.js'
import { recommendSpread } from '../three/atelier/spreadRecommend.js'

// One request belongs to one draft. Changing the draft, browsing or leaving invalidates it.
export function useOracleIntake(s, phase, select) {
  let request
  function reset() {
    request?.abort()
    request = null
    s.intakePending = false
    s.framing = null
    s.silent = false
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
    request = null
    s.intakePending = false
    if (crisis) return
    if (!plan.needs_clarification) return advance(question, plan.recommended_spread)
    s.framing = plan
    s.notice = plan.lzq_note
    phase('frame')
  }

  Object.assign(s, { editQuestion, submitQuestion, adoptQuestion, contemplate })
  return reset
}
