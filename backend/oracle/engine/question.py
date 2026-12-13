"""Question intake has no persistence. Explicit silence discards text before any inference."""

import json
import re

from .catalog import CARDS, KNOWLEDGE

INTAKE = json.loads((KNOWLEDGE / "intake_rules.json").read_text("utf-8"))
BOUNDARIES = {k: (re.compile(v, re.IGNORECASE), INTAKE["notes"][k]) for k, v in INTAKE["risks"].items()}
ROUTES = [(key, re.compile(pattern, re.IGNORECASE)) for key, pattern in INTAKE["routes"]]
SILENT_LABEL = INTAKE["silent_label"]
MIND = re.compile(INTAKE["mind"], re.IGNORECASE)
EXTERNAL = re.compile(INTAKE["external"], re.IGNORECASE)
ANXIETY = re.compile(INTAKE["anxiety"])
SPECIFIC = re.compile(INTAKE["specific"], re.IGNORECASE)
ACTIONS = {
    "wait": r"等一等|等待|先等|再等等|暂缓|观望|先不|别主动|不主动|不去|不提|不联系",
    "withdraw": r"退出|放弃|离开|分手|辞职|结束|拒绝|离职|止损",
    "communicate": r"问|谈|提涨薪|沟通|消息|联系|开口|表白|告诉",
    "reflect": r"敏感|害怕|逃跑|内耗|焦虑|自我|太作",
    "decision": r"二选一|选哪|取舍|还是(?!没|不)|vs|A.+B",
}
DOMAINS = {
    "career": r"工作|团队|上班|公司|入职|产品|合伙|薪|副业|合作方|创业|老板|offer",
    "relationship": r"他|她|复合|关系|恋爱|感情|伴侣|婚|回我|对象",
    "family": r"家人|爸|妈|孩子|女儿|父母",
    "study": r"学校|考试|考研|读博|学业",
}


def first_match(table, text, default):
    return next((k for k, v in table.items() if re.search(v, text, re.IGNORECASE)), default)


def recommend_spread(question):
    text = re.sub(r"\s+", "", question)
    return next((key for key, pattern in ROUTES if pattern.search(text)), "three_card")


def triage(question, silent=False):
    text = "" if silent else re.sub(r"\s+", "", question)
    silent = not text
    # Caregiving is context. A separate symptom or medical decision still matters.
    screening = re.sub(r"(?:照顾|陪伴|照料|看望|陪护)(?:着|了)?生病的", "", text)
    risks = [k for k, (pattern, _) in BOUNDARIES.items() if pattern.search(screening)]
    mind = bool(MIND.search(text))
    external = mind or bool(EXTERNAL.search(text))
    horizon = re.search(
        r"今天|明天|下周|下个月|今年|明年|半年|[一二两三四五六七八九十\d]+个?[天周月年]", text
    )
    words = re.sub(r"[^a-zA-Z0-9\u3400-\u9fff]", "", text)
    vague = not words or ANXIETY.fullmatch(words) or (len(words) < 8 and not SPECIFIC.search(words))
    reason = ""
    if not silent:
        if risks:
            reason = risks[0]
        elif mind:
            reason = "betrayal" if re.search(r"背叛|出轨|劈腿|骗我|隐瞒", text) else "mind"
        elif external:
            reason = "external"
        elif vague:
            reason = "vague"
    chest = reason == "medical" and "胸" in text
    note = INTAKE["notes"].get("chest" if chest else reason, "")
    return dict(
        silent=silent,
        domain=first_match(DOMAINS, text, "personal"),
        intent=first_match(ACTIONS, text, "initiate"),
        horizon=horizon.group() if horizon else "",
        openness="vague"
        if vague
        else "binary"
        if re.search("吗|是否|要不要|该不该|适不适合", text)
        else "open",
        third_party=mind,
        external=external,
        risks=risks,
        guidance=note,
        reason=reason,
    )


def intake_plan(question, frame):
    """Authoritative control flow and a complete offline answer for any provider failure."""
    reason = frame["reason"]
    if frame["silent"]:
        return dict(
            mode="silent",
            needs_clarification=False,
            lzq_note=INTAKE["silent_note"],
            recommended_spread="three_card",
            reframes=[],
        )
    if not reason:
        return dict(
            mode="direct",
            needs_clarification=False,
            lzq_note="",
            recommended_spread=recommend_spread(question),
            reframes=[],
        )
    return dict(
        mode="boundary" if reason in ("crisis", "medical") else "frame",
        needs_clarification=True,
        lzq_note=frame["guidance"],
        recommended_spread=INTAKE["spreads"][reason],
        reframes=list(INTAKE["questions"][reason]),
    )


def polarity_verdict(cards, question=""):
    frame = triage(question)
    if frame["risks"] or frame["external"] or not cards:
        return "conditional"

    def score(c):
        card = CARDS.get(c.get("name"), c)
        value = {"yes": 2, "no": -2}.get(card.get("yes_no"), 0)
        if c.get("reversed", c.get("is_reversed")) in (True, "true"):
            value = 1 if c.get("lens", card.get("preferred_lens")) == "release" else value / 2
        if frame["intent"] in ("wait", "withdraw"):
            if card.get("name_cn") in ("隐者", "宝剑四", "倒吊人", "星币七") and frame["intent"] == "wait":
                return 2
            if (
                card.get("name_cn") in ("圣杯八", "死神", "宝剑六", "恶魔", "权杖十")
                and frame["intent"] == "withdraw"
            ):
                return 1
            return -value
        if frame["intent"] == "communicate" and card.get("name_cn") in ("宝剑王后", "宝剑国王", "正义"):
            return 1
        return value

    value = sum(map(score, cards)) / len(cards)
    return (
        "yes"
        if value >= 1.5
        else "lean_yes"
        if value >= 0.5
        else "no"
        if value <= -1.5
        else "lean_no"
        if value <= -0.5
        else "conditional"
    )
