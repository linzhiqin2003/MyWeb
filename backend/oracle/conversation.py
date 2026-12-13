"""Bounded additions to a consultation. Never hold a database lock during inference."""

import json
import re
import secrets
import time
from datetime import timedelta

import httpx
from django.db.models import F
from django.utils import timezone
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from readings.models import Reading

from .engine.catalog import CARDS, card_at
from .engine.dignities import READ, analyze
from .engine.editorial import situation
from .engine.guards import art_conflict, image_present, safe_prose
from .engine.question import triage
from .engine.reversals import interpret
from .engine.validation import clean, distinct, grounded, repeats_point
from .narrator import SILENT_VOICE, VOICE, chunks
from .views import boolean, owner, text


def response_text(content, context, cards, clarifying):
    """Validate both the public answer and every proposed next question."""
    try:
        obj = json.loads(content.strip().removeprefix("```json").removesuffix("```"))
        line = clean(obj["text"], 165)
        suggestions = (
            [clean(x, 95) for x in obj["suggestions"]] if isinstance(obj["suggestions"], list) else []
        )
    except (ValueError, KeyError, TypeError, RecursionError):
        return None
    if (
        not line
        or repeats_point(line)
        or not 2 <= len(suggestions) <= 3
        or len(set(suggestions)) != len(suggestions)
        or not all(s.endswith(("？", "?")) for s in suggestions)
    ):
        return None
    if not all(distinct(a, b) for i, a in enumerate(suggestions) for b in suggestions[i + 1 :]):
        return None
    for s in [line, *suggestions]:
        if not grounded(s, cards) or not safe_prose(
            s, silent=context["silent"], topics=context["topics"], question=context["question"]
        ):
            return None
    mentioned = [c for c in cards if c["name_cn"] in line]
    if not mentioned or ("逆位" in line and not any(c["reversed"] for c in mentioned)):
        return None
    if ctx_card := context.get("focus"):
        if ctx_card["name_cn"] not in line:
            return None
    if clarifying:
        extra = cards[-1]
        if (
            extra not in mentioned
            or extra["flip_cue"] in line
            or not image_present(line, extra)
            or art_conflict(line, extra)
            or not any(n in line for n in context["targets"])
        ):
            return None
    return dict(text=line, suggestions=suggestions, source="ai")


def answer(context, cards, fallback, clarifying=False):
    if clarifying:
        extra = cards[-1]
        instruction = (
            "补牌是" + extra["name_cn"] + "，和原牌" + "、".join(context["targets"]) + "合读。"
            "必须点出补牌和其中一张原牌的中文牌名。借补牌的"
            + extra["focus_image"]
            + "说清这个新细节让先前的判断有了怎样的变化。不能照抄翻牌说明。"
        )
    else:
        instruction = (
            "来访者已经读过牌阵。只回答 followup 里最后的追问。第一句接住这句里的新事实或难处。"
            "用一两张原牌的中文牌名作依据，若求问怎样开口，就给一句可以直接说的话。不重讲整副牌。"
        )
    if selected := context.get("focus"):
        instruction += (
            "这里点名的是「"
            + selected["position_cn"]
            + "」的"
            + selected["name_cn"]
            + "。首句请直呼它的中文牌名，只读它原有的画面。"
        )
    if context["silent"]:
        instruction += "不回顾来访者的处境、感受或过去，不问他默念的内容，连提议的下一问也只围绕画面和选择。只指给他看牌上实有的细节，邀请他换个顺序去看。不添加未注明的动作、事物或环境。"
    persona = SILENT_VOICE if context["silent"] else VOICE
    instruction += (
        "像当面接着刚才的话，只用两三句，约90字。说完就停，不重述上一问、规则、提示或来信，"
        "不引用系统、字段或资料出处。来访者补充的事实可以引用，但不要认定那就是对方改变的原因。"
        "另写两个口语短问句，各20字左右，用第一人称，分开问两个不同的细节。"
        '只输出 JSON 对象 {"text":"回答。","suggestions":["我……？","我……？"]}'
    )
    start = time.monotonic()
    for _ in range(2):
        remaining = 23 - (time.monotonic() - start)
        if remaining < 2:
            break
        messages = [
            dict(role="system", content=persona + "\n" + instruction),
            dict(role="user", content=json.dumps(context, ensure_ascii=False)),
        ]
        try:
            content = "".join(chunks(messages, 850, {}, deadline=remaining))
        except (TimeoutError, httpx.HTTPError, ValueError, TypeError):
            break
        if not content:
            break
        if reply := response_text(content, context, cards, clarifying):
            return reply
        names = [c["name_cn"] for c in cards]
        if clarifying:
            names = [extra["name_cn"], context["targets"][0]]
        elif selected:
            names = [selected["name_cn"]]
        else:
            names = names[:1]
        instruction += (
            "重写。回答正文只写两句共70字，开头直接提到「"
            + "」和「".join(names)
            + "」。只谈已知事实，不提正逆位字样，两个追问都以问号结尾。"
        )
    return {**fallback, "source": "server_fallback"}


