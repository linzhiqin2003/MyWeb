import copy
import json
import os
from datetime import date
from pathlib import Path
from unittest.mock import patch

from django.core.management import call_command
from django.db import IntegrityError, transaction
from django.test import SimpleTestCase, TestCase
from rest_framework.test import APIClient

from cards.meanings import CARD_MEANINGS
from cards.models import TarotCard
from readings.management.commands.populate_spreads import SPREADS as DEFINITIONS
from readings.models import Reading

from .engine.catalog import CARDS
from .engine.dignities import dignity
from .engine.question import polarity_verdict, triage
from .engine.spreads import SPREADS
from .engine.synthesis import build_brief, document, fallback
from .engine.validation import clean, validate_document, validated_value
from .narrator import generate, repaired_records
from .services import _card_beat, pick_daily_index, pick_daily_reversed

FRONT = Path(__file__).resolve().parents[2] / "frontend"
DATA = json.loads((FRONT / "src/data/tarotFallback.json").read_text())
NAMES = list(CARDS)


def draw(*indices):
    return [dict(name=NAMES[abs(i)], reversed=i < 0) for i in indices]


class Engine(SimpleTestCase):
    def test_catalog(self):
        self.assertEqual(len(CARDS), 78)
        self.assertEqual(set(CARDS), set(CARD_MEANINGS))
        self.assertEqual(
            {c["img"] for c in CARDS.values()}, {p.name for p in (FRONT / "public/cards").glob("*.jp*g")}
        )
        for c in DATA["cards"]:
            card = CARDS[c["name"]]
            self.assertEqual(card["rank"], c["number"])
            for k in ("name_cn", "arcana", "suit", "img", "yes_no", "element"):
                self.assertEqual(card[k], c[k])
            self.assertEqual(set(card["reversals"]), {"blocked", "release", "internalized", "excess"})
            self.assertEqual(len(set(card["reversals"].values())), 4)
            self.assertGreaterEqual(len(card["visual_anchors"]), 2)
            self.assertTrue(all(a in card["flip_cue"] for a in card["visual_anchors"]))
        self.assertEqual(
            [sum(c["family"] == k for c in CARDS.values()) for k in ["major", "pip", "court"]], [22, 40, 16]
        )

    def test_spreads(self):
        self.assertEqual(len(SPREADS), 12)
        self.assertEqual(sum(len(g["nodes"]) for g in SPREADS.values()), 53)
        for spread in DEFINITIONS:
            key = spread["name"]
            graph = SPREADS[key]
            labels = spread["positions_cn"]
            self.assertEqual(labels, next(x["positions_cn"] for x in DATA["spreads"] if x["name"] == key))
            brief = build_brief("下个月可以做什么？", key, draw(*range(len(labels))))
            d = document(brief, fallback(brief), {})
            self.assertTrue(validate_document(d, brief))
            for i, label in enumerate(labels):
                self.assertEqual(label, graph["nodes"][i]["position_cn"])
                self.assertIn(label, d["beats"][i]["text"])
                self.assertIn(label, _card_beat(brief["cards"][i], i)["text"])
            for a, b, t in graph["edges"]:
                self.assertTrue(0 <= a < len(labels) and 0 <= b < len(labels) and a != b)
                if key == "decision":
                    self.assertNotEqual(t, "sequence")
        self.assertEqual(
            [SPREADS["celtic_cross"]["nodes"][i]["position_cn"] for i in (2, 4)], ["根基", "目标"]
        )

    def test_dignities_echoes(self):
        for a, b, k in [
            ("Fire", "Water", "hostile"),
            ("Air", "Earth", "hostile"),
            ("Water", "Earth", "friendly"),
            ("Fire", "Air", "friendly"),
            ("Air", "Water", "neutral"),
            ("Earth", "Fire", "neutral"),
            ("Earth", "Earth", "same"),
        ]:
            self.assertEqual(dignity(a, b), k)
            self.assertEqual(dignity(b, a), k)
        b = build_brief("选哪一条路？", "decision", draw(51, 73, 27, -41, 11))
        self.assertEqual(b["diagnostics"]["numeric_echoes"][0]["card_indices"], [2, 3])
        self.assertEqual(b["connections"][0]["kind"], "choice_fork")
        self.assertIn("天平", b["connections"][1]["evidence"])
        self.assertEqual(b["diagnostics"]["progression"], [])
        self.assertEqual(
            [e["card_indices"] for e in b["diagnostics"]["dignities"]["edges"]],
            [e[:2] for e in SPREADS["decision"]["edges"]],
        )
        b = build_brief("生活里缺什么？", "elemental", draw(25, 71, 58, 47))
        self.assertEqual(b["diagnostics"]["position_affinity"], ["hostile", "hostile", "same", "same"])
        b = build_brief("工作", "three_card", draw(32, 46, 4))
        self.assertEqual(b["diagnostics"]["courts"], [0, 1])
        self.assertEqual(b["diagnostics"]["numeric_echoes"], [])
        self.assertEqual(b["diagnostics"]["element_voids"], [])
        self.assertIn("court_mirror", [c["kind"] for c in b["connections"]])

    def test_lenses(self):
        single = lambda i: build_brief("我想试试", "single_card", draw(-i))["cards"][0]
        self.assertEqual({single(i)["lens"] for i in range(1, 78)}, set(CARDS["The Sun"]["reversals"]))
        for i, word in [(57, "脱困"), (15, "挣脱执念"), (73, "卸下重担"), (19, "光仍在")]:
            self.assertIn(word, single(i)["meaning"])
        self.assertEqual(
            build_brief("自己太敏感", "shadow", draw(1, -3, 5, 7))["cards"][1]["lens"], "internalized"
        )

    def test_verdict_and_boundaries(self):
        self.assertEqual(
            {polarity_verdict([dict(name=k, reversed=r)]) for k in CARDS for r in (True, False)},
            {"yes", "lean_yes", "conditional", "lean_no", "no"},
        )
        for q in ("要停药吗", "能赢官司吗", "投全部积蓄吗", "他是不是背叛了我", "他会回复吗", "我想自杀"):
            self.assertEqual(polarity_verdict(draw(19), q), "conditional")
            self.assertTrue(triage(q)["guidance"])
        self.assertEqual(triage("")["openness"], "vague")
        self.assertEqual(triage("下个月主动提涨薪")["domain"], "career")
        self.assertEqual(triage("接下来三个月")["horizon"], "三个月")
        self.assertEqual(polarity_verdict(draw(-19), "主动发消息吗"), "lean_yes")
        self.assertEqual(polarity_verdict(draw(19), "先不主动吗"), "no")

    def test_integrity(self):
        b = build_brief("该不该去？", "three_card", draw(51, -73, 27))
        d = document(b, fallback(b), {})
        for fn in [
            lambda x: x.update(source="ai"),
            lambda x: x["beats"][0].update(position_cn="你"),
            lambda x: x["connections"][0].update(card_indices=[0, 9]),
            lambda x: x["folio"]["card_notes"].pop(),
        ]:
            copy_d = copy.deepcopy(d)
            fn(copy_d)
            self.assertFalse(validate_document(copy_d, b))
        for value in [
            "月亮正位的图上有白狗。你现在可以问一问。",
            "蒙眼的人拿着水晶球。你可以等一下再想。",
            "蒙眼的人还在等。宇宙的指引终将到来。",
            "蒙眼的人还在等。你可以考虑一下，但是",
        ]:
            self.assertIsNone(validated_value("beats", 0, value, b))
        self.assertFalse(clean("可以去。" * 18 + "前提是照护得到确认。", 60))
        self.assertEqual(clean("可以去，前提是照护得到确认。", 60), "可以去，前提是照护得到确认。")

    def test_partial_stream_and_disconnect(self):
        b = build_brief("怎么开口", "single_card", draw(19))

        def provider():
            try:
                yield '["opening","你愿意和他聊聊吗？"]'
                raise TimeoutError()
            finally:
                closed.append(1)

        closed = []
        stream = generate(b, source=provider())
        self.assertEqual(next(stream)[0], "diagnostics")
        self.assertEqual(next(stream)[1], "你愿意和他聊聊吗？")
        stream.close()
        self.assertEqual(closed, [1])
        result = dict(generate(b, source=provider()))["done"]
        self.assertEqual(result["source"], "server_fallback")
        self.assertEqual(result["opening"], "你愿意和他聊聊吗？")

    def test_repair_is_scoped_and_passes_through_the_same_validator(self):
        b = build_brief("怎么开口", "single_card", draw(19))
        missing = [("beats", 0), ("suggestions", None)]
        line = "想说的话就像那面红旗，举起来，对面才看得清。"
        repaired = list(
            repaired_records(
                "```json\n"
                + json.dumps(
                    {
                        "p0": line,
                        "p1": ["下周先找谁？", "谈话前准备什么？"],
                        "p2": "假开场。",
                    }
                )
                + "\n```",
                missing,
            )
        )
        events = list(generate(b, source=['["opening","你愿意和他聊聊吗？"]', *repaired]))
        doc = events[-1][1]
        self.assertEqual(doc["beats"][0]["text"], line)
        self.assertEqual(doc["beats"][0]["origin"], "ai")
        self.assertEqual(doc["source"], "server_fallback")
        self.assertEqual(doc["suggestions"][0], "下周先找谁？")
        self.assertEqual(doc["opening"], "你愿意和他聊聊吗？")
        self.assertTrue(validate_document(doc, b))
        bad = repaired_records('{"p0":"天平上放着水晶球。它就在那里。"}', missing)
        self.assertEqual(dict(generate(b, source=bad))["done"]["beats"][0]["origin"], "template")

    def test_physical_details_stay_on_their_original_face(self):
        brief = build_brief("关系怎么相处？", "single_card", draw(40))
        cue = brief["cards"][0]["flip_cue"]
        for line in [
            "两个人走在雪里，身旁有一座小屋。试着问问身边的人。",
            cue + "街灯映着窗子，你可以问问身边的人。",
            cue + "不妨先想想，桌上摊着图纸要交给谁？",
        ]:
            self.assertFalse(validated_value("beats", 0, line, brief))
        self.assertFalse(validated_value("beats",0,cue + "你最想跟谁商量这件事？",brief))
        self.assertTrue(validated_value("beats",0,"雪地里不必一个人走，你最想和谁商量这件事？",brief))

    def test_caregiving_context(self):
        self.assertEqual(triage("他其实在照顾生病的家人，那还要问吗？")["risks"], [])
        self.assertIn("medical", triage("他其实在照顾生病的家人，我自己胸口闷，能停药吗")["risks"])

    def test_daily_parity(self):
        for day, name, rev in [
            ("2026-08-12", "The Devil", False),
            ("2024-02-29", "Four of Wands", True),
            ("2027-01-01", "Six of Swords", False),
        ]:
            dd = date.fromisoformat(day)
            self.assertEqual((NAMES[pick_daily_index(dd, 78)], pick_daily_reversed(dd)), (name, rev))


