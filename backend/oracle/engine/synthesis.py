"""One canonical reading plan shared by narration, fallback, streaming and validation."""

from .catalog import card_at
from .diagnostics import diagnose
from .editorial import (
    MEDICAL_FIRST,
    VERDICTS,
    angles,
    directions,
    meeting_opening,
    narrative_question,
    signal,
    situation,
    strands,
)
from .question import polarity_verdict, triage
from .resonance import connections, target
from .reversals import interpret
from .spreads import RULESET, SPREADS

VISIBLE = {"opening", "beats", "connections", "synthesis", "closing"}
ARRAYS = {"suggestions", "action_anchors"}


def build_brief(question, spread, draw, mode="ritual", *, silent=False):
    graph = SPREADS[spread]
    cards = [
        card_at(c["name"], i, c.get("reversed", False), node)
        for i, (c, node) in enumerate(zip(draw, graph["nodes"], strict=True))
    ]
    frame = triage(question, silent)
    question = "" if frame["silent"] else question.strip()
    stats = diagnose(cards, graph)
    topics = situation(question)
    for i, c in enumerate(cards):
        c.update(interpret(c, stats["dignities"]["local"][i], stats["reversal_density"], frame["intent"]))
        if frame["silent"]:
            # Silence supplies no evidence of a relationship or other life context.
            c["meaning"] = c["meaning"].replace("双方", "两边")
            if c["name"] == "Temperance" and not c["reversed"]:
                c["meaning"] = "在流动里找恰好的分寸"
        if "meeting" in topics and c["name"] == "Queen of Swords" and not c["reversed"]:
            c["meaning"] = "心里守住界限，先把对方的请求听清"
        # Keep a depicted figure separate from any physical symptoms in the question.
        if "medical" in frame["risks"] and c["name"] == "Nine of Swords":
            c["meaning"] = (
                "一件事反复想，也不会多出一份证据"
                if not c["reversed"]
                else "让独自反复揣想的事有机会得到核实"
            )
    return dict(
        ruleset=RULESET,
        question=question,
        silent=frame["silent"],
        frame=frame,
        topics=topics,
        strands=strands(question),
        mode=mode,
        spread=spread,
        grammar=graph["grammar"],
        axes=graph["axes"],
        cards=cards,
        diagnostics=stats,
        pattern=signal(cards, stats),
        connections=connections(spread, cards, stats),
        clarifier_suggestion=target(cards, stats),
        verdict=polarity_verdict(cards, question) if mode == "yesno" else "",
    )


def evidence(brief):
    fields = (
        "index",
        "position_cn",
        "role",
        "name_cn",
        "orientation",
        "element",
        "flip_cue",
        "visual_anchors",
        "image_terms",
        "meaning",
        "lens",
    )
    cards = [{k: c[k] for k in fields} for c in brief["cards"]]
    # Omit scoring weights, alternate reversal readings and internal model identifiers.
    return dict(
        question=narrative_question(brief),
        silent=brief["silent"],
        horizon=brief["frame"]["horizon"],
        guidance=directions(brief),
        grammar=brief["grammar"],
        cards=cards,
        edges=brief["diagnostics"]["dignities"]["edges"],
        pattern=brief["pattern"],
        connections=brief["connections"],
        verdict=VERDICTS.get(brief["verdict"], ""),
    )


def stages(brief):
    n, m = len(brief["cards"]), len(brief["connections"])
    yield "opening", None
    for i in range(n):
        yield "beats", i
    for i in range(m):
        yield "connections", i
    if m:
        yield "synthesis", None
    yield "closing", None
    if n > 1:
        yield "overview", None
        if brief["pattern"]:
            yield "pattern_insight", None
    for i in range(n):
        yield "card_notes", i
    for i in range(m):
        yield "connection_notes", i
    yield "action_anchors", None
    if n > 1:
        yield "closing_note", None
    yield "suggestions", None


def beat(card, text, origin):
    i = card["index"]
    return dict(
        cardIndex=i,
        card_indices=[i],
        position_cn=card["position_cn"],
        name=card["name"],
        reversed=card["reversed"],
        lens=card["lens"],
        text=text,
        origin=origin,
        emotion="remember" if card["reversed"] else ("observe", "question", "reassure")[i % 3],
        weight=0.42 + 0.15 * card["weight"],
        linksTo=[],
    )


