import { readingLines } from './readingExport.js'
import { saveAs } from 'file-saver'
import { VERDICT_META } from './useTarotDeck.js'

export async function exportReading(result, drawn, type) {
  const name = 'ARCANA-' + result.spreadNameCn
  const lines = [
    'ARCANA · 林间观星阁',
    result.spreadNameCn,
    result.silent ? '默念一问' : result.question,
    VERDICT_META[result.verdict]?.label,
    ...(result.folio
      ? readingLines(result)
      : [
          result.summary,
          result.opening !== result.summary && result.opening,
          result.interpretation,
          result.advice,
          ...result.cards.map((c, i) => {
            const card = drawn[i]?.card
            const meaning = (c.reversed ? card?.meanings_shadow : card?.meanings_light)?.join('。')
            return (
              (c.position_cn || c.position) +
              '  ' +
              (c.name_cn || c.name) +
              (c.reversed ? '（逆位）' : '（正位）') +
              '\n' +
              (meaning || '')
            )
          }),
        ]),
  ].filter(Boolean)
  if (type === 'txt') {
    saveAs(new Blob(['\uFEFF', lines.join('\n\n')], { type: 'text/plain;charset=utf-8' }), name + '.txt')
    return
  }
  const { default: html2canvas } = await import('html2canvas')
  const article = document.createElement('article')
  article.style.cssText =
    'position:fixed;left:-1100px;top:0;box-sizing:border-box;width:800px;background:#0c1210;color:#ebe2ce;border:1px solid #c6a769;padding:56px;font:20px/1.85 STSongti-SC-Regular,serif;white-space:pre-wrap;overflow-wrap:anywhere'
  lines.forEach((line, i) => {
    const p = document.createElement('p')
    p.style.cssText = i < 2 ? 'margin:0;font-size:32px;color:#e3cb96;letter-spacing:3px' : 'margin:22px 0 0'
    p.textContent = line
    article.appendChild(p)
  })
  document.body.appendChild(article)
  try {
    const canvas = await html2canvas(article, {
      scale: 1.5,
      logging: false,
      backgroundColor: '#0c1210',
      // This printout is fully styled inline. Keep app themes (including
      // unsupported OKLCH page colors) and the WebGL canvas out of the clone.
      ignoreElements: (element) => element.matches('#app, style, link[rel=stylesheet]'),
    })
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('PNG')
    saveAs(blob, name + '.png')
  } finally {
    article.remove()
  }
}
