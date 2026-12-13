from collections import Counter, defaultdict
from math import comb

from .dignities import analyze, dignity

RANKS = (
    "",
    "萌芽",
    "平衡与选择",
    "协作与表达",
    "稳定的代价",
    "失衡与摩擦",
    "给予与接受",
    "评估和试探",
    "反复投入的力气",
    "接近成熟的愿望",
    "事情走到尽头时的分量",
)
ELEMENTS = {"Fire": "火", "Air": "风", "Water": "水", "Earth": "土"}


def diagnose(cards, graph):
    n = len(cards)
    majors = [c for c in cards if c["family"] == "major"]
    m = len(majors)
    suits = Counter(c["suit"] for c in cards if c["family"] != "major")
    elements = Counter(c["element"] for c in cards)
    ranks = defaultdict(list)
    courts = []
    for i, c in enumerate(cards):
        if c["family"] == "pip":
            ranks[c["rank"]].append(i)
        elif c["family"] == "court":
            courts.append(i)
    peak = max(elements.values())
    leaders = [e for e in elements if elements[e] == peak]
    rev = sum(c["reversed"] for c in cards)
    return dict(
        major=m,
        minor=n - m,
        major_ratio=m / n,
        major_tail=sum(comb(22, k) * comb(56, n - k) for k in range(m, n + 1)) / comb(78, n),
        central_majors=[c["index"] for c in majors if c["weight"] > 1],
        suits=dict(suits),
        elements=dict(elements),
        suit_elements=dict(Counter(c["element"] for c in cards if c["family"] != "major")),
        element_voids=[e for e in ELEMENTS if e not in elements] if n >= 4 else [],
        dominant=leaders[0] if n >= 4 and len(leaders) == 1 and peak * 2 >= n else None,
        courts=courts,
        reversed_count=rev,
        reversal_density=rev / n,
        numeric_echoes=[dict(rank=k, card_indices=v, theme=RANKS[k]) for k, v in ranks.items() if len(v) > 1],
        progression=[
            [a, b, cards[b]["rank"] - cards[a]["rank"]]
            for a, b, t in graph["edges"]
            if t == "sequence" and cards[a]["family"] == cards[b]["family"] == "pip"
        ],
        position_affinity=[
            dignity(c["element"], node["element"])
            for c, node in zip(cards, graph["nodes"])
            if "element" in node
        ],
        dignities=analyze(cards, graph["edges"]),
    )
