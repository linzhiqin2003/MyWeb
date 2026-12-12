// Match only on submission. An explicit answer format outranks the subject.
const intents = [
  ['yes_no', /只问是非|是或否|只要一个答案|是不是|只(?:要|需|问)(?:回答)?是非/],
  ['decision', /二选一|二择一|两选一|两个选择|两个选项|两条路|两种选择|两份工作|A或B|two-?choice|offer|去留|换工作|还是|选哪个|抉择|取舍/i],
  ['relationship', /感情|爱情|恋爱|复合|前任|伴侣|婚姻|吵架|彼此|关系/],
  ['situation_action_outcome', /怎么做|怎么办|下一步|行动|突破|卡住/],
  ['year_ahead', /一年|今年|明年|半年|流年|四季|运势/],
  ['shadow', /内耗|焦虑|迷茫|自我|阴影|恐惧|旧伤/],
  ['celtic_cross', /复杂|全局|深度|彻底看清|人生方向/],
]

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
  return spreads.find(s => s.name === name) || spreads.find(s => s.name === 'three_card') || spreads[0]
}

export function spreadWhisper(spread) {
  return whispers[spread?.name] || whispers.three_card
}
