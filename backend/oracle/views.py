import hashlib
import json
import secrets
from datetime import date

from django.core import signing
from django.db import IntegrityError, transaction
from django.http import StreamingHttpResponse
from django.utils.crypto import salted_hmac
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from cards.meanings import enrich_card, meaning_for
from cards.models import TarotCard
from cards.serializers import TarotCardSerializer
from readings.models import Reading, ReadingCard, Spread

from .engine.catalog import CARDS
from .engine.question import triage
from .engine.spreads import SPREADS
from .engine.synthesis import build_brief
from .engine.validation import validate_document
from .intake import intake
from .narrator import generate
from .services import (
    consult_oracle,
    pick_daily_index,
    pick_daily_reversed,
    polarity_verdict,
    validate_screenplay,
)


def boolean(value):
    if isinstance(value, bool):
        return value
    if isinstance(value, str) and value.lower() in ("true", "false"):
        return value.lower() == "true"
    raise ValidationError("朝向必须为布尔值。")


def text(value, limit=320):
    if not isinstance(value, str) or not value.strip() or len(value.strip()) > limit:
        raise ValidationError("请写下一个简短的问题。")
    return value.strip()


def owner(request):
    # The session cookie stays HttpOnly. No authorization tokens in the journal.
    key = request.session.setdefault("oracle_owner", secrets.token_urlsafe(32))
    return salted_hmac("oracle.owner", key, algorithm="sha256").hexdigest()


def daily(day):
    qs = TarotCard.objects.order_by("arcana", "suit", "number", "id")
    n = qs.count()
    if not n:
        raise ValidationError("牌组尚未就绪。")
    return qs[pick_daily_index(day, n)], pick_daily_reversed(day)


def question_input(data):
    if not isinstance(data, dict):
        raise ValidationError("请核对提问。")
    silent = boolean(data.get("silent", False))
    question = data.get("question", "")
    if not isinstance(question, str) or len(question.strip()) > 320:
        raise ValidationError("问题请控制在三百二十字以内。")
    question = "" if silent else question.strip()
    return question, not question


class IntakeView(APIView):
    def post(self, request):
        return Response(intake(*question_input(request.data)), headers={"Cache-Control": "no-store"})


def _draw(data):
    if not isinstance(data, dict):
        raise ValidationError("请提供牌阵。")
    question, silent = question_input(data)
    raw = data.get("cards")
    if not isinstance(raw, list) or not 1 <= len(raw) <= 10:
        raise ValidationError("请提供抽到的牌。")
    spread_type = text(data.get("spread_type", "single_card" if len(raw) == 1 else "three_card"), 50)
    graph = SPREADS.get(spread_type)
    if not graph or len(raw) != len(graph["nodes"]):
        raise ValidationError("牌阵或张数有误。")
    mode = text(data.get("mode", "ritual"), 20)
    if (
        mode not in ("ritual", "yesno", "daily")
        or mode == "yesno"
        and spread_type != "yes_no"
        or mode == "daily"
        and spread_type != "single_card"
    ):
        raise ValidationError("请核对占卜方式。")
    if spread_type == "yes_no":
        mode = "yesno"
    spread = Spread.objects.filter(name=spread_type).first()
    allow = (
        boolean(data.get("allow_reversed", True))
        and graph["allow_reversed"]
        and (not spread or spread.allow_reversed)
    )
    cards = []
    used = set()
    for item in raw:
        if not isinstance(item, dict):
            raise ValidationError("请核对牌名。")
        name = text(item.get("name"), 100)
        if name not in CARDS or name in used:
            raise ValidationError("牌组中出现了未知或重复的牌。")
        rev = boolean(item.get("reversed", item.get("is_reversed", False)))
        if rev and not allow:
            raise ValidationError("本次没有启用逆位。")
        cards.append(dict(name=name, reversed=rev))
        used.add(name)
    if mode == "daily":
        try:
            day = date.fromisoformat(data.get("date", question[-10:]))
        except (ValueError, TypeError):
            raise ValidationError("请核对日期。")
        card, rev = daily(day)
        if cards[0] != dict(name=card.name, reversed=rev):
            raise ValidationError("请核对今日牌。")
    frame = triage(question, silent)
    if "crisis" in frame["risks"]:
        raise ValidationError({"support": frame["guidance"]})
    brief = build_brief(question, spread_type, cards, mode, silent=silent)
    brief["allow_reversed"] = allow
    return brief, spread


