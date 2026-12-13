import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three'
import { VERDICT_META } from '../../composables/useTarotDeck.js'
import { CARD_HEIGHT, CARD_WIDTH, computeSpreadSlots } from './spreadLayout.js'

// All measurements (including hit boxes) are in the same 2048 x 1336 space.
// Leave 144 of each page's 1024 units clear on the spine side.
const W = 2048, H = 1336, L = 474, R = 1570
const ROW = 192, FIRST = 210
const INK = '#301c12', BROWN = '#62381f', GOLD = '#966522', RED = '#862e26'
const SONG = '"STSongti-SC-Regular", "Songti SC", "Noto Serif CJK SC", SimSun, serif'
const HEI = '"STHeitiSC-Medium", "PingFang SC", "Noto Sans CJK SC", sans-serif'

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

function flourish(c, x, y, w) {
  line(c, x - w, y, x - 42)
  star(c, x, y, 24)
  line(c, x + 42, y, x + w)
}

function text(c, value, x, y, size, color = INK, align = 'center', width = 800, face = SONG) {
  c.font = '500 ' + size + 'px ' + face
  c.fillStyle = color
  c.textAlign = align
  c.fillText(value, x, y, width)
}

// Measure complete lines, including proportional digits and punctuation.
// Preserve code points when wrapping or reserving the final ellipsis.
function prose(c, value, x, y, size, width, lines, leading, color = INK, centered = false) {
  const chars = Array.from(String(value || '').replace(/\s+/g, ' ').trim())
  c.font = '500 ' + size + 'px ' + SONG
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
    text(c, part, x, y + leading * row, size, color, centered ? 'center' : 'left', width)
  }
}

function paper(c, vellum) {
  c.fillStyle = '#f5d59e'
  c.fillRect(0, 0, W, H)
  if (vellum?.width) {
    c.globalAlpha = 0.48
    c.drawImage(vellum, 0, 0, W, H)
    c.globalAlpha = 1
  }
  const edge = c.createLinearGradient(0, 0, W, 0)
  for (const u of [0, 0.5, 1]) {
    if (u > 0) edge.addColorStop(u - 0.09, '#763a0900')
    edge.addColorStop(u, '#763a0966')
    if (u < 1) edge.addColorStop(u + 0.09, '#763a0900')
  }
  c.fillStyle = edge
  c.fillRect(0, 0, W, H)
  for (const x of [38, 1120]) {
    c.strokeStyle = '#92632a85'
    c.lineWidth = 2
    c.strokeRect(x, 36, 890, H - 72)
    for (const xx of [x, x + 890]) {
      for (const yy of [36, H - 36]) star(c, xx, yy, 16)
    }
  }
}

function directory(c, state) {
  text(c, '占 卜 手 记', L, 119, 72, INK, 'center', 700, HEI)
  flourish(c, L, 189, 340)
  state.rows.forEach((entry, i) => {
    const y = FIRST + ROW * i
    const active = state.start + i === state.index
    if (active) star(c, 97, y + 93, 35)
    text(c, dateLabel(entry), 144, y + 55, 43, BROWN, 'left', 266)
    prose(c, entry.spreadNameCn, 436, y + 55, 43, 440, 1, 0, BROWN)
    prose(c, journalText(entry).question, 144, y + 128, 57, 732, 1, 0)
    line(c, active ? 80 : 144, y + ROW - 7, 871, active ? GOLD : '#84562b61', active ? 4 : 2)
  })
  text(c, '第 ' + (state.page + 1) + ' / ' + state.pages + ' 页', L, 1232, 46, BROWN)
  if (state.page) text(c, '‹ 上页', 187, 1232, 49, BROWN)
  if (state.page + 1 < state.pages) text(c, '下页 ›', 764, 1232, 49, BROWN)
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
    c.fillStyle = '#482411'
    c.fillRect(-4, -4, w + 8, h + 8)
    c.fillStyle = '#efce88'
    c.fillRect(0, 0, w, h)
    const img = images.get(card.img)
    if (img?.naturalWidth) c.drawImage(img, 3, 3, w - 6, h - 6)
    else {
      c.fillStyle = '#47352b'
      c.fillRect(3, 3, w - 6, h - 6)
      star(c, w / 2, h * 0.38, w * 0.32, '#f5cc80')
      text(c, card.name_cn || index + 1, w / 2, h * 0.77, w * 0.24, '#f5cc80', 'center', w * 0.86)
    }
    c.restore()
  }
}

function detail(c, entry, spread, images) {
  const { question, excerpt, closing, verdict, marks } = journalText(entry)
  const mid = R - (verdict ? 62 : 0)
  text(c, dateLabel(entry, true), mid, 94, 44, BROWN)
  text(c, entry.spreadNameCn || '占卜手记', mid, 161, 55, INK, 'center', 610, HEI)
  if (verdict) {
    c.save()
    c.translate(1887, 133)
    c.rotate(-0.08)
    c.strokeStyle = RED
    c.lineWidth = 6
    c.strokeRect(-74, -74, 148, 148)
    c.lineWidth = 2
    c.strokeRect(-65, -65, 130, 130)
    text(c, verdict, 0, 0, verdict.length === 1 ? 85 : 51, RED, 'center', 121, HEI)
    c.restore()
  }
  const two = Array.from(question).length > 12
  prose(c, question, R, two ? 233 : 259, 63, 792, 2, 71, INK, true)
  miniature(c, entry, spread, images)
  prose(c, excerpt, 1172, 736, 57, 798, closing ? 4 : 6, 75)
  if (closing) {
    flourish(c, R, 1026, 212)
    prose(c, closing, R, 1099, 56, 798, 2, 69, BROWN, true)
  }
  if (marks) text(c, marks, R, 1250, 44, BROWN)
  else star(c, R, 1251, 18)
}

function invitation(c) {
  text(c, '占 卜 手 记', L, 220, 82, INK, 'center', 740, HEI)
  flourish(c, L, 318, 308)
  c.save()
  c.translate(L, 743)
  c.strokeStyle = GOLD
  for (let i = 0; i < 96; i++) {
    c.rotate(Math.PI / 48)
    line(c, 298, 0, i % 8 ? 312 : 328, GOLD, i % 8 ? 2 : 5)
    if (!(i % 8)) star(c, 357, 0, i % 24 ? 11 : 22)
  }
  for (const [x, y, a, w] of [[326,326,0,2],[294,294,0,6],[260,260,0,3],
    [260,104,-0.42,5],[260,96,1.15,4],[260,195,1.15,3],[364,76,-0.42,6],[75,75,0,3]]) {
    c.beginPath()
    c.ellipse(0, 0, x, y, a, 0, Math.PI * 2)
    c.lineWidth = w
    c.stroke()
  }
  star(c, 0, 0, 69)
  c.restore()
  flourish(c, L, 1194, 152)
  flourish(c, R, 252, 210)
  text(c, '有些问题，', R, 394, 69)
  text(c, '值得留给未来的自己。', R, 493, 69)
  for (const [i, phrase] of ['当你完成第一次占卜，', '那一夜的牌与答案，', '便会留在这本书里。'].entries()) {
    text(c, phrase, R, 640 + i * 80, 57, BROWN)
  }
  text(c, '去起一局 →', R, 967, 65, RED)
  line(c, R - 191, 1028, R + 191)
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
