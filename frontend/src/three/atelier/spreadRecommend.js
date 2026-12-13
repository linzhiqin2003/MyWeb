import rules from '../../../../backend/oracle/knowledge/intake_rules.json' with { type: 'json' }

// The same ordered patterns are used by intake and by the local spread browser.
const intents = rules.routes.map(([name, regex]) => [name, new RegExp(regex, 'i')])

const whispers = {
  single_card: '让一张牌，替今天留下一盏灯。',
  yes_no: '让这一问在是与否之间落定。',
  three_card: '沿着时间的河，看看来路、当下与去向。',
  situation_action_outcome: '我们从你能迈出的那一步看起。',
  cross: '站在路口，先看清脚下的根与迎面的风。',
  decision: '两条路都在等你，我们把它们并排看看。',
  relationship: '先看看你们各自站在哪里。',
  horseshoe: '沿着这道弧，看看转弯处藏着什么。',
  shadow: '今晚，听听心里那个很少说话的人。',
  elemental: '让风、火、水、土各说一句心里话。',
  year_ahead: '这一年，我们分四季来看。',
  celtic_cross: '把十张牌铺开，慢慢理清缠在一起的线。',
}

export function recommendSpread(question, spreads) {
  const text = (question || '').replace(/\s+/g, '')
  const name = intents.find(([, pattern]) => pattern.test(text))?.[0]
  return spreads.find((s) => s.name === name) || spreads.find((s) => s.name === 'three_card') || spreads[0]
}

export function spreadWhisper(spread) {
  return whispers[spread?.name] || whispers.three_card
}