def normalized(obj):
    # JSON.parse/stringify serializes 1.0 as 1.
    if isinstance(obj, dict):
        return {k: normalized(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return list(map(normalized, obj))
    return int(obj) if isinstance(obj, float) and obj.is_integer() else obj


def digest(obj):
    return hashlib.sha256(
        json.dumps(normalized(obj), sort_keys=True, separators=(",", ":"), allow_nan=False).encode()
    ).hexdigest()


def persist(brief, spread, result, user, key):
    cards = brief["cards"]
    catalog = TarotCard.objects.in_bulk([c["name"] for c in cards], field_name="name")
    if len(catalog) != len(cards):
        raise ValidationError("牌组尚未就绪。")
    doc = {
        **result,
        "draw": cards,
        "owner": user,
        "allow_reversed": brief["allow_reversed"],
        "frame": brief["frame"],
        "silent": brief["silent"],
    }
    try:
        with transaction.atomic():
            reading = Reading.objects.create(
                session_key=key,
                question=brief["question"],
                spread=spread,
                spread_type=brief["spread"],
                mode=brief["mode"],
                reading_document=doc,
                ai_summary=result["summary"],
                ai_interpretation=result["interpretation"],
                ai_advice=result["advice"],
                tone=result["tone"],
                verdict=result["verdict"],
            )
            ReadingCard.objects.bulk_create(
                [
                    ReadingCard(
                        reading=reading,
                        card=catalog[c["name"]],
                        position_index=i,
                        position_name=c["position_cn"],
                        is_reversed=c["reversed"],
                    )
                    for i, c in enumerate(cards)
                ]
            )
            return reading
    except IntegrityError:
        if key and (existing := Reading.objects.filter(session_key=key).first()):
            return existing
        raise


def finalize(brief, spread, result, user, save):
    if brief["mode"] == "yesno" and not result.get("verdict"):
        result["verdict"] = polarity_verdict(brief["cards"], brief["question"])
    if save:
        reading = persist(brief, spread, result, user, None)
        return {**result, "reading_id": reading.pk, "revision": reading.revision}
    receipt = signing.TimestampSigner(salt="oracle.v3").sign(digest([user, brief, result]))
    return {**result, "reading_id": None, "receipt": receipt}


class DivinationView(APIView):
    streaming = False

    def post(self, request):
        brief, spread = _draw(request.data)
        save = request.data.get("persist", True)
        if not isinstance(save, bool):
            raise ValidationError("请核对保存选项。")
        user = owner(request)
        if not self.streaming:
            return Response(finalize(brief, spread, consult_oracle(brief), user, save))

        def stream():
            for seq, (event, value) in enumerate(generate(brief)):
                if event == "done":
                    value = finalize(brief, spread, value, user, save)
                yield json.dumps(dict(seq=seq, event=event, data=value), ensure_ascii=False) + "\n"

        return StreamingHttpResponse(
            stream(),
            content_type="application/x-ndjson; charset=utf-8",
            headers={"X-Accel-Buffering": "no", "Cache-Control": "no-store"},
        )


class CommitReadingView(APIView):
    def post(self, request):
        brief, spread = _draw(request.data)
        raw = request.data.get("result")
        user = owner(request)
        if not isinstance(raw, dict):
            raise ValidationError("解读未完成。")
        if raw.get("schema") == 3:
            result = {k: v for k, v in raw.items() if k not in ("receipt", "reading_id", "offline")}
            try:
                signed = signing.TimestampSigner(salt="oracle.v3").unsign(
                    text(raw.get("receipt"), 256), max_age=3600
                )
                if not secrets.compare_digest(signed, digest([user, brief, result])) or not validate_document(
                    result, brief
                ):
                    raise ValidationError("解读与牌面不符。")
            except (signing.BadSignature, ValueError, TypeError):
                raise ValidationError("请重新解读这副牌。")
        elif raw.get("schema") == 2:
            result = validate_screenplay(raw, brief["cards"], brief["mode"], source="offline")
            if not result:
                raise ValidationError("解读未完成。")
        else:
            raise ValidationError("请核对解读格式。")
        nonce = request.data.get("commit_id", "")
        if not isinstance(nonce, str) or len(nonce) > 100:
            raise ValidationError("请核对手记编号。")
        key = "tarot:" + digest([user, nonce, brief, result])
        reading = persist(brief, spread, result, user, key)
        return Response(dict(reading_id=reading.pk, revision=reading.revision))


class DailyOracleView(APIView):
    def get(self, request):
        try:
            day = date.fromisoformat(request.query_params.get("date") or date.today().isoformat())
        except ValueError:
            raise ValidationError("请核对日期。")
        card, rev = daily(day)
        payload = enrich_card(TarotCardSerializer(card).data)
        return Response(
            dict(
                date=day.isoformat(),
                card=payload,
                reversed=rev,
                meaning=meaning_for(card.name, rev),
                keywords=payload.get("keywords") or [],
            )
        )
