"""ARCANA's elemental strength convention. Alternative paths compare without reinforcement."""

from itertools import combinations

FRIENDS = ({"Fire", "Air"}, {"Water", "Earth"})
OPPOSITES = ({"Fire", "Water"}, {"Air", "Earth"})
VALUES = {"same": 2, "friendly": 1, "neutral": 0, "hostile": -2}
READ = {
    "same": "彼此放大",
    "friendly": "可以互相接应",
    "neutral": "各有自己的步调",
    "hostile": "在往不同方向用力",
}


def dignity(a, b):
    if a == b:
        return "same"
    if {a, b} in FRIENDS:
        return "friendly"
    return "hostile" if {a, b} in OPPOSITES else "neutral"


def analyze(cards, edges):
    relations, opposed = [], []
    neighbors = [[] for _ in cards]
    for a, b, kind in edges:
        relation = dignity(cards[a]["element"], cards[b]["element"])
        relations.append(dict(card_indices=[a, b], kind=kind, dignity=relation))
        if kind != "compare":
            for i, j in ((a, b), (b, a)):
                neighbors[i].append((j, VALUES[relation], 1.5 if kind == "tension" else 1))
    local = []
    for i, group in enumerate(neighbors):
        total = sum(w for _, _, w in group)
        local.append(round(sum(d * w for _, d, w in group) / (2 * total), 3) if total else None)
        for (a, *_), (b, *_) in combinations(group, 2):
            if {cards[a]["element"], cards[b]["element"]} in OPPOSITES:
                opposed.append([a, i, b])
    return dict(edges=relations, local=local, opposed_flanks=opposed)