def steps(brief):
    frame = brief["frame"]
    topics = brief["topics"]
    if "medical" in frame["risks"]:
        result = [MEDICAL_FIRST]
        if "privacy" in topics:
            result.append("等身体得到照顾，再就一处存疑的约定，请对方一起核对原始记录。")
        return result
    if frame["risks"]:
        return [frame["guidance"]]
    if brief["silent"]:
        return ["对照心里默念的那件事，先分清哪一处还在空耗力气，再挑一个今天就能动的小切口试一步。"]
    if "rest" in topics:
        return ["今晚匀一点时间给睡眠。如果倦意持续、影响日常生活，可以找医生谈谈。"]
    if "meeting" in topics:
        return ["「今天这件事，您最希望先谈清哪一处？」"]
    if "raise" in topics:
        return ["拿最近多接的一项活和它带来的变化，约主管聊一聊这轮调薪的时间。"]
    if "purchase" in topics:
        return ["找一位正碰上这个麻烦的人，当面报出实际价格，问「这个价，你今天愿意付钱试一次吗？」"]
    if "exchange" in topics:
        return [
            "请对方写清职责、能拍板的事和股权兑现条件。",
            "用新收入减去每月固定支出，算清储蓄能填多久的差额。",
        ]
    if "contact" in topics or frame["third_party"]:
        if "privacy" in topics:
            return ["先找一处有权核实的记录，问「我看到这里和说好的有点出入，方便一起核对吗？」"]
        return ["可以发一句「最近好像聊得少了点，有空的时候，想听听你这阵子过得怎么样。」"]
    if brief["spread"] == "decision":
        return ["挑两条路都要付出的一样东西，问清它各要花掉多少，能不能收回来。"]
    if brief["spread"] == "shadow":
        return ["下次需要一点距离，可以试着说「我想缓一缓，晚点再聊」。"]
    if brief["spread"] == "relationship":
        return ["挑个彼此都不赶时间的时候，只说一件你亲眼见到、想听听对方怎么看的事。"]
    if brief["mode"] == "daily":
        return ["今天被催促时，先留一分钟想清楚再回答。"]
    return ["今晚回想一次让你犹豫的情景，把亲眼见到的事和自己的揣测分开。"]


def local_beat(card, single):
    label = f"「{card['position_cn']}」"
    image = card["spoken"]
    if single:
        return label + image
    meaning = card["meaning"]
    lead = ("这一处，我更在意", "回过头来看这里，", "若问我，我会留意", "顺着这一点再看，")[
        card["index"] % 4
    ]
    if (
        len(label + image + meaning) + len(lead) + 1 > 55
        or len(label + image + meaning) >= 34
        and card["index"] % 2
    ):
        lead = ""
    return label + image + lead + meaning + "。"


def quiet_note(card, brief):
    """Substantive blind-reading note: real tarot meaning without guessing private domain."""
    from .guards import PRIVATE_GUESS

    position = card["position_cn"]
    meaning = card["meaning"]
    safe_meaning = "" if PRIVATE_GUESS.search(meaning) else f"核心落在「{meaning}」。"
    if position == "希冀与惧":
        thought = "这件事往往同时牵着期待与顾虑，最盼着成真的那一头，也常常是你最怕付代价的地方。"
    elif card.get("lens"):
        thought = {
            "release": "这张逆位不是坏兆头，而是在提示旧束缚正在松动，把多余的负担卸下来，才有空间往前走。",
            "internalized": "这股力气现在往内收着，不必急着向外催结果，先把自己的真实底线和节奏理清更要紧。",
            "blocked": "眼下在这处有些卡顿，继续按老办法硬推只会更耗人，先停下来查清堵点再换个切口。",
            "excess": "这股劲头给得太满，反而容易盖过真正的重点，先收一收力道、留出余地再作判断。",
        }[card["lens"]]
    else:
        thought = {
            "Water": "水元素落在这里，提醒你先尊重真实的感受与直觉，把心里的起伏认清楚，比硬讲道理更有用。",
            "Earth": "土元素落在这里，讲究实在和可落地，别停在空想上，能一步步做出来、摸得着的进展才靠得住。",
            "Air": "风元素落在这里，关键是清醒取舍与划清界线，把事实和揣测拆开看，决定自然会利落许多。",
            "Fire": "火元素落在这里，重在主动起势与打破僵局，光在原地盘算走不出去，趁势先迈出一小步最见效。",
        }[card["element"]]
    return f"「{position}」这一处，{safe_meaning}" + thought


