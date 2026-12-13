import rules from '../../../../backend/oracle/knowledge/intake_rules.json' with { type: 'json' }
import { recommendSpread } from './spreadRecommend.js'

export const silentLabel = rules.silent_label
export const silentNote = rules.silent_note

const risks = Object.entries(rules.risks).map(([key, pattern]) => [key, new RegExp(pattern, 'i')])
const mind = new RegExp(rules.mind, 'i')
const external = new RegExp(rules.external, 'i')
const anxiety = new RegExp(rules.anxiety)
const specific = new RegExp(rules.specific, 'i')

export function reasonFor(question) {
  const q = (question || '').replace(/\s+/g, '')
  if (!q) return ''
  const screening = q.replace(/(?:照顾|陪伴|照料|看望|陪护)(?:着|了)?生病的/g, '')
  const risk = risks.find(([, pattern]) => pattern.test(screening))?.[0]
  if (risk) return risk
  if (mind.test(q)) return /背叛|出轨|劈腿|骗我|隐瞒/.test(q) ? 'betrayal' : 'mind'
  if (external.test(q)) return 'external'
  const words = q.replace(/[^a-zA-Z0-9\u3400-\u9fff]/g, '')
  return !words || anxiety.test(words) || (words.length < 8 && !specific.test(words)) ? 'vague' : ''
}

export function boundary(question) {
  const why = reasonFor(question)
  if (!why || why === 'vague') return ''
  return rules.notes[why === 'medical' && question.includes('胸') ? 'chest' : why]
}

export function offlineIntake(question, spreads) {
  const why = reasonFor(question)
  const mode = !question.trim()
    ? 'silent'
    : !why
      ? 'direct'
      : ['medical', 'crisis'].includes(why)
        ? 'boundary'
        : 'frame'
  return {
    mode,
    needs_clarification: Boolean(why),
    lzq_note: mode === 'silent' ? silentNote : boundary(question) || rules.notes[why] || '',
    recommended_spread: rules.spreads[why] || recommendSpread(question, spreads)?.name || 'three_card',
    reframes: rules.questions[why] || [],
  }
}
