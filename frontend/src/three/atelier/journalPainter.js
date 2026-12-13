import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three'
import { VERDICT_META } from '../../composables/useTarotDeck.js'
import { CARD_HEIGHT, CARD_WIDTH, computeSpreadSlots } from './spreadLayout.js'

// All measurements (including hit boxes) are in the same 2048 x 1336 space.
// Leave 144 of each page's 1024 units clear on the spine side.
const W = 2048, H = 1336, L = 474, R = 1570
const ROW = 192, FIRST = 210
const INK = 'rgba(54, 29, 15, 0.87)'
const BROWN = 'rgba(104, 58, 28, 0.80)'
const GOLD = '#b4802f'
const GOLD_SOFT = 'rgba(154, 106, 40, 0.56)'
const RED = 'rgba(140, 41, 29, 0.84)'
const DISPLAY = '"Ma Shan Zheng", "Long Cang", "Kaiti SC", "STKaiti", "KaiTi", "BiauKai", serif'
const HAND = '"Long Cang", "LXGW WenKai TC", "Kaiti SC", "STKaiti", "KaiTi", "BiauKai", serif'
const PROSE = '"Cormorant Garamond", "LXGW WenKai TC", "Kaiti SC", "STKaiti", "KaiTi", "STFangsong", "FangSong", "ZCOOL XiaoWei", serif'

export function journalFontSamples(state) {
  if (!state) return []
  const display = ['占卜手记有些问题值得留给未来的自己去起一局倾向是不明确']
  const hand = ['默念一问']
  const prose = ['0123456789年月日第页上下续谈则补牌一张当你完成第一次占卜那一夜的牌与答案便会留在这本书里']
  for (const entry of state.rows || []) {
    if (entry.spreadNameCn) display.push(entry.spreadNameCn)
    const info = journalText(entry)
    hand.push(info.question)
    prose.push(dateLabel(entry))
  }
  if (state.current) {
    if (state.current.spreadNameCn) display.push(state.current.spreadNameCn)
    const info = journalText(state.current)
    if (info.verdict) display.push(info.verdict)
    hand.push(info.question, info.closing)
    prose.push(dateLabel(state.current, true), info.excerpt, info.marks)
  }
  return [
    ['400 72px "Ma Shan Zheng"', display.join('')],
    ['400 62px "Long Cang"', hand.join('')],
    ['400 56px "LXGW WenKai TC"', prose.join('') + hand.join('')],
    ['500 44px "Cormorant Garamond"', '0123456789'],
  ]
}

export function journalSize(mobile, level) {
  return level === 'low' ? [1024, 668] : mobile ? [1536, 1002] : [W, H]
}

export function journalTexture(size, maxAniso) {
  const canvas = document.createElement('canvas')
  ;[canvas.width, canvas.height] = size
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.flipY = false
  texture.anisotropy = Math.min(4, maxAniso)
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  return texture
}

export function journalHit(uv, state) {
  if (!uv || !state) return
  const x = uv.x * W, y = uv.y * H
  if (!state.current) {
    if (x >= R - 320 && x <= R + 320 && y > 836 && y < 1060) return { kind: 'begin' }
    return
  }
  if (x >= 1168 && x <= 2010 && y > 26 && y < 1310) return { kind: 'folio' }
  if (x < 30 || x > 880) return
  const row = Math.floor((y - FIRST) / ROW)
  if (row >= 0 && row < state.rows.length) {
    const top = FIRST + row * ROW
    return { kind: 'entry', index: state.start + row, rect: [30 / W, top / H, 880 / W, (top + ROW) / H] }
  }
  if (y >= FIRST + 5 * ROW) {
    if (x < 300 && state.page > 0) return { kind: 'page', index: -1 }
    if (x > 650 && state.page + 1 < state.pages) return { kind: 'page', index: 1 }
  }
}

export function journalText(entry) {
  const { folio, beats, opening, summary, synthesis, interpretation, advice } = entry
  const first = folio?.card_notes?.[0]
  const excerpt = folio?.overview || first?.text || opening || summary ||
    beats?.find(b => b.text)?.text || synthesis || interpretation || ''
  const closing = folio?.closing_note || advice || synthesis || ''
  return {
    question: entry.silent ? '默念一问' : entry.question?.trim() || '默念一问',
    excerpt, closing: closing === excerpt ? '' : closing,
    verdict: VERDICT_META[entry.verdict]?.label,
    marks: [entry.followups?.length && '续谈 ' + entry.followups.length + ' 则', entry.clarifier && '补牌一张']
      .filter(Boolean).join('　'),
  }
}

