import { saveAs } from 'file-saver'
import { VERDICT_META } from './useTarotDeck.js'

export async function exportReading(result, drawn, type) {
  const name = 'ARCANA-' + result.spreadNameCn
  const lines = [
    'ARCANA · 林间观星阁', result.spreadNameCn, result.question,
    VERDICT_META[result.verdict]?.label, result.summary, result.interpretation, result.advice,
    ...result.cards.map((c, i) => {
      const card = drawn[i]?.card
      const meaning = (c.reversed ? card?.meanings_shadow : card?.meanings_light)?.join('。')
      return (c.position_cn || c.position) + '  ' + (c.name_cn || c.name) + (c.reversed ? '（逆位）' : '（正位）') + '\n' + (meaning || '')
    }),
  ].filter(Boolean)
  if (type === 'txt') {
    saveAs(new Blob(['\uFEFF', lines.join('\n\n')], { type: 'text/plain;charset=utf-8' }), name + '.txt')
    return
  }
  const { default: html2canvas } = await import('html2canvas')
  const article = document.createElement('article')
  article.style.cssText = 'position:fixed;left:-1100px;top:0;width:800px;background:#0c1210;color:#ebe2ce;border:1px solid #c6a769;padding:56px;font:20px/1.85 STSongti-SC-Regular,serif;white-space:pre-wrap;overflow-wrap:anywhere'
  lines.forEach((line, i) => {
    const p = document.createElement('p')
    p.style.cssText = i < 2 ? 'font-size:32px;color:#e3cb96;letter-spacing:3px' : 'margin-top:22px'
    p.textContent = line
    article.appendChild(p)
  })
  document.body.appendChild(article)
  try {
    const canvas = await html2canvas(article, {
      scale: 1.5, logging: false, backgroundColor: '#0c1210',
      ignoreElements: element => element.classList.contains('at-stage'),
    })
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('PNG')
    saveAs(blob, name + '.png')
  } finally { article.remove() }
}
