def interpret(card, local, density, intent):
    if not card["reversed"]:
        return dict(meaning=card["upright_core"], lens=None)
    scores = dict.fromkeys(card["reversals"], 0)
    scores[card["preferred_lens"]] += 2
    if card["preferred_lens"] == "release":
        scores["release"] += 3
    pos = card["position_cn"]
    if pos in ("阻力", "挑战", "卡点", "近未来", "未来") or (local or 0) < -0.4:
        scores["blocked"] += 3
    if pos in ("阴影", "自我", "旧伤", "面具", "希冀与惧", "水 · 情感") or intent == "reflect":
        scores["internalized"] += 3
    if density > 0.5:
        scores["internalized"] += 1
    if (local or 0) >= 0.7:
        scores["excess"] += 3
    if intent == "withdraw" or pos == "整合":
        scores["release"] += 2
    primary, other, *_ = sorted(scores, key=scores.get, reverse=True)
    return dict(lens=primary, meaning=card["reversals"][primary], alternative=other, scores=scores)
