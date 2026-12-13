import { positionLabel, TONE_META, VERDICT_META } from '../../composables/useTarotDeck.js'

const emotionPose = { observe: 'guide', remember: 'think', question: 'think', reassure: 'guide', release: 'bless' }

function pickCardMeaning(card, reversed) {
  const list = reversed ? card?.meanings_shadow : card?.meanings_light
  if (Array.isArray(list) && list.length) return list[0]
  const fallback = card?.fortune_telling
  if (Array.isArray(fallback) && fallback.length) return fallback[0]
  return '安静看着牌面里的那处微光，答案往往藏在第一眼停住的地方'
}

function secondCardMeaning(card, reversed) {
  const list = reversed ? card?.meanings_shadow : card?.meanings_light
  return Array.isArray(list) && list[1] ? `另一层意思也在提醒你：${list[1]}。` : ''
}

function openingPose(tone, verdict) {
  if (verdict === 'no' || verdict === 'lean_no' || tone === 'cautionary') return 'think'
  if (verdict === 'yes' || verdict === 'lean_yes' || tone === 'hopeful') return 'celebrate'
  return 'guide'
}

function cardLeadLine({ pos, name, reversed, index, total, station }) {
  if (station === 'daily') {
    return reversed
      ? `今日停在浑天仪中央的，是倒悬的「${name}」。`
      : `今日停在浑天仪中央的，是「${name}」。`
  }
  if (station === 'yesno') {
    return reversed
      ? `天平旁翻出的这张「${name}」是逆位，像从背面递来的一句提醒：`
      : `天平旁翻出的这张「${name}」端端正正亮在这里：`
  }
  if (total === 1) {
    return reversed ? `桌心这张「${name}」倒着看你——` : `桌心这张「${name}」面向你展开——`
  }
  if (index === 0) {
    return reversed
      ? `先看落在「${pos}」的「${name}」，它是逆位——`
      : `先看落在「${pos}」的「${name}」——`
  }
  if (index === total - 1) {
    return reversed
      ? `最后目光收在「${pos}」这张逆位的「${name}」上——`
      : `最后目光收在「${pos}」的「${name}」上——`
  }
  return reversed
    ? `顺着星线往「${pos}」走，翻出的「${name}」带着逆位的暗影——`
    : `顺着星线往「${pos}」走，这里亮着「${name}」——`
}

/**
 * Convert an Oracle reading result + drawn 3D cards into an interactive multi-beat
 * 3D cutscene narrated by the Tarot Master in an authentic, non-AI midnight voice.
 */
