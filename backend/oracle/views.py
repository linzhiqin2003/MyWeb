import hashlib
import json
from datetime import date, datetime

from django.db import transaction
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from cards.meanings import enrich_card, meaning_for
from cards.models import TarotCard
from cards.serializers import TarotCardSerializer
from readings.models import Reading, ReadingCard, Spread

from .services import (
    build_prompt,
    consult_oracle,
    pick_daily_index,
    pick_daily_reversed,
    polarity_verdict,
    validate_screenplay,
)


def _text(value, length):
    return value.strip()[:length] if isinstance(value, str) else ""


def _draw(data):
    if not isinstance(data, dict):
        raise ValidationError("Expected a draw")
    question = _text(data.get("question"), 2000)
    raw = data.get("cards")
    if not question or not isinstance(raw, list) or not 1 <= len(raw) <= 10:
        raise ValidationError("Supply a question and one to ten cards")
    spread_type = _text(data.get("spread_type"), 50) or "reading"
    mode = _text(data.get("mode"), 20).lower()
    if mode not in {"ritual", "daily", "yesno"}:
        mode = "ritual"
    spread = Spread.objects.filter(name=spread_type).first()
    cards = []
    for i, item in enumerate(raw):
        if not isinstance(item, dict) or not _text(item.get("name"), 100):
            raise ValidationError("Invalid card")
        card = {
            "name": _text(item["name"], 100),
            "name_cn": _text(item.get("name_cn"), 100),
            "reversed": bool(item.get("reversed") or item.get("is_reversed")),
            "meaning": _text(item.get("meaning"), 250),
        }
        for key, field in (("position", "positions"), ("position_cn", "positions_cn")):
            labels = getattr(spread, field, []) or []
            card[key] = _text(item.get(key), 100) or (labels[i] if i < len(labels) else "")
        cards.append(card)
    return question, spread, spread_type, mode, cards


@transaction.atomic
def _persist_reading(question, spread, spread_type, mode, cards, result, commit_key=None):
    names = [item["name"] for item in cards]
    queryset = TarotCard.objects.filter(name__in=names).order_by("pk")
    if commit_key:
        # Serialize retries on the same draw without holding a lock during generation.
        queryset = queryset.select_for_update()
    catalog = {card.name: card for card in queryset}
    if commit_key:
        if len(catalog) != len(set(names)):
            raise ValidationError("Unknown card in finalized draw")
        existing = Reading.objects.filter(session_key=commit_key).first()
        if existing:
            return existing
    reading = Reading.objects.create(
        session_key=commit_key, question=question, spread=spread,
        spread_type=spread_type, mode=mode,
        ai_interpretation=result.get("interpretation") or "",
        ai_summary=result.get("summary") or "",
        ai_advice=result.get("advice") or "",
        tone=result.get("tone") or "",
        verdict=result.get("verdict") or "",
    )
    ReadingCard.objects.bulk_create([
        ReadingCard(
            reading=reading, card=catalog[item["name"]], position_index=i,
            position_name=item["position_cn"] or item["position"] or f"Position {i + 1}",
            is_reversed=item["reversed"],
        )
        for i, item in enumerate(cards) if item["name"] in catalog
    ])
    return reading


class DivinationView(APIView):
    def post(self, request):
        draw = _draw(request.data)
        question, spread, spread_type, mode, cards = draw
        persist = request.data.get("persist", True)
        if not isinstance(persist, bool):
            raise ValidationError("persist must be a boolean")
        prompt = build_prompt(question, cards, spread_type, spread.name_cn if spread else "", mode)
        result = consult_oracle(prompt, mode=mode, cards=cards)
        if mode == "yesno" and not result.get("verdict"):
            result["verdict"] = polarity_verdict(cards)
        reading = _persist_reading(*draw, result) if persist else None
        return Response({**result, "reading_id": reading.pk if reading else None})


class CommitReadingView(APIView):
    def post(self, request):
        draw = _draw(request.data)
        question, _, spread_type, mode, cards = draw
        raw = request.data.get("result")
        if not isinstance(raw, dict) or raw.get("schema") != 2:
            raise ValidationError("Expected a finalized screenplay")
        # Rebuild legacy columns from the validated lines, never trust posted aliases.
        source = raw.get("source")
        if source not in ("ai", "server_fallback", "offline"):
            raise ValidationError("Invalid screenplay source")
        result = validate_screenplay(raw, cards, mode, source=source)
        if not result:
            raise ValidationError("Invalid screenplay")
        # A client nonce distinguishes separate performances of identical words.
        nonce = _text(request.data.get("commit_id"), 100)
        payload = json.dumps([nonce, question, spread_type, mode, cards, result], sort_keys=True)
        key = "tarot:" + hashlib.sha256(payload.encode()).hexdigest()
        reading = _persist_reading(*draw, result, commit_key=key)
        return Response({"reading_id": reading.pk})


class DailyOracleView(APIView):
    def get(self, request):
        raw_date = (request.query_params.get("date") or "").strip()
        if raw_date:
            try:
                day = datetime.strptime(raw_date, "%Y-%m-%d").date()
            except ValueError:
                return Response(
                    {"error": "Invalid date, expected YYYY-MM-DD"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        else:
            day = date.today()

        qs = TarotCard.objects.all().order_by("arcana", "suit", "number", "id")
        n = qs.count()
        if n == 0:
            return Response(
                {"error": "No cards in the deck"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        index = pick_daily_index(day, n)
        card = qs[index]
        reversed_ = pick_daily_reversed(day)
        payload = enrich_card(TarotCardSerializer(card).data)
        meaning = meaning_for(card.name, reversed_)

        return Response(
            {
                "date": day.isoformat(),
                "card": payload,
                "reversed": reversed_,
                "meaning": meaning,
                "keywords": payload.get("keywords") or [],
            }
        )