@patch.dict(os.environ, {"OPENROUTER_API_KEY": "", "DEEPSEEK_API_KEY": ""})
class OracleAPI(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("import_cards")

    def setUp(self):
        self.client = APIClient()
        self.payload = dict(question="工作怎么谈？", spread_type="three_card", cards=draw(51, -73, 27))

    def post(self, route, data):
        return self.client.post("/api/tarot/" + route + "/", data, format="json")

    def test_db_matches_faces(self):
        self.assertEqual(TarotCard.objects.count(), 78)
        self.assertEqual(
            list(
                TarotCard.objects.order_by("arcana", "suit", "number", "id").values_list("name", flat=True)
            ),
            NAMES,
        )
        for c in TarotCard.objects.all():
            self.assertEqual(
                (c.number, c.suit, c.img),
                (CARDS[c.name]["rank"], CARDS[c.name]["suit"], CARDS[c.name]["img"]),
            )
        for key in (None, None, "", "", "abc"):
            Reading.objects.create(session_key=key)
        with self.assertRaises(IntegrityError), transaction.atomic():
            Reading.objects.create(session_key="abc")

    def test_draw(self):
        for invalid in [
            dict(spread_type="???"),
            dict(cards=draw(0, 1)),
            dict(cards=draw(0, 1, 0)),
            dict(cards=[{"name": "unknown"}] * 3),
            dict(allow_reversed=False),
            dict(question="x" * 321),
            dict(question="我不想活了"),
            dict(mode="daily"),
        ]:
            self.assertEqual(self.post("divine", {**self.payload, **invalid}).status_code, 400)
        self.payload["cards"][0].update(position_cn="假", reversed="false", element="fake")
        result = self.post("divine", self.payload).json()
        reading = Reading.objects.get(pk=result["reading_id"])
        first = reading.reading_document["draw"][0]
        self.assertEqual(
            (first["position_cn"], first["reversed"], first["element"]), ("过去", False, "Air")
        )
        self.assertTrue(
            all(b["text"] in reading.ai_interpretation for b in result["beats"] + result["connections"])
        )
        self.assertEqual(result["folio"], reading.reading_document["folio"])
        self.assertEqual(reading.ai_summary, result["folio"]["overview"])

    def test_stream_commit(self):
        res = self.post("divine-stream", {**self.payload, "persist": False})
        items = [json.loads(x) for x in res.streaming_content]
        self.assertEqual([x["seq"] for x in items], list(range(len(items))))
        self.assertEqual(
            [x["event"] for x in items],
            [
                "diagnostics",
                "opening",
                "beats",
                "beats",
                "beats",
                "connections",
                "synthesis",
                "closing",
                "folio",
                "done",
            ],
        )
        self.assertFalse(Reading.objects.exists())
        result = items[-1]["data"]
        self.assertEqual(
            self.post("commit", {**self.payload, "result": {**result, "source": "ai"}}).status_code, 400
        )
        self.assertEqual(self.post("commit", {**self.payload, "result": result}).status_code, 200)
        self.assertEqual(self.post("commit", {**self.payload, "result": result}).status_code, 200)
        self.assertEqual(Reading.objects.count(), 1)

    def test_turns_and_clarifier(self):
        data = self.post(
            "divine", {**self.payload, "cards": draw(51, 73, 27), "allow_reversed": False}
        ).json()
        ref = dict(reading_id=data["reading_id"])
        self.assertEqual(APIClient().post("/api/tarot/clarify/", ref, format="json").status_code, 404)
        for i, q in enumerate(["怎么和老板提？", "一定能谈成吗？", "再算一次，给个准话"], 1):
            body = {**ref, "question": q, "turn_index": i}
            res = self.post("followup", body).json()
            self.assertEqual(res["revision"], i + 1)
            self.assertEqual(len(res["followups"]), i)
            self.assertEqual(self.post("followup", body).json(), res)
        self.assertIn("保证", res["followups"][-1]["text"])
        self.assertEqual(
            self.post("followup", {**ref, "question": "再看看", "turn_index": 4}).status_code, 400
        )
        for invalid in [dict(target_card_index=3), dict(card=draw(51)[0]), dict(card=draw(-19)[0])]:
            self.assertEqual(self.post("clarify", {**ref, **invalid}).status_code, 400)
        first = self.post("clarify", {**ref, "action_id": "first", "target_card_index": 1}).json()
        card = first["clarifier"]["card"]
        self.assertNotIn(card["name"], [x["name"] for x in self.payload["cards"]])
        self.assertFalse(card["reversed"])
        self.assertEqual(first["clarifier"]["card_indices"], [1])
        self.assertEqual(
            self.post("clarify", {**ref, "action_id": "first"}).json()["clarifier"], first["clarifier"]
        )
        self.assertEqual(self.post("clarify", {**ref, "action_id": "new"}).status_code, 400)
        reading = Reading.objects.get()
        self.assertEqual(reading.revision, 5)
        self.assertEqual(reading.reading_document["cinema"], data["cinema"])
        self.assertEqual(reading.cards.count(), 3)
