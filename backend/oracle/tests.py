import json
import os
from datetime import date
from unittest.mock import MagicMock, patch

from django.test import TestCase
from rest_framework.test import APIClient

from cards.meanings import CARD_MEANINGS, enrich_card, meaning_for
from cards.models import Arcana, Suit, TarotCard
from oracle.services import (
    build_prompt,
    consult_oracle,
    parse_screenplay_json,
    parse_oracle_text,
    pick_daily_index,
    pick_daily_reversed,
    polarity_verdict,
)
from readings.models import Reading, Spread


class MeaningsTests(TestCase):
    def test_all_seventy_eight_cards_are_catalogued(self):
        self.assertEqual(len(CARD_MEANINGS), 78)

    def test_enrich_overrides_crypto_copy(self):
        payload = enrich_card(
            {
                "name": "The Fool",
                "keywords": [],
                "meanings_light": ["buy more coins"],
                "meanings_shadow": [],
            }
        )
        self.assertEqual(payload["name_cn"], "愚者")
        self.assertIn("开始", payload["keywords"])
        self.assertNotIn("buy more coins", payload["meanings_light"])

    def test_reversed_sun_preserves_light(self):
        light = meaning_for("The Sun", reversed=False)
        shadow = meaning_for("The Sun", reversed=True)
        self.assertNotEqual(light, shadow)
        self.assertIn("光仍在", shadow)


class OracleServiceTests(TestCase):
    def test_parse_sectioned_response(self):
        text = """
---INTERPRETATION---
A path opens in the dark.
---SUMMARY---
先看清，再行动。
---ADVICE---
今晚只做一件事。
---TONE---
hopeful extra junk
---VERDICT---
lean_yes
"""
        parsed = parse_oracle_text(text, mode="yesno")
        self.assertEqual(parsed["interpretation"], "A path opens in the dark.")
        self.assertEqual(parsed["summary"], "先看清，再行动。")
        self.assertEqual(parsed["advice"], "今晚只做一件事。")
        self.assertEqual(parsed["tone"], "hopeful")
        self.assertEqual(parsed["verdict"], "lean_yes")

    def test_parse_rejects_unknown_tone_and_verdict(self):
        parsed = parse_oracle_text(
            "---INTERPRETATION---\nhi\n---TONE---\nchaotic\n---VERDICT---\nmaybe\n",
            mode="yesno",
        )
        self.assertEqual(parsed["tone"], "")
        self.assertEqual(parsed["verdict"], "unclear")

    def test_prompt_includes_reversal_and_spread(self):
        prompt = build_prompt(
            "我该离开吗",
            [
                {
                    "name": "The Tower",
                    "position": "Present",
                    "position_cn": "此刻",
                    "reversed": True,
                }
            ],
            spread_type="cross",
            spread_name_cn="十字牌阵",
            mode="ritual",
        )
        self.assertIn("逆位", prompt)
        self.assertIn("十字牌阵", prompt)
        self.assertIn("我该离开吗", prompt)

    def test_daily_index_is_deterministic(self):
        day = date(2026, 8, 12)
        self.assertEqual(pick_daily_index(day, 78), pick_daily_index(day, 78))
        self.assertNotEqual(pick_daily_index(day, 78), pick_daily_index(date(2026, 8, 13), 78))

    def test_polarity_verdict_respects_reversal(self):
        upright_sun = polarity_verdict([{"name": "The Sun", "reversed": False}])
        reversed_sun = polarity_verdict([{"name": "The Sun", "reversed": True}])
        self.assertEqual(upright_sun, "yes")
        self.assertEqual(reversed_sun, "lean_yes")


class TarotAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.fool = TarotCard.objects.create(
            name="The Fool",
            number=0,
            arcana=Arcana.MAJOR,
            suit=Suit.NONE,
            img="thefool.jpeg",
        )
        self.tower = TarotCard.objects.create(
            name="The Tower",
            number=16,
            arcana=Arcana.MAJOR,
            suit=Suit.NONE,
            img="thetower.jpeg",
        )
        self.sun = TarotCard.objects.create(name="The Sun", number=19, arcana=Arcana.MAJOR, suit=Suit.NONE, img="thesun.jpeg")
        self.spread, _ = Spread.objects.get_or_create(
            name="three_card",
            defaults={
                "name_cn": "三牌阵",
                "description": "past present future",
                "description_cn": "过去现在未来",
                "card_count": 3,
                "positions": ["The Past", "The Present", "The Future"],
                "positions_cn": ["过去", "现在", "未来"],
                "layout": [{"x": 22, "y": 50}, {"x": 50, "y": 50}, {"x": 78, "y": 50}],
                "category": "classic",
                "difficulty": "beginner",
            },
        )

    def invocation_stream(self):
        payload = {
            "question": "下一步该怎么走？", "spread_type": "three_card", "persist": False,
            "cards": [{"name": c.name} for c in (self.fool, self.tower, self.sun)],
        }
        with patch("oracle.narrator.records", return_value=iter(())):
            response = self.client.post("/api/tarot/divine-stream/", payload, format="json")
            events = [json.loads(line) for line in response.streaming_content]
        return payload, events

    def test_invocation_links_only_in_initial_diagnostics(self):
        _, events = self.invocation_stream()
        self.assertEqual(events[0]["event"], "diagnostics")
        links = [{"kind": e["data"]["kind"], "card_indices": e["data"]["card_indices"]}
                 for e in events if e["event"] == "connections"]
        self.assertTrue(links)
        self.assertEqual(events[0]["data"]["invocation"], {"links": links})
        self.assertNotIn('"invocation"', json.dumps(events[1:]))

    def test_invocation_does_not_change_receipt_or_saved_document(self):
        payload, events = self.invocation_stream()
        result = events[-1]["data"]
        stats = events[0]["data"]
        self.assertEqual(result["diagnostics"], {k: v for k, v in stats.items() if k != "invocation"})
        self.assertTrue(result["receipt"])
        commit = "/api/tarot/commit/"
        tampered = {**result, "diagnostics": stats}
        self.assertEqual(self.client.post(commit, {**payload, "result": tampered}, format="json").status_code, 400)
        response = self.client.post(commit, {**payload, "result": result}, format="json")
        self.assertEqual(response.status_code, 200)
        saved = Reading.objects.get(pk=response.json()["reading_id"]).reading_document
        self.assertNotIn('"invocation"', json.dumps(saved))
        for key, value in result.items():
            if key not in ("receipt", "reading_id"):
                self.assertEqual(saved[key], value)

    def test_cards_endpoint_returns_chinese_name(self):
        res = self.client.get("/api/tarot/cards/")
        self.assertEqual(res.status_code, 200)
        names = {row["name"]: row for row in res.json()}
        self.assertEqual(names["The Fool"]["name_cn"], "愚者")
        self.assertEqual(names["The Fool"]["element"], "Air")

    def test_spreads_endpoint_exposes_new_fields(self):
        res = self.client.get("/api/tarot/spreads/")
        self.assertEqual(res.status_code, 200)
        row = next(item for item in res.json() if item["name"] == "three_card")
        self.assertIn("三牌阵", row["name_cn"])
        self.assertEqual(row["positions_cn"][0], "过去")
        self.assertEqual(row["category"], "classic")

    def test_divine_requires_question_and_cards(self):
        res = self.client.post("/api/tarot/divine/", {"question": "hi"}, format="json")
        self.assertEqual(res.status_code, 400)

    @patch("oracle.views.consult_oracle")
    def test_divine_returns_structured_reading_and_persists(self, mock_consult):
        mock_consult.return_value = {
            "interpretation": "A tower falls so a road can appear.",
            "summary": "旧结构在塌，让路给真实。",
            "advice": "今晚只保留一件真正重要的事。",
            "tone": "transformative",
            "verdict": "",
        }
        res = self.client.post(
            "/api/tarot/divine/",
            {
                "question": "我该如何走下一步",
                "spread_type": "three_card",
                "mode": "ritual",
                "cards": [
                    {"name": "The Fool", "position": "The Past", "reversed": False},
                    {"name": "The Tower", "position": "The Present", "reversed": True},
                    {"name": "The Sun"},
                ],
            },
            format="json",
        )
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertIn("interpretation", body)
        self.assertEqual(body["summary"], "旧结构在塌，让路给真实。")
        self.assertEqual(body["advice"], "今晚只保留一件真正重要的事。")
        self.assertEqual(body["tone"], "transformative")
        self.assertTrue(body["reading_id"])
        reading = Reading.objects.get(id=body["reading_id"])
        self.assertEqual(reading.mode, "ritual")
        self.assertEqual(reading.cards.count(), 3)
        self.assertTrue(reading.cards.get(card=self.tower).is_reversed)

    @patch("oracle.views.consult_oracle")
    def test_yesno_fills_verdict_from_polarity_when_model_omits_it(self, mock_consult):
        mock_consult.return_value = {
            "interpretation": "The sun says walk.",
            "summary": "倾向是肯定的。",
            "advice": "去做。",
            "tone": "hopeful",
            "verdict": "",
        }
        res = self.client.post(
            "/api/tarot/divine/",
            {
                "question": "我该去吗",
                "spread_type": "yes_no",
                "mode": "yesno",
                "cards": [{"name": "The Fool", "reversed": False}],
            },
            format="json",
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["verdict"], "yes")

    def test_daily_is_stable_for_a_given_date(self):
        a = self.client.get("/api/tarot/daily/", {"date": "2026-08-12"})
        b = self.client.get("/api/tarot/daily/", {"date": "2026-08-12"})
        self.assertEqual(a.status_code, 200)
        self.assertEqual(a.json()["card"]["name"], b.json()["card"]["name"])
        self.assertEqual(a.json()["reversed"], b.json()["reversed"])
        self.assertEqual(a.json()["reversed"], pick_daily_reversed(date(2026, 8, 12)))
        self.assertIn("meaning", a.json())

    def test_daily_rejects_bad_date(self):
        res = self.client.get("/api/tarot/daily/", {"date": "08-12-2026"})
        self.assertEqual(res.status_code, 400)

    @patch.dict(os.environ, {"OPENROUTER_API_KEY": "", "DEEPSEEK_API_KEY": ""})
    def test_tentative_draw_then_idempotent_commit_without_second_consultation(self):
        payload = {"question": "我们可以合伙开店吗？", "spread_type": "three_card", "mode": "ritual",
                   "cards": [{"name": "The Fool"}, {"name": "The Tower", "reversed": True}, {"name": "The Sun"}]}
        response = self.client.post("/api/tarot/divine/", {**payload, "persist": False}, format="json")
        self.assertEqual(response.status_code, 200)
        result = response.json()
        self.assertEqual(result["source"], "server_fallback")
        self.assertIsNone(result["reading_id"])
        self.assertFalse(Reading.objects.exists())
        with patch("oracle.views.consult_oracle") as consult:
            committed = {**payload, "result": result}
            first = self.client.post("/api/tarot/commit/", committed, format="json")
            retry = self.client.post("/api/tarot/commit/", committed, format="json")
            consult.assert_not_called()
        self.assertEqual(first.status_code, 200)
        self.assertEqual(first.json(), retry.json())
        reading = Reading.objects.get()
        self.assertEqual(reading.pk, first.json()["reading_id"])
        self.assertEqual(reading.ai_summary, result["folio"]["overview"])
        self.assertEqual(reading.ai_interpretation, result["interpretation"])
        self.assertEqual(list(reading.cards.values_list("position_name", "is_reversed")),
                         [("过去", False), ("现在", True), ("未来", False)])

    @patch("oracle.views.consult_oracle")
    def test_commit_ai_uses_canonical_columns_and_rolls_back_unknown_cards(self, mock_consult):
        result = {
            "source": "ai", "schema": 2, "opening": "那天最后一只面包，是谁卖出去的？",
            "beats": [{"cardIndex": 0, "text": "看那人肩头的小包，行李这样轻，他会愿意背上整间店铺的分量吗？"}],
            "advice": "一起收摊后，坐下来谈谈。", "interpretation": "untrusted", "summary": "untrusted",
        }
        payload = {"question": "该开店吗？", "cards": [{"name": "Unknown"}], "result": result}
        self.assertEqual(self.client.post("/api/tarot/commit/", payload, format="json").status_code, 400)
        self.assertFalse(Reading.objects.exists())
        payload["cards"] = [{"name": "The Fool"}]
        res = self.client.post("/api/tarot/commit/", payload, format="json")
        self.assertEqual(res.status_code, 200)
        reading = Reading.objects.get()
        self.assertEqual(reading.ai_summary, result["opening"])
        self.assertEqual(reading.ai_interpretation, result["beats"][0]["text"])
        mock_consult.assert_not_called()

    def test_invalid_draw_or_commit_cannot_leave_partial_reading(self):
        data = {"question": "要出发吗？", "cards": [{"name": "The Fool"}]}
        for result in (None, {}, {"schema": 2, "beats": [{}]}):
            self.assertEqual(self.client.post("/api/tarot/commit/", {**data, "result": result},
                                              format="json").status_code, 400)
        self.assertEqual(self.client.post("/api/tarot/divine/", {**data, "persist": "false"},
                                          format="json").status_code, 400)
        self.assertFalse(Reading.objects.exists())