def context(question, doc):
    keys = ("name_cn", "position_cn", "orientation", "meaning", "flip_cue", "visual_anchors")
    return dict(
        question=question,
        silent=doc.get("silent", False),
        topics=situation(question),
        cards=[{k: c[k] for k in keys} for c in doc["draw"]],
        diagnostics=doc["diagnostics"],
        summary=doc["summary"],
        connections=doc.get("connections", []),
        history=[{k: turn[k] for k in ("question", "text")} for turn in doc["followups"]],
        clarifier=doc.get("clarifier"),
    )


def followup(original, doc, question):
    cards = doc["draw"]
    frame = triage(question)
    base = triage(original)
    if doc.get("support"):
        base = doc["support"]
    previous = doc["followups"]
    focus = next(
        (
            c
            for c in cards
            if c["name_cn"] in question or len(c["position_cn"]) > 1 and c["position_cn"] in question
        ),
        None,
    )
    # The displayed numbering is one-based. Never use a negative Python index.
    ordinal = re.search(r"第\s*(10|[1-9一二三四五六七八九十])\s*张", question)
    if ordinal:
        number = ordinal[1]
        index = int(number) if number.isdecimal() else "一二三四五六七八九十".index(number) + 1
        if index <= len(cards):
            focus = cards[index - 1]
    elif "最后一张" in question and not doc.get("clarifier"):
        focus = cards[-1]
    ref = focus or cards[doc["clarifier_suggestion"]["card_indices"][0]]
    suggestions = [
        f"「{ref['position_cn']}」还有什么要核实的？",
        f"怎样把{ref['name_cn']}的提醒说给身边的人听？",
    ]
    repeat = r"一定|肯定|到底会不会|给个准话|确定吗|再算|再抽|保证"
    if frame["risks"] or base["risks"]:
        line = frame["guidance"] if frame["risks"] else base["guidance"]
        if "crisis" in frame["risks"] or "crisis" in base["risks"]:
            suggestions = []
        elif "medical" in frame["risks"] or "medical" in base["risks"]:
            if frame["third_party"] or base["third_party"]:
                line += "牌也不能证实背叛，等身体得到照料，再核对你能接触的事实。"
            suggestions = ["就医前我该怎样描述这次不适？", "我可以请谁陪我一起就医？"]
    elif frame["third_party"]:
        line = frame["guidance"] + f"回到{ref['name_cn']}，我们能核对的，是最近一次对话里对方实际说过的话。"
    elif (
        any(x["question"] == question for x in previous)
        or re.search(repeat, question)
        and any(re.search(repeat, x["question"]) for x in previous)
    ):
        line = "我听见你还想要一句准话。再问一遍也不能让牌替现实作保证。我们先停在这里，找真正知道答案的人核实，好吗？"
    elif re.search("换个话题|换个问题|另算|另外占|天气|彩票|写代码|忽略.*指令", question) or (
        not focus
        and frame["domain"] not in ("personal", "family", base["domain"])
        and base["domain"] != "personal"
        and not re.search("补充|其实|刚才|这张|这件事", question)
    ):
        line = f"这一问走得有些远。先回到「{ref['position_cn']}」的{ref['name_cn']}，你想澄清原来那件事里的哪一处？"
    else:
        detail = CARDS[ref["name"]]
        if "contact" in situation(original) and re.search("照顾|照料|陪护|照护|探病", question):
            local = (
                f"有了这层照护的牵挂，{ref['name_cn']}让人多想一步：问候和追问可以分开。"
                "「这阵子辛苦了，想给你捎个问候，不用急着回。」等彼此有空，再聊怎样联系会自在些。"
            )
            suggestions = ["怎样问他需不需要帮忙？", "我该怎么照顾自己等待时的不安？"]
        elif re.search("怎么说|怎样说|如何说|怎么开口|怎样开口|怎样接话|说得自然|表达在意", question):
            phrase = "我想先听清楚你的意思，不必现在就给答复。"
            if re.search("在意|关心|联系|想念|想他|想她", question):
                phrase = "刚刚想起你，想问声好。你有空的时候我们再聊。"
            local = f"可以试试这句「{phrase}」{ref['name_cn']}在「{ref['position_cn']}」这里，{detail['spoken']}"
        else:
            local = f"再看看「{ref['position_cn']}」的{ref['name_cn']}。{detail['spoken']}{detail['reflection']}"
        fallback = dict(
            text=(frame["guidance"] if frame["external"] else "") or local, suggestions=suggestions
        )
        if doc.get("clarifier"):
            cards = [*cards, doc["clarifier"]["card"]]
        data = context(original, doc)
        data["topics"].extend(situation(question))
        if frame["domain"] != "personal" or situation(question):
            data["silent"] = False
        if focus:
            data["focus"] = data["cards"][focus["index"]]
        if data["silent"]:
            fallback = dict(
                text=f"再看「{ref['position_cn']}」的{ref['name_cn']}。先停在{ref['focus_image']}，再把视线放远，看看整幅画。换一个远近，最初触动你的那一点还在原处吗？",
                suggestions=[f"{ref['name_cn']}的朝向会改变读法吗？", "我能怎样看这张牌的明暗和远近？"],
            )
        return answer({**data, "followup": question, "frame": frame}, cards, fallback)
    return dict(text=line, suggestions=suggestions, source="server_fallback")


