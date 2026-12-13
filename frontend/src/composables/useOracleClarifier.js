import { rollReversed, shuffleDeck } from './useTarotDeck.js'

export function useOracleClarifier(s, conversation, engine, remainder, refresh) {
  let request
  s.drawClarifier = async (choice = null) => {
    if (s.clarifying || s.result.clarifier || s.continuation || s.result.sensitive || s.result.mode === 'daily') return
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
    const token = request
    const target = token.target_card_index
    const targets = target == null ? s.result.clarifier_suggestion?.card_indices || [0] : [target]
    const selected = s.cards.find(c => c.name === token.card.name)
    s.fullScroll = false
    s.clarifying = true
    engine()?.startClarifier(selected, targets)
    const result = await conversation.extend('clarify', token)
    if (token !== request) return
    if (!result) {
      engine()?.confirmClarifier(null)
      s.clarifying = false
      s.fullScroll = true
      s.jumpStory(s.storyIndex)
      return
    }
    function land() {
      if (request !== token || !s.clarifying) return
      s.clarifying = s.offer = false
      refresh()
      s.jumpStory(s.storyBeats.length - 1)
    }
    if (engine()) engine().confirmClarifier(result.clarifier, land)
    else land()
  }
  return () => {
    request = null
  }
}