class ScreenplayTests(TestCase):
    def setUp(self):
        self.cards = [{"name": name} for name in ("The Fool", "The Sun", "The Star", "The Tower")]
        self.cards[1]["reversed"] = True
        self.script = {
            "schema": 2, "source": "offline", "opening": "你问开店，我想起那天卖掉的最后一只面包。",
            "beats": [
                {"cardIndex": 3, "emotion": "question", "weight": 4, "linksTo": [True, 0, 0, -1, 3, 1, 2],
                 "text": "塔尖被雷劈开，若是有一天下大雨，卖不完的半筐面包，你们打算怎么办？"},
                {"cardIndex": 0, "emotion": ["bad"], "weight": -1, "linksTo": [0],
                 "text": "看那人肩头的小包，行李这样轻，他会愿意背上整间店铺的分量吗？"},
                {"cardIndex": 2, "emotion": "release", "weight": "NaN", "linksTo": "0",
                 "text": "星光下，两只水罐各自倾斜，开店前，你们也得说说各自愿意拿出什么。"},
            ],
            "synthesis": "店门钥匙交给谁，取决于谁愿意一起收摊。",
            "advice": "今晚，先约她一起算算雨天的账。", "tone": "transformative", "verdict": "no",
        }

    def test_fenced_reordered_rows_and_missing_reversed_card(self):
        self.script["beats"].extend([None, {"cardIndex": 3, "text": "重复"}, {"cardIndex": 8}])
        result = parse_screenplay_json("答复\n```json\n" + json.dumps(self.script) + "\n```", self.cards)
        self.assertEqual(result["source"], "server_fallback")
        self.assertEqual(result["schema"], 2)
        self.assertEqual(result["summary"], result["synthesis"])
        self.assertIn(result["synthesis"], result["interpretation"])
        self.assertEqual(result["verdict"], "")
        beats = result["beats"]
        self.assertEqual([b["cardIndex"] for b in beats], [0, 1, 2, 3])
        self.assertEqual([b["linksTo"] for b in beats], [[], [], [], [0, 1]])
        self.assertEqual([b["weight"] for b in beats], [0, 0.5, 0.5, 1])
        self.assertEqual([b["emotion"] for b in beats], ["observe", "remember", "release", "question"])
        self.assertIn(meaning_for("The Sun", True), beats[1]["text"])

    def test_unusable_card_lines_fall_back_individually_without_losing_valid_dialogue(self):
        rows = self.script["beats"]
        rows[0]["text"] = "太短。"
        rows[2]["text"] = "请复盘，建立有效闭环。" * 4
        result = parse_screenplay_json(self.script, self.cards)
        self.assertEqual(result["source"], "server_fallback")
        self.assertEqual(result["beats"][0]["text"], rows[1]["text"])
        for line in result["beats"]:
            self.assertTrue(16 <= len(line["text"]) <= 88)
            self.assertNotIn("复盘", line["text"])
        self.assertIn("高塔", result["beats"][3]["text"])

    def test_natural_loanwords_allowed_but_english_prose_rejected(self):
        self.script["opening"] = "你问这个 Offer 值得接吗，我们先看第一张牌。"
        ok = parse_screenplay_json(self.script, self.cards)
        self.assertEqual(ok["source"], "server_fallback")
        self.assertIn("Offer", ok["opening"])
        bad = {**self.script, "opening": "The cards show a clear path forward for you."}
        self.assertEqual(parse_screenplay_json(bad, self.cards)["source"], "server_fallback")

    def test_prompt_names_real_positions_and_rejects_boilerplate(self):
        self.cards[1]["position_cn"] = "挑战"
        prompt = build_prompt("要合伙开面包店吗？", self.cards, "celtic_cross")
        for word in ("最小可验证", "局势反馈", "底层逻辑", "复盘", "闭环", "维度", "赋能",
                     "核心线索指向", "Card 1", "牌阵揭示了你当前所面临的情况", "挑战", "逆位",
                     "开面包店", "塔罗师 LZQ", "凯尔特十字", "linksTo"):
            self.assertIn(word, prompt)
        self.assertNotIn("---INTERPRETATION---", prompt)

    def test_invalid_json_or_empty_model_never_claims_ai(self):
        for value in ("", "chat text", "{", "{}", "[]", None, {"beats": 4},
                      {**self.script, "beats": []}, {**self.script, "opening": "复盘一下。"},
                      {**self.script, "advice": "Take a leap."}):
            result = parse_screenplay_json(value, self.cards)
            self.assertEqual(result["source"], "server_fallback")
            self.assertEqual(len(result["beats"]), 4)

    def test_subtitle_limits_and_mode_polarity(self):
        self.script.update(opening="光" * 100, advice="雪" * 90, verdict=["invalid"])
        self.script["beats"][1]["text"] = "风" * 200
        result = parse_screenplay_json(self.script, self.cards[:1], "yesno")
        self.assertEqual(result["verdict"], "yes")
        self.assertEqual(result["interpretation"], result["beats"][0]["text"])
        self.assertLessEqual(len(result["opening"]), 60)
        self.assertLessEqual(len(result["advice"]), 65)
        self.assertLessEqual(len(result["interpretation"]), 88)

    @patch("oracle.services.get_openrouter_client")
    @patch("oracle.services.get_client")
    def test_model_budget_format_and_provenance(self, ds_factory, or_factory):
        self.script["beats"].append({"cardIndex":1, "text":"白马旁的向日葵还在，隔着一层阴云，光也照得进来。"})
        or_create = or_factory.return_value.chat.completions.create
        or_create.return_value.choices = [MagicMock()]
        or_create.return_value.choices[0].message.content = json.dumps(self.script)

        ds_create = ds_factory.return_value.chat.completions.create
        ds_create.return_value.choices = [MagicMock()]
        ds_create.return_value.choices[0].message.content = json.dumps(self.script)

        with patch.dict(os.environ, {"OPENROUTER_API_KEY": "", "DEEPSEEK_API_KEY": ""}):
            self.assertEqual(consult_oracle("提示", cards=self.cards)["source"], "server_fallback")
            or_factory.assert_not_called()
            ds_factory.assert_not_called()

        # Primary: Claude Haiku 5.5 via OpenRouter with reasoning disabled
        with patch.dict(os.environ, {"OPENROUTER_API_KEY": "or-test", "DEEPSEEK_API_KEY": ""}):
            for n, budget in ((1, 1200), (3, 1200), (4, 1800), (6, 1800), (7, 2600), (10, 2600)):
                or_create.return_value.choices[0].message.content = json.dumps({
                    **self.script, "beats": [{"cardIndex": i, "text": self.script["beats"][0]["text"]} for i in range(n)]
                })
                result = consult_oracle("提示", cards=(self.cards * 3)[:n])
                self.assertEqual(result["source"], "ai")
                self.assertEqual(len(result["beats"]), n)
                args = or_create.call_args.kwargs
                self.assertEqual(args["max_tokens"], budget)
                self.assertEqual(args["model"], "anthropic/claude-haiku-5.5")
                self.assertEqual(args["extra_body"]["reasoning"]["enabled"], False)

        # Fallback: DeepSeek when OpenRouter key is absent
        with patch.dict(os.environ, {"OPENROUTER_API_KEY": "", "DEEPSEEK_API_KEY": "ds-test"}):
            result = consult_oracle("提示", cards=self.cards)
            self.assertEqual(result["source"], "ai")
            args = ds_create.call_args.kwargs
            self.assertEqual(args["model"], "deepseek-v4-flash")
            self.assertEqual(args["extra_body"]["thinking"]["type"], "disabled")
            ds_create.side_effect = TimeoutError
            self.assertEqual(consult_oracle("提示", cards=self.cards)["source"], "server_fallback")
