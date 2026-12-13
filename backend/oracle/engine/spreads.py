import json

from .catalog import KNOWLEDGE

# ARCANA uses Foundation at 3 and Goal at 5. Crossing rotation never inverts a card.
RULESET = "arcana-rws-1"
SPREADS = json.loads((KNOWLEDGE / "spread_rules.json").read_text("utf8"))