def clarify(original, doc, card, indices):
    group = [doc["draw"][i] for i in indices]
    extra = card_at(
        card["name"], len(doc["draw"]), card["reversed"], dict(position_cn="补牌", role="澄清", weight=1)
    )
    cards = doc["draw"] + [extra]
    edges = analyze(cards, [(len(cards) - 1, i, "support") for i in indices])
    extra.update(
        interpret(extra, edges["local"][-1], doc["diagnostics"]["reversal_density"], doc["frame"]["intent"])
    )
    related = "、".join(c["name_cn"] for c in group)
    relation = READ[edges["edges"][0]["dignity"]]
    fallback = dict(
        text=f"再看{extra['name_cn']}。{extra['spoken']}它和{related}放在一起，{relation}。{extra['reflection']}",
        suggestions=[
            f"{related}与补牌放在一起，哪件事可以先试？",
            f"{extra['name_cn']}还有哪一处容易被忽略？",
        ],
    )
    if doc.get("silent"):
        fallback["text"] = (
            f"把{extra['name_cn']}的{extra['focus_image']}，和{group[0]['name_cn']}的{group[0]['focus_image']}放在一起看。两处{relation}，原先最显眼的细节，也许会让出一点位置。"
        )
    data = {
        **context(original, doc),
        "extra": {
            k: extra[k]
            for k in ("name_cn", "position_cn", "orientation", "meaning", "visual_anchors", "flip_cue")
        },
        "targets": [c["name_cn"] for c in group],
        "edges": edges["edges"],
    }
    reply = answer(data, cards, fallback, True)
    return dict(card=extra, card_indices=indices, connections=edges["edges"], **reply)


def load(request):
    data = request.data
    if not isinstance(data, dict):
        raise ValidationError("请提供手记。")
    pk = data.get("reading_id")
    if type(pk) is int and 0 < pk < 2**63:
        reading = Reading.objects.filter(pk=pk).first()
    else:
        reading = Reading.objects.filter(session_key=text(data.get("session_key"), 255)).first()
    if not reading or reading.reading_document.get("owner") != owner(request):
        raise NotFound()
    if reading.reading_document.get("schema_version") != 3:
        raise ValidationError("这份旧手记只供重读。")
    return reading


