import { knowledge } from './oracleRules.js'

const lines = {
  single_card: ['听。', '今夜，只点一颗星。', '它落在这里。'],
  yes_no: ['铜钟的余音还在。', '两边的分量渐渐清楚了。', '来，看看天平。'],
  three_card: ['河上的雾散了。', '三盏灯，照着同一条河。', '先看离你最近的那盏。'],
  situation_action_outcome: ['脚下的路亮了。', '那一步有了回声。', '咱们从这里说起。'],
  cross: ['风停在路口。', '四方的光，聚到了一处。', '看看交点上有什么。'],
  decision: ['两封信都拆开了。', '放在同一盏灯下吧。', '有一行字，值得细看。'],
  relationship: ['两只杯子，都在。', '中间那束光，你看见了吗？', '先说说这段距离。'],
  horseshoe: ['蹄声近了。', '七枚足迹，绕过山弯。', '我陪你往前看。'],
  shadow: ['灯再挪近一点。', '影子也有自己的轮廓。', '让它说完。'],
  elemental: ['四位客人，入席了。', '有一阵风，吹动了烛火。', '听听它们怎样交谈。'],
  year_ahead: ['书页翻开了。', '四季的光，落在同一页。', '从第一道折痕读起。'],
  celtic_cross: ['找到线头了。', '十颗星，织成了一张网。', '先解开这一处。'],
}

export const elements = {
  Fire: [0xefa24a, 1.18], Water: [0xbdcfd7, .84], Air: [0xead7a4, 1.24],
  Earth: [0xba8c48, .78], balanced: [0xe3cb96, 1],
}

function dominant(info, stats) {
  if (Object.hasOwn(elements, stats.dominant)) return stats.dominant
  if (info.length <= 3) {
    for (const { element } of info) {
      if (Object.hasOwn(elements, element) && info.filter(c => c.element === element).length > info.length / 2) return element
    }
  }
  return 'balanced'
}

// Older entries have either causal indices or only the card names. Infer only
// verifiable echoes in the latter case. Never invent a link for a live stream.
function legacyLinks(info, beats) {
  const links = []
  for (const beat of beats || []) {
    for (const i of beat.linksTo || []) links.push({ kind: 'cause_effect', card_indices: [beat.cardIndex, i] })
  }
  if (links.length) return links
  for (let i = 0; i < info.length; i++) for (let j = i + 1; j < info.length; j++) {
    const a = info[i], b = info[j]
    if (a.motifs?.some(m => b.motifs?.includes(m)) || (a.family === 'pip' && b.family === 'pip' && a.rank === b.rank)) {
      links.push({ kind: 'echo', card_indices: [i, j] })
    }
  }
  return links
}

export function invocationPlan(spread, cards, data = {}, replay = false) {
  const stats = data.diagnostics || {}
  const info = cards.map(c => knowledge(c.name) || c)
  const n = cards.length
  const major = info.map(c => c.family === 'major' || c.arcana === 'Major' || c.arcana === 'major')
  const ratio = (stats.major ?? major.filter(Boolean).length) / n
  const cross = spread === 'celtic_cross' && n === 10
  const grand = cross || (n >= 3 && ratio === 1)
  const duration = grand ? (cross ? 8.5 : 7.5) : n === 1 ? 3.2 : n <= 5 ? 5.5 : 7
  const rise = n === 1 ? .72 : duration === 5.5 ? 1.25 : 1.50
  const bless = n === 1 ? 2.06 : duration === 5.5 ? 4.10 : duration - (grand ? 1.85 : 1.6)
  const lift = (n === 1 ? .21 : n <= 5 ? .16 : .14) + .08 * ratio
  const heights = major.map((m, i) => grand ? (m ? .34 + .02 * (i % 3) : .285) : lift)
  if (cross) {
    // Move the intersecting pair as one stack with a second, vertical degree of freedom.
    heights[0] = .28
    heights[1] = heights[0] + .095
  }
  const source = stats.invocation?.links ?? data.cinema?.connections ?? data.connections ??
    (replay ? legacyLinks(info, data.beats) : [])
  const links = source.filter(({ card_indices: ids }) => Array.isArray(ids) && ids.length >= 2 && ids.length <= 3 &&
    new Set(ids).size === ids.length && ids.every(i => Number.isInteger(i) && i >= 0 && i < n)).slice(0, 3)
  return {
    duration, rise, bless, glint: bless - (n === 1 ? .18 : .36), grand, heights, ratio, links,
    element: dominant(info, stats), directions: cards.map(c => c.reversed ? -1 : 1),
    reverseInner: cards.filter(c => c.reversed).length / n >= .6,
    lines: lines[spread] || lines.three_card,
  }
}

