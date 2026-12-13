import catalog from '../../../../backend/oracle/knowledge/rws_cards.json' with { type: 'json' }
import rules from '../../../../backend/oracle/knowledge/spread_rules.json' with { type: 'json' }

import { boundary, reasonFor } from './intake.js'
export { boundary } from './intake.js'

export const knowledge = (name) => catalog[name]
export function hash32(str) {
  let h = 2166136261
  for (const byte of new TextEncoder().encode(str)) h = Math.imul(h ^ byte, 16777619) >>> 0
  return h
}
export function dailyDraw(date, deck) {
  const order = Object.keys(catalog)
  const cards = [...deck].sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name))
  return {
    card: cards[hash32(date + '|daily') % cards.length],
    reversed: hash32(date + '|reversed') / 0xffffffff < 0.28,
  }
}

export function computeFallbackVerdict(cards, question = '') {
  if (!cards.length || boundary(question)) return 'conditional'
  const wait = /等一等|等待|先等|再等等|暂缓|观望|先不|别主动|不主动|不去|不提|不联系/.test(question)
  const leave = /退出|放弃|离开|分手|辞职|结束|拒绝|离职|止损/.test(question)
  const score =
    cards.reduce((sum, c) => {
      const card = catalog[c.name] || c
      let v = { yes: 2, no: -2 }[card.yes_no] || 0
      if (c.reversed) v = (c.lens || card.preferred_lens) === 'release' ? 1 : v / 2
      if (wait && ['隐者', '宝剑四', '倒吊人', '星币七'].includes(card.name_cn)) return sum + 2
      if (!wait && leave && ['圣杯八', '死神', '宝剑六', '恶魔', '权杖十'].includes(card.name_cn))
        return sum + 1
      if (wait || leave) return sum - v
      if (
        /问|谈|提涨薪|沟通|消息|联系|开口|表白|告诉/.test(question) &&
        ['宝剑王后', '宝剑国王', '正义'].includes(card.name_cn)
      )
        return sum + 1
      return sum + v
    }, 0) / cards.length
  return score >= 1.5
    ? 'yes'
    : score >= 0.5
      ? 'lean_yes'
      : score <= -1.5
        ? 'no'
        : score <= -0.5
          ? 'lean_no'
          : 'conditional'
}

function reversedLens(c, pos, question, nearby, density) {
  const scores = { blocked: 0, internalized: 0, release: 0, excess: 0 }
  scores[c.preferred_lens] += c.preferred_lens === 'release' ? 5 : 2
  if (/阻力|挑战|卡点|近未来|未来/.test(pos) || nearby < -0.4) scores.blocked += 3
  if (
    /阴影|自我|旧伤|面具|希冀与惧|水 · 情感/.test(pos) ||
    /敏感|害怕|逃跑|内耗|焦虑|自我|太作/.test(question)
  )
    scores.internalized += 3
  if (density > 0.5) scores.internalized++
  if (nearby >= 0.7) scores.excess += 3
  if (pos === '整合' || /退出|放弃|离开|分手|辞职|结束|拒绝|离职|止损/.test(question)) scores.release += 2
  return Object.keys(scores).sort((a, b) => scores[b] - scores[a])[0]
}

const verdictText = {
  yes: '可以',
  lean_yes: '偏向可以',
  conditional: '有条件可行',
  lean_no: '偏向暂缓',
  no: '偏向不宜',
}

const meeting = /合作方|谈判|谈合同|见客户|甲方|乙方|难缠|议价/

// In a private reading the written note stays with this image. A card's
// general reflection may assume a conversation that never took place.
function quietNote(card, lens, position) {
  const direction = {
    release: '倒过来看，最紧的地方也许正留着一点空隙。',
    blocked: '看看目光在哪儿停住了。那一点也可以是个问号。',
    internalized: '从外缘往里看，哪一处让目光留得更久？',
    excess: '退远一点，原来最显眼的地方会让出多少空白？',
    Fire: '火的意味在起势，第一眼看见的，未必是停留最久的。',
    Water: '水的意味在流动，目光从哪里出发，又在哪里静下来？',
    Earth: '土的意味在分量，试着从近处看向远处，看看轻重怎样变化。',
    Air: '风的意味在分辨，轮廓渐渐清楚，留白的地方不必急着补全。',
  }
  const thought =
    position === '希冀与惧'
      ? '盼着靠近的那一点，也可能正是怕有变化的那一点。'
      : direction[lens || card.element]
  return '在「' + position + '」多看一眼' + card.focus_image + '。' + thought
}

