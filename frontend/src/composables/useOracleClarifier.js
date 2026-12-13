import { rollReversed, shuffleDeck } from './useTarotDeck.js'

export function useOracleClarifier(s, conversation, engine, remainder, refresh) {
  let request
  s.drawClarifier = async (choice = null) => {
    if (s.result.clarifier || s.continuation || s.result.sensitive || s.result.mode === 'daily') return
    if (!request) {
      const used = new Set(s.drawn.map((item) => item.card.name))
      const cards = (remainder() || shuffleDeck(s.cards)).filter((c) => !used.has(c.name))
      const selected = cards[choice ?? Math.floor(Math.random() * cards.length)]
      request = {
        action_id: 'clarify-' + s.result.id,
        target_card_index: s.targetIndex === '' ? null : Number(s.targetIndex),
        card: { name: selected.name, reversed: rollReversed(s.result.allowReversed !== false) },
      }
    }
    const result = await conversation.extend('clarify', request)
    if (!result) return
    s.fullScroll = s.offer = false
    refresh()
    engine()?.showClarifier(result.clarifier, true)
    s.jumpStory(s.storyBeats.length - 1)
  }
  return () => {
    request = null
  }
}