def local_note(card, brief):
    """Use the card's second observation and the most relevant actual layout edge."""
    i = card["index"]
    cards = brief["cards"]
    roles = (
        "这里先谈",
        "我想多看一眼",
        "把目光挪到",
        "这一处问的是",
        "顺着牌面看",
        "另一件值得辨认的事是",
        "在这里，留意",
        "再远一点看",
        "这一张牵动的是",
        "最后看一看",
    )
    start = roles[i] + card["role"] + "。"
    if brief["silent"]:
        return quiet_note(card, brief)
    depth = card["reflection"]
    if len(cards) == 1:
        start = card["meaning"] + "。"
        if "meeting" in brief["topics"] and card["name"] == "Queen of Swords" and not card["reversed"]:
            return depth
        if "raise" in brief["topics"]:
            return "多接的事若成了惯例，贡献反而容易被忽略。即便值得开口，预算和审批时间也会左右结果，谈了不保证获批。"
        return start + depth
    if card["position_cn"] == "希冀与惧":
        depth = "你盼着的变化和害怕失去的东西，可能恰好指向同一处。" + depth
    if card["name"] == "Six of Pentacles" and "exchange" in brief["topics"]:
        depth = "少拿的薪水从第一天就算数。换来的股权何时能兑现，职责变大时能否自己拍板，这两件事都值得先问明白。"
    edges = [e for e in brief["diagnostics"]["dignities"]["edges"] if i in e["card_indices"]]
    if not edges:
        return start + depth
    edge = max(edges, key=lambda e: e["kind"] in ("tension", "compare"))
    other = cards[next(j for j in edge["card_indices"] if i != j)]
    link = "「" + other["position_cn"] + "」"
    extra = {
        "friendly": f"在{link}这一头，或许能找到一点接应。",
        "hostile": f"若与{link}难以两全，先顾最难挽回的那一头。",
        "neutral": f"它和{link}不必同一天有答案。",
        "same": f"对照{link}，同一种力气用在两处，能不能长久？",
    }[edge["dignity"]]
    return start + depth + (extra if len(cards) >= 7 or edge["kind"] == "tension" else "")


def local_link(group, link):
    a, b = group[0], group[-1]
    titles = "、".join(c["name_cn"] for c in group)
    tag = link["kind"]
    shared = link["evidence"]
    if tag == "echo" and shared.startswith("共同画面有"):
        return (
            titles
            + "都画了"
            + shared.removeprefix("共同画面有")
            + "。同一样东西落到两处，谁能用它，谁又得看着别人怎么用？"
        )
    if tag == "choice_fork":
        return (
            "让两条路都回答"
            + b["name_cn"]
            + "问的这一句，得到的好处归谁，代价由谁来付，选择权还在不在自己手里？"
        )
    if tag == "court_mirror":
        return titles + "像几种不同的姿态。可以先听听哪一种声音说得最响，又有哪一种一直没轮到开口。"
    if tag == "contrast":
        return (
            "「"
            + a["position_cn"]
            + "」和「"
            + b["position_cn"]
            + "」牵动着彼此。若眼下只能先顾一头，最等不得的会是哪一边？"
        )
    return (
        "从"
        + a["name_cn"]
        + "走到"
        + b["name_cn"]
        + "，值得留心的恰是中间那一步。前一处的选择，会给后一处留下多少余地？"
    )


