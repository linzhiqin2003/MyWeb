"""RWS face data, keyed by the exact TarotCard.name used in ARCANA."""

import json
from pathlib import Path

KNOWLEDGE = Path(__file__).resolve().parents[1] / "knowledge"
CARDS = json.loads((KNOWLEDGE / "rws_cards.json").read_text("utf8"))


def card_at(name, index, reversed_, node):
    return {
        **node,
        **CARDS[name],
        "name": name,
        "index": index,
        "reversed": reversed_,
        "orientation": "逆位" if reversed_ else "正位",
    }
