from itertools import combinations

from .dignities import READ


def connections(spread, cards, stats):
    """Prioritize structural axes, then repeated objects and ranks over mere adjacency."""
    candidates = []

    def add(score, kind, indices, evidence):
        candidates.append((score, dict(kind=kind, card_indices=indices, evidence=evidence)))

    if spread == "decision":
        add(100, "choice_fork", [1, 2, 4], "用课题这把尺并排衡量两条路，谁来承担代价")
    if spread == "celtic_cross":
        for score, indices, evidence in [
            (100, [0, 1], "横在眼前的矛盾"),
            (100, [2, 4, 9], "根基怎样把目标变成可看见的结果"),
            (98, [3, 0, 5], "过去带来的惯性和近期转机"),
            (99, [6, 7], "个人选择和外部条件"),
            (98, [8, 9], "担忧与可能的结局有何不同"),
        ]:
            add(score, "contrast" if len(indices) == 2 else "bridge", indices, evidence)
    if spread == "relationship":
        add(95, "bridge", [0, 2, 1], "两个人的表现怎样形成互动")
    if spread == "shadow":
        add(95, "contrast", [0, 2], "外在的保护和不易说出口的需要")
        add(94, "bridge", [1, 3], "怎样在靠近时给自己留下选择")
    for a, b in combinations(cards, 2):
        motifs = sorted(set(a["motifs"]) & set(b["motifs"]))
        if motifs:
            add(
                85 if "天平" in motifs or "蒙眼" in motifs else 64,
                "echo",
                [a["index"], b["index"]],
                "共同画面有" + "、".join(motifs),
            )
    for echo in stats["numeric_echoes"]:
        add(80, "echo", echo["card_indices"][:3], f"同为数字{echo['rank']}，都牵涉{echo['theme']}")
    if len(stats["courts"]) >= 2:
        add(62, "court_mirror", stats["courts"][:3], "对照不同的处事方式，不推测性别")
    for edge in stats["dignities"]["edges"]:
        kind = {"compare": "contrast", "tension": "contrast", "support": "bridge"}.get(
            edge["kind"], "cause_effect"
        )
        add(55 if edge["dignity"] == "hostile" else 45, kind, edge["card_indices"], READ[edge["dignity"]])
    result = []
    for _, candidate in sorted(candidates, key=lambda x: -x[0]):
        if not any(set(r["card_indices"]) == set(candidate["card_indices"]) for r in result):
            result.append(candidate)
    limit = 3 if spread == "celtic_cross" else 2 if len(cards) >= 4 else 1
    return result[:limit]


def target(cards, stats):
    def tension(edge):
        pair = [cards[i] for i in edge["card_indices"]]
        return (
            3 * (edge["dignity"] == "hostile")
            + 2 * (edge["kind"] == "tension")
            + sum(c["weight"] + c["reversed"] for c in pair)
        )

    edges = stats["dignities"]["edges"]
    indices = max(edges, key=tension)["card_indices"] if edges else [0]
    return dict(
        card_indices=indices,
        focus="与".join(cards[i]["position_cn"] for i in indices) + "之间还可以怎样调整？"
        if edges
        else "这份提醒可以怎样落到今天？",
    )