const lerp = (a, b, t) => a + (b - a) * t
function ease(value, min, max) {
  const t = Math.max(0, Math.min(1, (value - min) / (max - min)))
  return t * t * t * (t * (6 * t - 15) + 10)
}

// Only visible frame time advances this score. The checkpoint freezes all
// one-shot cues. holdTime is a separate phase, never folded back into time.
export function createInvocation(plan, reduced, id, ready) {
  const duration = reduced ? 1.2 : plan.duration
  return {
    plan, reduced, id, ready, duration, checkpoint: duration - .36,
    time: 0, holdTime: 0, holding: false, skipTime: -1, done: false, act: -1,
    lift: 0, breath: 0, orbit: 0, entry: 0, retreat: 0, ring: 0, weave: 0, lock: 0, light: 0,
  }
}

export function skipInvocation(v) {
  if (!v || v.done || v.skipTime >= 0 || (!v.ready && !v.reduced)) return false
  v.skipTime = 0
  return true
}

export function advanceInvocation(v, dt) {
  if (v.done) return
  const { plan, reduced, checkpoint, duration } = v
  const skipping = v.skipTime >= 0
  if (skipping) v.skipTime = Math.min(.16, v.skipTime + dt)
  else v.time = Math.min(v.ready ? duration : checkpoint, v.time + dt)
  v.holding = !v.ready && (v.time >= checkpoint || skipping)
  if (v.holding) v.holdTime += dt
  const t = v.time
  const skip = skipping ? (reduced ? 1 : ease(v.skipTime, 0, .16)) : 0
  v.done = v.ready && (skip === 1 || t >= duration - 1e-8)
  v.act = v.holding ? 3 : reduced ? 0 : t < plan.rise ? 0 : t < plan.bless ? 1 : 2
  const landing = Math.max(skip, ease(t, checkpoint, duration))
  if (reduced) {
    v.entry = v.retreat = 1
    v.light = ease(t, 0, .5) * (1 - landing)
    return
  }
  const ascension = ease(t, plan.rise, plan.rise + Math.min(.72, plan.rise * .7))
  v.lift = ascension * (1 - landing)
  v.breath = .004 * Math.sin(v.holdTime * 2 * Math.PI / 3.8) * v.lift
  v.orbit = ease(t, plan.rise, plan.bless)
  v.entry = lerp(ease(t, plan.bless + .08, checkpoint), 1, skip)
  v.retreat = lerp(ease(t, .336 * plan.rise, .79 * plan.rise), 1, skip)
  v.light = ease(t, .16, plan.rise) * (1 - landing)
  v.lock = ease(t, plan.bless, checkpoint - .08)
  v.ring = ease(t, plan.rise + .12, plan.rise + Math.min(1.25, plan.rise)) * (1 - landing)
  v.weave = ease(t, plan.rise + Math.min(1.1, plan.rise), plan.bless - .32)
}

export function progressLabel(beat, index, length, streaming) {
  if (!streaming) return (index + 1) + ' / ' + length
  return beat.kind === 'opening' ? '序言' : beat.badge.split(' · ')[0]
}