function actionFor(question, silent, why) {
  if (silent) return '把最牵动你的一处画面留在心里，过些时候再看，你先注意到的还是那里吗？'
  if (why === 'medical') return '请尽快就医，把不适出现的时间和变化告诉医生，若此刻急性不适请立即呼叫急救。'
  if (['legal', 'financial', 'crisis'].includes(why)) return boundary(question)
  if (why === 'betrayal') return '先找一处有权核实的记录，再请对方一起核对。'
  if (/倦|疲惫|麻木|没热情|耗尽|提不起劲/.test(question))
    return '今晚给睡眠留足时间。如果倦意持续、影响日常生活，找医生聊一聊。'
  if (/回复|回我|没回|回得/.test(question))
    return '可以发一句「最近好像聊得少了点，有空的时候，想听听你这阵子过得怎么样。」'
  if (meeting.test(question)) return '「今天这件事，您最希望先谈清哪一处？」'
  if (/独立产品|买单|付费/.test(question))
    return '给一个正好有这份需要的人报出实际价格，问「这个价，你愿意付钱试一次吗？」'
  if (/降薪|减薪/.test(question))
    return '先问清职责、决策权与股权兑现的条件，再用储蓄算一算收入的差额能填多久。'
  if (/涨薪|加薪|调薪/.test(question)) return '带着新增的职责和看得见的成果，约主管聊聊调薪时机。'
  return '挑一件影响你判断的小事，把亲眼看到的部分和自己的猜测分开。'
}