def fallback(brief):
    """Offline copy uses a different sentence for the face, the voice and the written note."""
    f, cards = brief["frame"], brief["cards"]
    n = len(cards)
    verdict = brief["verdict"]
    opening = f["guidance"] if f["risks"] or f["external"] else ""
    if verdict and not f["risks"]:
        opening = VERDICTS[verdict] + "。" + (opening or "这份倾向只说眼前这一步。")
    if not opening:
        opening = (
            "心里默念的那件事不必说出口，我们直接顺着牌面的走势与转折往下看。"
            if f["silent"]
            else (
                "有一句话，想送给今天的你。"
                if n == 1
                else "先陪我看一眼桌上这张" + cards[0]["name_cn"] + "。"
            )
        )
    notes = [local_note(c, brief) for c in cards]
    lines = [local_beat(c, n == 1) for c in cards]
    ideas = angles(brief) if not f["silent"] else []
    if not f["risks"] and not f["external"] and not verdict and ideas:
        opening = ideas[0]
        if n == 1 and "meeting" in brief["topics"]:
            opening = meeting_opening(brief["question"])
    values = dict(
        opening=opening,
        beats=lines,
        card_notes=notes,
        closing="对照心里那件事，放下空耗自己的旧做法，挑一个小切口往前迈一步。"
        if f["silent"]
        else "答案可以慢一点，你的感受也有分量。",
        action_anchors=steps(brief)[: 1 if n == 1 else 2],
        suggestions=[
            f"怎样理解{cards[0]['name_cn']}里的那处细节？",
            f"「{cards[-1]['position_cn']}」还可以怎样读？",
        ],
    )
    if n == 1:
        return values
    links, details = [], []
    for conn in brief["connections"]:
        group = [cards[i] for i in conn["card_indices"]]
        links.append(local_link(group, conn))
        a, b = group[0], group[-1]
        if brief["silent"]:
            details.append(
                f"从「{a['position_cn']}」走到「{b['position_cn']}」，重心已经起了变化。对照心里那件事看，现在更该先卸下前半段的惯性，还是先接住后半段的新势头？"
            )
        else:
            details.append(
                f"如果「{a['position_cn']}」已经有了转机，「{b['position_cn']}」却没有改变，"
                f"还需要单独确认的，可能正是{b['role']}。"
            )
    values.update(
        connections=links,
        connection_notes=details,
        synthesis=(
            "这几张牌连起来，指的是一次清晰的重心转移：别再原地反复消耗，顺着牌面提示的新方向落到实处。"
            if brief["silent"]
            else SPREADS[brief["spread"]]["invitation"]
        ),
        overview=ideas[1]
        if len(ideas) > 1
        else f"读这副牌，我会把「{cards[0]['position_cn']}」和「{cards[-1]['position_cn']}」放在一处。"
        + (
            "牌无法指认背叛，怀疑还需要事实来核对。"
            if "privacy" in brief["topics"]
            else f"从{cards[0]['meaning']}，到{cards[-1]['meaning']}，中间还有可以选择的余地。"
        ),
        closing_note="想再说一点的时候，我还在这里。" if f["silent"] else "给自己留些能转身的地方。",
    )
    if brief["pattern"]:
        values["pattern_insight"] = brief["pattern"]
    return values


def document(brief, values, origins):
    def origin(key, i=None):
        return origins.get((key, i), "template")

    cards = brief["cards"]
    beats = [beat(c, values["beats"][i], origin("beats", i)) for i, c in enumerate(cards)]
    cinema = dict(
        opening=values["opening"], beats=beats, closing=values["closing"], yes_no=brief["verdict"] or None
    )
    folio = {
        k: values[k]
        for k in ("overview", "pattern_insight", "action_anchors", "closing_note")
        if k in values
    }
    folio["card_notes"] = [
        dict(
            cardIndex=i,
            position_cn=c["position_cn"],
            text=values["card_notes"][i],
            origin=origin("card_notes", i),
        )
        for i, c in enumerate(cards)
    ]
    if brief["connections"]:
        cinema["synthesis"] = values["synthesis"]
        cinema["connections"] = [
            {**conn, "text": values["connections"][i], "origin": origin("connections", i)}
            for i, conn in enumerate(brief["connections"])
        ]
        folio["connection_notes"] = [
            dict(
                card_indices=c["card_indices"],
                text=values["connection_notes"][i],
                origin=origin("connection_notes", i),
            )
            for i, c in enumerate(brief["connections"])
        ]
    provenance = {pair: origin(*pair) for pair in stages(brief)}
    source = (
        "ai"
        if all(v in ("ai", "boundary") for v in provenance.values())
        and all(b["origin"] == "ai" for b in beats)
        else "server_fallback"
    )
    return dict(
        section_origins={k: v for (k, i), v in provenance.items() if i is None},
        schema=3,
        schema_version=3,
        ruleset=RULESET,
        source=source,
        mode=brief["mode"],
        silent=brief["silent"],
        cinema=cinema,
        folio=folio,
        sensitive=bool(brief["frame"]["risks"]),
        diagnostics=brief["diagnostics"],
        flip_cues=[c["flip_cue"] for c in cards],
        followups=[],
        clarifier=None,
        suggestions=values["suggestions"],
        clarifier_suggestion=brief["clarifier_suggestion"],
        **cinema,
        verdict=brief["verdict"],
        summary=values.get("overview", values["card_notes"][0]),
        advice=values["closing"],
        tone="conflicted" if brief["verdict"] == "conditional" else "transformative",
        interpretation="\n\n".join(
            [
                *values["beats"],
                *values.get("connections", []),
                *([values["synthesis"]] if "synthesis" in values else []),
            ]
        ),
    )