function dateLabel(entry, year = false) {
  const d = new Date(entry.createdAt)
  if (!Number.isFinite(d.getTime())) return ''
  return (year ? d.getFullYear() + ' 年 ' : '') + (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日'
}

function line(c, x, y, end, color = GOLD, weight = 2) {
  c.fillStyle = color
  c.fillRect(x, y, end - x, weight)
}

function star(c, x, y, r, color = GOLD) {
  c.save()
  c.translate(x, y)
  c.beginPath()
  c.moveTo(0, -r)
  for (let i = 0; i < 4; i++) {
    c.quadraticCurveTo(r * 0.12, -r * 0.14, r * 0.84, 0)
    c.rotate(Math.PI / 2)
  }
  c.fillStyle = color
  c.fill()
  c.restore()
}

function crescent(c, x, y, r, color = GOLD) {
  c.save()
  c.translate(x, y)
  c.strokeStyle = color
  c.lineWidth = 2.2
  c.beginPath()
  c.arc(0, 0, r, 0.35 * Math.PI, 1.65 * Math.PI)
  c.arc(r * 0.42, 0, r * 0.82, 1.52 * Math.PI, 0.48 * Math.PI, true)
  c.closePath()
  c.fillStyle = color
  c.fill()
  c.restore()
}

function flourish(c, x, y, w) {
  line(c, x - w, y, x - 46, GOLD, 2)
  star(c, x, y, 24, GOLD)
  line(c, x + 46, y, x + w, GOLD, 2)
}

function text(c, value, x, y, size, color = INK, align = 'center', width = 800, face = PROSE, blend = 'multiply') {
  c.save()
  if (blend) c.globalCompositeOperation = blend
  c.font = '400 ' + size + 'px ' + face
  c.fillStyle = color
  c.shadowColor = blend === 'multiply' ? 'rgba(98, 48, 16, 0.24)' : 'transparent'
  c.shadowBlur = blend === 'multiply' ? 2.6 : 0
  c.shadowOffsetY = blend === 'multiply' ? 0.6 : 0
  c.textAlign = align
  c.fillText(value, x, y, width)
  c.restore()
}

// Measure complete lines, including proportional digits and punctuation.
// Preserve code points when wrapping or reserving the final ellipsis.
function prose(c, value, x, y, size, width, lines, leading, color = INK, centered = false, face = PROSE) {
  const chars = Array.from(String(value || '').replace(/\s+/g, ' ').trim())
  c.font = '400 ' + size + 'px ' + face
  let i = 0
  for (let row = 0; row < lines && i < chars.length; row++) {
    let part = ''
    while (i < chars.length && c.measureText(part + chars[i]).width <= width) part += chars[i++]
    if (row + 1 === lines && i < chars.length) {
      const rest = Array.from(part)
      while (rest.length && c.measureText(rest.join('') + '…').width > width) rest.pop()
      part = rest.join('') + '…'
    } else if (/[，。！、？；：”]/.test(chars[i]) && part.length > 1) {
      part = Array.from(part).slice(0, -1).join('')
      i--
    }
    text(c, part, x, y + leading * row, size, color, centered ? 'center' : 'left', width, face)
  }
}

function paper(c, vellum) {
  c.fillStyle = '#f2cf93'
  c.fillRect(0, 0, W, H)
  if (vellum?.width) {
    c.globalAlpha = 0.56
    c.drawImage(vellum, 0, 0, W, H)
    c.globalAlpha = 1
  }
  const edge = c.createLinearGradient(0, 0, W, 0)
  for (const u of [0, 0.5, 1]) {
    if (u > 0) edge.addColorStop(u - 0.1, '#6f340800')
    edge.addColorStop(u, u === 0.5 ? '#5b280582' : '#6c34086b')
    if (u < 1) edge.addColorStop(u + 0.1, '#6f340800')
  }
  c.fillStyle = edge
  c.fillRect(0, 0, W, H)
  const vertical = c.createLinearGradient(0, 0, 0, H)
  vertical.addColorStop(0, '#6e370a4a')
  vertical.addColorStop(0.11, '#6e370a00')
  vertical.addColorStop(0.89, '#6e370a00')
  vertical.addColorStop(1, '#6e370a52')
  c.fillStyle = vertical
  c.fillRect(0, 0, W, H)
  for (const x of [38, 1120]) {
    c.strokeStyle = GOLD_SOFT
    c.lineWidth = 2.2
    c.strokeRect(x, 36, 890, H - 72)
    c.strokeStyle = 'rgba(146, 99, 42, 0.34)'
    c.lineWidth = 1.2
    c.strokeRect(x + 9, 45, 872, H - 90)
    for (const xx of [x, x + 890]) {
      for (const yy of [36, H - 36]) star(c, xx, yy, 16, GOLD)
    }
    crescent(c, x + 445, 36, 11, GOLD)
  }
}

function directory(c, state) {
  text(c, '占 卜 手 记', L, 118, 86, INK, 'center', 720, DISPLAY)
  flourish(c, L, 189, 340)
  state.rows.forEach((entry, i) => {
    const y = FIRST + ROW * i
    const active = state.start + i === state.index
    if (active) star(c, 96, y + 96, 34, GOLD)
    text(c, dateLabel(entry), 144, y + 54, 44, BROWN, 'left', 266, PROSE)
    prose(c, entry.spreadNameCn, 434, y + 54, 44, 442, 1, 0, BROWN, false, PROSE)
    prose(c, journalText(entry).question, 144, y + 128, 60, 732, 1, 0, INK, false, HAND)
    line(c, active ? 80 : 144, y + ROW - 7, 871, active ? GOLD : 'rgba(132, 86, 43, 0.34)', active ? 3.5 : 1.8)
  })
  text(c, '第 ' + (state.page + 1) + ' / ' + state.pages + ' 页', L, 1232, 46, BROWN, 'center', 340, PROSE)
  if (state.page) text(c, '‹ 上页', 187, 1232, 48, BROWN, 'center', 220, PROSE)
  if (state.page + 1 < state.pages) text(c, '下页 ›', 764, 1232, 48, BROWN, 'center', 220, PROSE)
}

function miniature(c, entry, spread, images) {
  const cards = entry.cards || []
  if (!cards.length) return flourish(c, R, 508, 180)
  const layout = spread?.layout?.length === cards.length ? spread : {
    card_count: cards.length, layout: cards.map((_, i) => ({ x: i * 40, y: 0 })),
  }
  const slots = computeSpreadSlots(layout)
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
  for (const { x, z, rotY, scale } of slots) {
    const cos = Math.abs(Math.cos(rotY)), sin = Math.abs(Math.sin(rotY))
    const dx = (CARD_WIDTH * cos + CARD_HEIGHT * sin) * scale / 2
    const dy = (CARD_HEIGHT * cos + CARD_WIDTH * sin) * scale / 2
    x0 = Math.min(x0, x - dx)
    x1 = Math.max(x1, x + dx)
    y0 = Math.min(y0, z - dy)
    y1 = Math.max(y1, z + dy)
  }
  const ratio = Math.min(720 / (x1 - x0), 314 / (y1 - y0))
  for (const { index, x, z, rotY, scale } of slots) {
    const card = cards[index]
    const w = CARD_WIDTH * ratio * scale, h = CARD_HEIGHT * ratio * scale
    c.save()
    c.translate(R + ratio * (x - (x0 + x1) / 2), 508 + ratio * (z - (y0 + y1) / 2))
    c.rotate(-rotY + (card.reversed ? Math.PI : 0))
    c.translate(-w / 2, -h / 2)
    c.fillStyle = 'rgba(72, 36, 15, 0.34)'
    c.fillRect(-2, 2, w + 7, h + 7)
    c.fillStyle = '#522c14'
    c.fillRect(-4, -4, w + 8, h + 8)
    c.fillStyle = '#e5be74'
    c.fillRect(0, 0, w, h)
    const img = images.get(card.img)
    if (img?.naturalWidth) {
      c.drawImage(img, 3, 3, w - 6, h - 6)
      // Gently glaze the miniature plate so it absorbs the same candlelit parchment warmth.
      c.globalCompositeOperation = 'multiply'
      c.fillStyle = 'rgba(244, 214, 158, 0.30)'
      c.fillRect(3, 3, w - 6, h - 6)
      c.globalCompositeOperation = 'source-over'
      c.strokeStyle = 'rgba(130, 84, 32, 0.45)'
      c.lineWidth = 1.6
      c.strokeRect(3, 3, w - 6, h - 6)
    } else {
      c.fillStyle = '#47352b'
      c.fillRect(3, 3, w - 6, h - 6)
      star(c, w / 2, h * 0.38, w * 0.32, '#f5cc80')
      text(c, card.name_cn || index + 1, w / 2, h * 0.77, w * 0.26, '#f5cc80', 'center', w * 0.86, HAND, 'source-over')
    }
    c.restore()
  }
}

function detail(c, entry, spread, images) {
  const { question, excerpt, closing, verdict, marks } = journalText(entry)
  const mid = R - (verdict ? 62 : 0)
  text(c, dateLabel(entry, true), mid, 92, 44, BROWN, 'center', 610, PROSE)
  text(c, entry.spreadNameCn || '占卜手记', mid, 162, 66, INK, 'center', 620, DISPLAY)
  if (verdict) {
    c.save()
    c.globalCompositeOperation = 'multiply'
    c.translate(1887, 133)
    c.rotate(-0.08)
    c.strokeStyle = RED
    c.lineWidth = 5.5
    c.strokeRect(-74, -74, 148, 148)
    c.lineWidth = 2
    c.strokeRect(-65, -65, 130, 130)
    text(c, verdict, 0, 2, verdict.length === 1 ? 92 : 56, RED, 'center', 124, DISPLAY)
    c.restore()
  }
  const two = Array.from(question).length > 12
  prose(c, question, R, two ? 232 : 258, 72, 796, 2, 72, INK, true, HAND)
  miniature(c, entry, spread, images)
  prose(c, excerpt, 1172, 736, 58, 798, closing ? 4 : 6, 76, INK, false, PROSE)
  if (closing) {
    flourish(c, R, 1026, 212)
    prose(c, closing, R, 1100, 64, 798, 2, 70, BROWN, true, HAND)
  }
  if (marks) text(c, marks, R, 1250, 44, BROWN, 'center', 760, PROSE)
  else star(c, R, 1251, 18, GOLD)
}

function invitation(c) {
  text(c, '占 卜 手 记', L, 218, 96, INK, 'center', 740, DISPLAY)
  flourish(c, L, 318, 308)
  c.save()
  c.translate(L, 743)
  c.strokeStyle = GOLD
  for (let i = 0; i < 96; i++) {
    c.rotate(Math.PI / 48)
    line(c, 298, 0, i % 8 ? 312 : 328, GOLD, i % 8 ? 2 : 5)
    if (!(i % 8)) star(c, 357, 0, i % 24 ? 11 : 22, GOLD)
  }
  for (const [x, y, a, w] of [[326,326,0,2],[294,294,0,6],[260,260,0,3],
    [260,104,-0.42,5],[260,96,1.15,4],[260,195,1.15,3],[364,76,-0.42,6],[75,75,0,3]]) {
    c.beginPath()
    c.ellipse(0, 0, x, y, a, 0, Math.PI * 2)
    c.lineWidth = w
    c.stroke()
  }
  star(c, 0, 0, 69, GOLD)
  c.restore()
  flourish(c, L, 1194, 152)
  flourish(c, R, 252, 210)
  text(c, '有些问题，', R, 392, 82, INK, 'center', 780, DISPLAY)
  text(c, '值得留给未来的自己。', R, 494, 82, INK, 'center', 780, DISPLAY)
  for (const [i, phrase] of ['当你完成第一次占卜，', '那一夜的牌与答案，', '便会留在这本书里。'].entries()) {
    text(c, phrase, R, 642 + i * 80, 64, BROWN, 'center', 780, HAND)
  }
  text(c, '去起一局 →', R, 967, 74, RED, 'center', 600, DISPLAY)
  line(c, R - 191, 1028, R + 191, GOLD, 2.5)
}

export function paintJournal(ctx, state, images = new Map(), vellum) {
  ctx.save()
  ctx.scale(ctx.canvas.width / W, ctx.canvas.height / H)
  ctx.textBaseline = 'middle'
  paper(ctx, vellum)
  if (state.current) {
    directory(ctx, state)
    detail(ctx, state.current, state.spread, images)
  } else invitation(ctx)
  ctx.restore()
}
