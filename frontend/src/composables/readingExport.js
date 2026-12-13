export function readingLines(reading) {
  const { folio, cards, followups, clarifier } = reading
  return [
    reading.sensitive && !reading.support && reading.opening,
    folio.overview,
    folio.pattern_insight,
    ...folio.card_notes.flatMap(({ text, position_cn, cardIndex: i }) => [
      position_cn + ' · ' + cards[i].name_cn + (cards[i].reversed ? ' 逆位' : ' 正位'),
      text,
    ]),
    ...(folio.connection_notes || []).map((link) => link.text),
    ...folio.action_anchors,
    folio.closing_note,
    ...(followups || []).flatMap((turn) => ['追问 · ' + turn.question, turn.text]),
    ...(clarifier ? ['补牌 · ' + clarifier.card.name_cn + ' ' + clarifier.card.orientation, clarifier.text] : []),
  ].filter(Boolean)
}