export function offlineScreenplay({ question = '', cards, spreadType, mode = 'ritual', silent = false }) {
  silent = silent || !question.trim()
  if (silent) question = ''
  const why = reasonFor(question)
  const single = cards.length === 1

  const graph =
    rules[spreadType || (cards.length === 3 ? 'three_card' : mode === 'yesno' ? 'yes_no' : 'single_card')]
  const density = cards.filter((c) => c.reversed).length / cards.length
  const notes = []
  const beats = cards.map((card, i) => {
    const c = catalog[card.name],
      node = graph.nodes[i],
      pos = node.position_cn
    let total = 0,
      weight = 0
    for (const [a, b, kind] of graph.edges) {
      if (kind === 'compare' || (a !== i && b !== i)) continue
      const other = catalog[cards[a === i ? b : a].name]
      const pair = [c.element, other.element].sort().join('')
      const w = kind === 'tension' ? 1.5 : 1
      total +=
        w *
        (c.element === other.element
          ? 1
          : /FireWater|AirEarth/.test(pair)
            ? -1
            : /AirFire|EarthWater/.test(pair)
              ? 0.5
              : 0)
      weight += w
    }
    const lens = card.reversed ? reversedLens(c, pos, question, total / (weight || 1), density) : null
    let meaning = lens ? c.reversals[lens] : c.upright_core
    if (silent) {
      // As in build_brief, two sides of an image need not indicate two people.
      meaning = meaning.replaceAll('双方', '两边')
      if (!lens && card.name === 'Temperance') meaning = '在流动里找恰好的分寸'
    }
    const role = '这里看的是' + node.role + '。'
    const extra = pos === '希冀与惧' ? '你盼着的变化和害怕失去的东西，可能恰好指向同一处。' : ''
    let note = (single ? meaning + '。' : role) + extra + c.reflection
    if (silent) note = quietNote(c, lens, pos)
    if (single && meeting.test(question) && card.name === 'Queen of Swords' && !lens) note = c.reflection
    if (mode === 'yesno' && /涨薪|加薪|调薪/.test(question))
      note =
        '多接的事若成了惯例，贡献反而容易被忽略。即便值得开口，预算和审批时间也会左右结果，谈了不保证获批。'
    if (c.name_cn === '星币六' && /降薪|减薪|创业|期权/.test(question))
      note =
        '少拿的薪水从第一天就算数。换来的股权何时能兑现，职责变大时能否自己拍板，这两件事都值得先问明白。'
    notes.push({ origin: 'template', cardIndex: i, position_cn: pos, text: note })
    const image = '「' + pos + '」' + c.spoken
    const lead = ['这一处，我更在意', '回过头来看这里，', '若问我，我会留意', '顺着这一点再看，'][i % 4]
    const size = image.length + meaning.length + 1
    return {
      cardIndex: i,
      position_cn: pos,
      name: card.name,
      reversed: Boolean(card.reversed),
      lens,
      card_indices: [i],
      text: single
        ? image
        : image + (size + lead.length > 55 || (i % 2 && size >= 35) ? '' : lead) + meaning + '。',
      emotion: ['observe', 'remember', 'question'][i % 3],
      weight: 0.5,
      linksTo: [],
      origin: 'template',
    }
  })
  const connections = []
  for (let i = 0; i < cards.length; i++)
    for (let j = i + 1; j < cards.length; j++) {
      const a = catalog[cards[i].name],
        b = catalog[cards[j].name]
      const shared = a.motifs.find((m) => b.motifs.includes(m))
      const rank = a.family === 'pip' && b.family === 'pip' && a.rank === b.rank
      if (shared || rank)
        connections.push({
          kind: 'echo',
          origin: 'template',
          card_indices: [i, j],
          text:
            a.name_cn +
            '和' +
            b.name_cn +
            '都出现了' +
            (shared || '数字' + a.rank) +
            (silent
              ? '。看过相似的细节，再把目光放远，看看两幅画里还有什么不同。'
              : '。把这两处放在一起，看看同一件事落到不同人身上，分量有什么不同。'),
        })
    }
  if (!connections.length && graph.edges.length) {
    const [a, b] = graph.edges.find((e) => e[2] === 'tension' || e[2] === 'compare') || graph.edges[0]
    connections.push({
      kind: 'contrast',
      origin: 'template',
      card_indices: [a, b],
      text:
        '把「' +
        graph.nodes[a].position_cn +
        '」和「' +
        graph.nodes[b].position_cn +
        '」并在一起看。' +
        '眼下这一处的选择，会怎样改变另一处的分量？',
    })
  }
  const verdict =
    mode === 'yesno'
      ? computeFallbackVerdict(
          cards.map((c, i) => ({ ...c, lens: beats[i].lens })),
          question,
        )
      : ''
  const urgent = ['medical', 'legal', 'financial', 'crisis'].includes(why)
  const welcome = silent
    ? '让目光在牌上慢慢走一遍。'
    : single && meeting.test(question)
      ? /头大|难缠|紧张|有点怕|心烦|发怵|不好对付/.test(question)
        ? '还没见到人，这一面就有点难了。'
        : '见面之前，送你一句话。'
      : '先陪我看一眼桌上这张' + catalog[cards[0].name].name_cn + '。'
  const opening = urgent
    ? boundary(question)
    : verdict
      ? verdictText[verdict] + '。' + (boundary(question) || '这份倾向只说眼前这一步。')
      : boundary(question) || welcome
  const advice = silent ? '愿这点微光，陪你走到自己看得清的地方。' : '答案可以慢一点，你的感受也有分量。'
  const cinema = { opening, beats, closing: advice, yes_no: verdict || null }
  const major = cards.filter((c) => catalog[c.name].family === 'major').length
  const folio = { card_notes: notes, action_anchors: [actionFor(question, silent, why)] }
  if (!single) {
    cinema.connections = connections.slice(0, 2)
    cinema.synthesis = silent
      ? '在两幅画之间多停一会儿，哪一处还在用力，哪一处可以先松开一点？'
      : graph.invitation
    folio.overview =
      '从「' +
      beats[0].position_cn +
      '」的' +
      catalog[cards[0].name].name_cn +
      '读到「' +
      beats.at(-1).position_cn +
      '」的' +
      catalog[cards.at(-1).name].name_cn +
      '，中间还有可以选择的余地。'
    if (major >= 3 && major * 2 > cards.length)
      folio.pattern_insight = '这里有' + major + '张大牌。眼前的选择，也许牵连着你更长久的打算。'
    else if (density >= 0.6 && cards.filter((c) => c.reversed).length >= 3)
      folio.pattern_insight = '有几张牌同时倒转。辨一辨，哪里仍受着阻拦，哪里已经有了回旋的余地。'
    folio.connection_notes = cinema.connections.map(({ card_indices: ids }) => ({
      card_indices: ids,
      origin: 'template',
      text:
        '先看' +
        catalog[cards[ids[0]].name].focus_image +
        '，再看' +
        catalog[cards[ids[1]].name].focus_image +
        '。若换一个次序，最先映入眼里的细节也有变化吗？',
    }))
    folio.closing_note = silent ? '想再说一点的时候，我还在这里。' : '给自己留些能转身的地方。'
  }
  return {
    schema: 3,
    schema_version: 3,
    ruleset: 'arcana-rws-1',
    ...cinema,
    cinema,
    folio,
    source: 'offline',
    offline: true,
    reading_id: null,
    verdict,
    silent,
    sensitive: urgent,
    summary: folio.overview || notes[0].text,
    advice,
    tone: 'serene',
    interpretation: beats.map((b) => b.text).join('\n'),
    followups: [],
    clarifier: null,
    diagnostics: { major, minor: cards.length - major, reversal_density: density },
    flip_cues: cards.map((c) => catalog[c.name].flip_cue),
  }
}