export function buildReadingStory({ result, drawn = [], spread = null, station = 'ritual' }) {
  if (!result) return []
  if (result.cinema) result = { ...result, ...result.cinema, advice: result.cinema.closing }
  const beats = []
  const screenplay = (result.schema === 2 || result.schema_version === 3) && Array.isArray(result.beats)
    ? new Map(result.beats.map(beat => [beat.cardIndex, beat])) : null
  const toneLabel = TONE_META[result.tone]?.label || ''
  const verdictMeta = VERDICT_META[result.verdict]
  const spreadTitle = result.spreadNameCn || spread?.name_cn || '塔罗神谕'

  // Beat 0: Opening / overall atmosphere & reading thread
  const openingText = ((screenplay && result.opening) || result.summary || '').trim()
    || (station === 'yesno' && verdictMeta
      ? `天平落定在「${verdictMeta.label}」。`
      : `关于你问的这件事，桌面上的几张牌已经悄悄连成了一句话。`)

  beats.push({
    id: 'opening',
    kind: 'opening',
    badge: [spreadTitle, verdictMeta?.label || toneLabel].filter(Boolean).join(' · '),
    cardLabel: '',
    reversed: false,
    text: openingText,
    cardIndex: -1,
    emotion: 'observe', weight: 0.4, linksTo: [],
    pose: openingPose(result.tone, result.verdict),
  })

  // Beat 1..N: Card-by-card 3D spotlight beats (Tarot Master gazes at & levitates each card)
  const items = drawn.length ? drawn : result.cards || (screenplay ? result.beats : [])
  items.forEach((item, index) => {
    const card = item?.card || result.cards?.[index] || item
    if (!card) return
    const reversed = Boolean(item?.reversed)
    const pos = result.cards?.[index]?.position_cn || positionLabel(spread, index)
    const name = card.name_cn || card.name || `第 ${index + 1} 张`
    const orientation = reversed ? '逆位' : '正位'
    const line = screenplay?.get(index)
    if ((result.streaming || result.interrupted) && !line) return
    const emotion = line ? (Object.hasOwn(emotionPose, line.emotion) ? line.emotion : 'observe')
      : reversed ? 'remember' : 'observe'
    let text = line?.text
    if (!text) {
      const lead = cardLeadLine({ pos, name, reversed, index, total: items.length, station })
      text = (lead + pickCardMeaning(card, reversed) + '。' + secondCardMeaning(card, reversed)).replace(/。。+/g, '。')
    }

    beats.push({
      id: `card-${index}`,
      kind: 'card',
      badge: `${pos} · ${name}`,
      cardLabel: orientation,
      reversed,
      text, emotion, weight: line?.weight ?? 0.5, linksTo: line?.linksTo || [],
      cardIndex: station === 'ritual' ? index : -1,
      pose: emotionPose[emotion],
    })
  })

  for (const [i, link] of (result.connections || []).entries()) {
    const ids = link.card_indices
    if (!Array.isArray(ids) || ids.length < 2 || ids.length > 3 || new Set(ids).size !== ids.length ||
      !ids.every(index => Number.isInteger(index) && index >= 0 && index < items.length)) continue
    beats.push({ id: 'link-'+i, kind: 'connection', text: link.text, badge: '牌间呼应',
      cardLabel: ids.map(index => result.cards?.[index]?.name_cn).join(' · '),
      cardIndex: ids[0], card_indices: ids, linksTo: ids.slice(1), pose: 'divine', emotion: 'observe', weight: .7 })
  }
  // Narrative Echo beat (only when live AI or long oracle prose adds fresh voice beyond card list)
  const interp = (screenplay ? result.synthesis || '' : result.interpretation || '').trim()
  if (interp && (screenplay ? items.length > 1 : interp !== openingText && !result.offline)) {
    beats.push({
      id: 'narrative',
      kind: 'narrative',
      badge: '烛下低语',
      cardLabel: toneLabel,
      reversed: false,
      text: interp,
      cardIndex: -1,
      emotion: 'remember', weight: 0.65, linksTo: [],
      pose: 'divine',
    })
  }

  // Finale beat: Parting candlelight words
  const advice = (result.advice || '').trim()
  if (!advice && (result.streaming || result.interrupted)) return beats
  beats.push({
    id: 'advice',
    kind: 'advice',
    badge: '烛下寄语',
    cardLabel: '',
    reversed: false,
    text: advice || '今晚就看到这里。把这几张牌的影子留在心里，天亮后再看，你会更清楚该往哪走。',
    cardIndex: -1,
    emotion: 'release', weight: 0.35, linksTo: [],
    quiet: screenplay?.get(items.length - 1)?.emotion === 'release',
    pose: screenplay ? 'bless' : result.tone === 'cautionary' || result.verdict === 'no' ? 'guide' : 'celebrate',
  })

  if (result.clarifier) {
    const { card, text, card_indices } = result.clarifier
    beats.push({ id: 'clarifier', kind: 'clarifier', badge: '补牌 · '+card.name_cn, cardLabel: card.orientation,
      cardIndex: -1, card_indices, reversed: card.reversed, text, pose: 'guide', emotion: 'reassure', weight: .55, linksTo: [] })
  }
  return beats
}

// Group entire sentences for the subtitle band. Never manufacture a new ending.
export function subtitlePages(text, budget = 72) {
  const parts = text.match(/[^。！？!?]+[。！？!?]+[”」』]*|[\s\S]+$/g) || ['']
  const pages = []
  for (const part of parts) {
    if (!pages.length || pages.at(-1).length + part.length > budget) pages.push(part)
    else pages[pages.length - 1] += part
  }
  return pages.join('') === text ? pages : [text]
}