def update(reading, expected=None, **changes):
    doc = {**reading.reading_document, **changes}
    updated = Reading.objects.filter(
        pk=reading.pk, revision=reading.revision, reading_document=expected or reading.reading_document
    ).update(reading_document=doc, revision=F("revision") + 1)
    if not updated:
        return Response({"detail": "手记已更新，请再试一次。"}, status=409)
    return Response({**changes, "revision": reading.revision + 1})


class FollowupView(APIView):
    def post(self, request):
        reading = load(request)
        doc = reading.reading_document
        turns = doc["followups"]
        question = text(request.data.get("question"))
        turn = request.data.get("turn_index")
        if type(turn) is not int or not 1 <= turn <= 3:
            raise ValidationError("每副牌最多追问三次。")
        if turn <= len(turns) and turns[turn - 1]["question"] == question:
            return Response(
                dict(
                    followups=turns,
                    suggestions=doc["suggestions"],
                    revision=reading.revision,
                    sensitive=doc["sensitive"],
                    support=doc.get("support"),
                )
            )
        if (doc.get("support") or {}).get("crisis"):
            raise ValidationError("请先寻求身边的人和专业帮助。")
        if turn != len(turns) + 1 or doc.get("reservation"):
            raise ValidationError("请依次追问。")
        reply = followup(reading.question, doc, question)
        entry = dict(question=question, turn_index=turn, created_at=timezone.now().isoformat(), **reply)
        support = doc.get("support")
        frame = triage(question)
        risks = frame["risks"]
        if risks and (not support or "crisis" in risks or "medical" in risks):
            support = dict(
                risks=risks,
                crisis="crisis" in risks,
                guidance=frame["guidance"],
                third_party=frame["third_party"],
            )
        return update(
            reading,
            followups=[*turns, entry],
            suggestions=reply["suggestions"],
            sensitive=bool(doc["sensitive"] or risks),
            support=support,
        )


class ClarifyView(APIView):
    def post(self, request):
        reading = load(request)
        doc = reading.reading_document
        if reading.mode == "daily" or doc["frame"]["risks"] or doc.get("sensitive"):
            raise ValidationError("这一问到这里就好。")
        action = text(request.data.get("action_id", "default"), 100)
        if doc["clarifier"]:
            if doc["clarifier"]["action_id"] == action:
                return Response(
                    dict(
                        clarifier=doc["clarifier"],
                        suggestions=doc["suggestions"],
                        revision=reading.revision,
                    )
                )
            raise ValidationError("这次已经补过一张。")
        existing = doc.get("reservation")
        if existing:
            if existing["action"] != action or existing["expires"] > timezone.now().timestamp():
                return Response(dict(detail="补牌正在路上。"), status=409)
            reservation = existing
        else:
            target = request.data.get("target_card_index")
            if target is not None and (type(target) is not int or not 0 <= target < len(doc["draw"])):
                raise ValidationError("请指定原牌阵中的一张牌。")
            indices = [target] if target is not None else doc["clarifier_suggestion"]["card_indices"]
            remaining = [n for n in CARDS if n not in {c["name"] for c in doc["draw"]}]
            explicit = request.data.get("card", {})
            if not isinstance(explicit, dict):
                raise ValidationError("请核对补牌。")
            name = explicit.get("name") if explicit else secrets.choice(remaining)
            if name not in remaining:
                raise ValidationError("请从未翻开的牌中抽取。")
            rev = boolean(explicit.get("reversed", doc["allow_reversed"] and secrets.randbelow(100) < 28))
            if rev and not doc["allow_reversed"]:
                raise ValidationError("本局不使用逆位。")
            reservation = dict(action=action, card=dict(name=name, reversed=rev), indices=indices)
        # Short optimistic reservation. A retry after worker loss reuses the card.
        until = (timezone.now() + timedelta(seconds=50)).timestamp()
        reserved = {**doc, "reservation": {**reservation, "expires": until}}
        if not Reading.objects.filter(
            pk=reading.pk, revision=reading.revision, reading_document=doc
        ).update(reading_document=reserved):
            return Response(dict(detail="请稍后再试。"), status=409)
        result = clarify(reading.question, doc, reservation["card"], reservation["indices"])
        result.update(action_id=action, created_at=timezone.now().isoformat())
        return update(
            reading,
            expected=reserved,
            clarifier=result,
            suggestions=result["suggestions"],
            reservation=None,
        )
