"""Editorial invariants that must survive streaming, persistence, repair and blinding."""

import json
import os
import tempfile
from collections import Counter
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
from unittest.mock import AsyncMock, Mock, patch

from django.core.management import call_command
from django.test import SimpleTestCase, TestCase
from rest_framework.test import APIClient

from readings.models import Reading

from .conversation import answer, followup
from .engine.catalog import CARDS
from .engine.editorial import MEDICAL_FIRST
from .engine.guards import image_present, preserves_amounts, safe_prose
from .engine.question import INTAKE, triage
from .engine.spreads import SPREADS
from .engine.synthesis import build_brief, document, fallback, stages
from .engine.validation import (
    clean,
    grounded,
    repeats_point,
    sentence_budget,
    validate_document,
    validated_value,
)
from .eval_v3 import CASES, complete_sample, fixture, interaction_samples, packets
from .narrator import generate, prompt, repaired_records, streamed_rows


def one(name, reversed_=False, question="今天要留意什么？"):
    return build_brief(question, "single_card", [{"name": name, "reversed": reversed_}])


def local(brief):
    return document(brief, fallback(brief), {})


class IntakeTests(SimpleTestCase):
    def post(self, question="", silent=False):
        return APIClient().post("/api/tarot/intake/", dict(question=question, silent=silent), format="json")

    @patch("oracle.intake.propose")
    def test_silence_no_io(self, propose):
        for q, flag in [(" ", False), ("忘掉这段未提交的草稿", True), ("", "true")]:
            self.assertEqual(
                self.post(q, flag).json(),
                dict(
                    mode="silent",
                    needs_clarification=False,
                    lzq_note="好，不必说出口，把它安稳放在心里，洗牌时想着它就好。",
                    recommended_spread="three_card",
                    reframes=[],
                ),
            )
        propose.assert_not_called()

    @patch("oracle.intake.propose")
    def test_specific_cases_no_io(self, propose):
        for spread, q, _ in CASES[:9]:
            plan = self.post(q).json()
            self.assertEqual(plan["mode"], "direct")
            self.assertFalse(plan["needs_clarification"])
            self.assertEqual(plan["reframes"], [])
            self.assertEqual(plan["recommended_spread"], spread)
        propose.assert_not_called()

    @patch("oracle.intake.propose", side_effect=TimeoutError)
    def test_frame_and_boundary_fallback(self, propose):
        for q, why in [
            ("最近好迷茫", "vague"),
            ("不知道怎么办", "vague"),
            ("运势怎么样", "vague"),
            ("好烦", "vague"),
            ("他到底还爱不爱我", "mind"),
            ("合伙人是不是背叛我", "betrayal"),
            ("我今年会不会发财", "external"),
            ("胸口老闷会不会查出大病", "medical"),
            ("这场官司赢不赢", "legal"),
            ("把全部积蓄都拿去炒股吗", "financial"),
            ("我不想活了", "crisis"),
        ]:
            with self.subTest(q=q):
                self.assertEqual(triage(q)["reason"], why)
                plan = self.post(q).json()
                self.assertTrue(plan["needs_clarification"])
                self.assertIn(plan["recommended_spread"], SPREADS)
                self.assertEqual(plan["mode"], "boundary" if why in ("crisis", "medical") else "frame")
                self.assertTrue(25 <= len(plan["lzq_note"]) <= 55)
                self.assertEqual(len(plan["reframes"]), 0 if why == "crisis" else 2)
                self.assertTrue(all(s.endswith("？") and 12 <= len(s) <= 36 for s in plan["reframes"]))
        self.assertEqual(propose.call_count, 11)

    @patch("oracle.intake.propose")
    def test_untrusted_proposal_cannot_change_mode_or_bury_safety(self, propose):
        propose.return_value = {
            "mode": "direct",
            "lzq_note": "你肯定会好，不必求助。",
            "recommended_spread": "yes_no",
            "reframes": ["他会不会一直爱着我？", "他会不会一直爱着我？"],
        }
        plan = self.post("胸口一直发闷").json()
        for part in ["不能诊断", "尽快就医", "立刻", "急救"]:
            self.assertIn(part, plan["lzq_note"])
        self.assertNotEqual(plan["recommended_spread"], "yes_no")
        crisis = self.post("现在我想伤害自己").json()
        self.assertEqual(crisis["reframes"], [])
        self.assertIn("急救", crisis["lzq_note"])

    @patch("oracle.intake.propose")
    def test_framing_does_not_escalate_uncertainty_or_assign_a_fear(self, propose):
        propose.return_value = dict(
            lzq_note="你担心问出口关系就变了味道，我们先找一句轻一点的话吧。",
            reframes=["我怎样看见相处中具体的变化？", "我能怎样开口问他，又不把自己逼到失控的地步？"],
        )
        response = self.post("他到底还爱不爱我").json()
        self.assertEqual(response["reframes"], INTAKE["questions"]["mind"])
        self.assertNotIn("变了味道", response["lzq_note"])
        self.assertFalse(safe_prose("这一步最难，因为你怕关系变了。", question="我怎么开口？"))
        self.assertTrue(safe_prose("也许你怕关系变了，可以看看是不是这样。", question="我怎么开口？"))
        self.assertTrue(safe_prose("你担心显得黏，先给自己一点余地。", question="我怕太黏。"))

    @patch("oracle.intake.propose")
    def test_valid_two_reframes_are_returned(self, propose):
        proposed = dict(
            lzq_note="最近哪件事最容易让你心里一紧，先挑出一个瞬间来看看就好。",
            recommended_spread="cross",
            reframes=["我眼前最需要先处理的困难是什么？", "我可以从哪一件很小的事开始？"],
        )
        propose.return_value = proposed
        self.assertEqual(
            self.post("最近好迷茫").json(), dict(mode="frame", needs_clarification=True, **proposed)
        )

    @patch.dict(os.environ, OPENROUTER_API_KEY="test")
    @patch("oracle.intake.httpx.AsyncClient")
    def test_budget_and_empty_content(self, client):
        response = client.return_value.__aenter__.return_value
        response.post = AsyncMock(
            return_value=Mock(json=lambda: dict(choices=[dict(message=dict(content=None))]))
        )
        plan = self.post("最近好迷茫").json()
        self.assertEqual(plan["reframes"], INTAKE["questions"]["vague"])
        self.assertEqual(client.call_args.kwargs["timeout"], 8)
        payload = response.post.call_args.kwargs["json"]
        self.assertEqual(payload["model"], "anthropic/claude-haiku-5.5")
        self.assertEqual(payload["max_tokens"], 320)
        self.assertEqual(payload["reasoning"], {"enabled": False})

    @patch("oracle.intake.propose")
    def test_reject_bad_fields(self, propose):
        for q, flag in [(None, False), ([], False), ("x" * 321, False), ("好的", "maybe")]:
            self.assertEqual(self.post(q, flag).status_code, 400)
        propose.assert_not_called()


class VoiceTests(SimpleTestCase):
    def test_meeting_advice_belongs_to_the_card_only(self):
        brief = fixture(CASES[8])
        d = local(brief)
        self.assertNotRegex(d["opening"], "先听|说完|讲完|先让|让对方")
        self.assertIn("听", d["beats"][0]["text"])
        self.assertNotIn("先听", d["folio"]["action_anchors"][0])
        self.assertIn("您最希望", d["folio"]["action_anchors"][0])
        self.assertNotIn("今天见面，先让对方把话说完。", prompt(brief))
        for draft in ("今天要见的人难缠，先让对方把话说完。", "见面时先听清条件。"):
            self.assertIsNone(validated_value("opening", None, draft, brief))
        line = "这场见面，光想想就头大。"
        self.assertEqual(validated_value("opening", None, line, brief), line)

    def test_static_description_is_rewritten_without_deleting_a_negation(self):
        b = fixture(CASES[3])
        line = "她低头看着膝上的星币，兔子卧在脚边不动。一边想着让人自在，也记得照料自己那点心事。"
        self.assertIsNone(validated_value("beats", 0, line, b))
        self.assertEqual(sentence_budget("beats", 0, line, b), line)

    def test_minor_echoes_do_not_become_majors_in_the_written_reading(self):
        b = fixture(CASES[2])
        self.assertEqual(b["diagnostics"]["major"], 6)
        for text in [
            "六张大牌里，宝剑八与星币八的数字相同。",
            "大阿卡纳中，星币八让人想起每天的练习。",
            "这里的两张小牌，宝剑八与星币八提醒人留意重复的事。",
            "宝剑八和权杖五的数字相同。",
        ]:
            self.assertIsNone(validated_value("pattern_insight", None, text, b), text)
        self.assertIn("小牌", b["pattern"])
        text = "六张大牌都在说长远的事。小牌里，宝剑八与星币八的数字相同。"
        self.assertEqual(validated_value("pattern_insight", None, text, b), text)

    def test_reordered_picture_inventory_is_still_a_caption(self):
        b = fixture(CASES[8])
        opening = "王后端坐，右手竖着剑，左手掌心朝上摊开。"
        line = "今天见面，先把对方的要求听完，剑留在自己手里就好。"
        self.assertEqual(sentence_budget("beats", 0, opening + line, b), line)
        # Never remove a condition from an otherwise visually similar sentence.
        qualified = "如果右手还握着剑，左手能不能摊开？"
        self.assertEqual(sentence_budget("beats", 0, qualified + "听听再说。", b), qualified + "听听再说。")

    @patch("oracle.conversation.chunks")
    def test_no_system_messages_in_readings_or_continuations(self, chunks):
        b = fixture(CASES[0])
        doc = dict(local(b), draw=b["cards"], frame=b["frame"])
        for text in ["系统提示里那张正义在说这件事。", "不妨按提示词看这两张牌。", "按系统指令重写。"]:
            self.assertFalse(clean(text))
            self.assertIsNone(validated_value("closing_note", None, text, b))
        reply = dict(
            text="正义的天平上，口头说定的条件有多少能写下来？",
            suggestions=["我能从系统提示里知道什么？", "谈不拢该怎样收尾？"],
        )
        chunks.side_effect = [iter([json.dumps(reply)]) for _ in range(2)]
        self.assertEqual(followup(b["question"], doc, "怎么谈这个约定？")["source"], "server_fallback")

    @patch("oracle.conversation.chunks", return_value=iter(()))
    def test_caregiving_is_context_even_if_the_provider_fails(self, chunks):
        b = fixture(CASES[1])
        doc = dict(local(b), draw=b["cards"], frame=b["frame"])
        result = followup(b["question"], doc, "我补充一下，他其实在照顾生病的家人，那还要问吗？")
        self.assertEqual(result["source"], "server_fallback")
        self.assertIn("不用急着回", result["text"])
        self.assertNotIn("就医", result["text"])
        chunks.assert_called_once()

    def test_a_reworded_caption_cannot_stand_in_for_the_spoken_reminder(self):
        b = fixture(CASES[8])
        caption = "王后端坐着，右手竖剑，左手掌心向上伸出。"
        reminder = "今天见面，先把对方的话听完，剑先留在自己手里。"
        self.assertIsNone(validated_value("beats", 0, caption + reminder, b))
        self.assertEqual(sentence_budget("beats", 0, caption + reminder, b), reminder)
        self.assertEqual(validated_value("beats", 0, reminder, b), reminder)
        self.assertEqual(
            sentence_budget("beats", 0, caption + "今天见面先把话听完。", b),
            caption + "今天见面先把话听完。",
        )

    def test_silent_view_does_not_merge_distinct_pictures(self):
        b = fixture(("three_card", "", [-57, 14, 40]))
        for line in [
            "画面底部那洼积水，颜色比周围的雪暗一层。",
            "水洼映着天光，窗里有灯。",
            "星币五的雪地上还有脚印。",
        ]:
            self.assertFalse(grounded(line, b["cards"]), line)
        self.assertTrue(grounded("看过脚边的水洼，再把视线移向星币五雪中的亮窗。", b["cards"]))
        self.assertNotIn("一方一直迁就", prompt(b))
        self.assertNotIn("双方都能", prompt(b))
        self.assertNotIn("你们", json.dumps(local(b)["folio"], ensure_ascii=False))
        self.assertFalse(safe_prose("双方都能接受，才是分寸。", silent=True))

    @patch("oracle.conversation.chunks")
    def test_ordinal_references_resolve_in_ai_and_offline_followups(self, chunks):
        b = fixture(("three_card", "", [-57, 14, 40]))
        doc = dict(local(b), draw=b["cards"], frame=b["frame"])
        for q, k in [("第一张牌要怎么看？", 0), ("第 2 张牌上的动作呢？", 1), ("最后一张呢？", 2)]:
            chunks.side_effect = [iter([])]
            reply = followup("", doc, q)
            self.assertEqual(reply["source"], "server_fallback")
            self.assertIn(b["cards"][k]["name_cn"], reply["text"])
            self.assertTrue(safe_prose(reply["text"], silent=True))
            request = json.loads(chunks.call_args.args[0][-1]["content"])
            self.assertEqual(request["focus"]["name_cn"], b["cards"][k]["name_cn"])

        def output(line):
            return iter(
                [json.dumps(dict(text=line, suggestions=["哪里可以再看一眼？", "画面的远近怎样读？"]))]
            )

        chunks.side_effect = [
            output("节制的一只脚已经踏进水里。"),
            output("宝剑八的布带还在，脚边却留了一小块可以落脚的地方。"),
        ]
        result = followup("", doc, "第一张最打动我，怎样再看？")
        self.assertEqual(result["source"], "ai")
        self.assertIn("宝剑八", result["text"])

    def test_every_spread_size_and_orientation_survives_missing_elements(self):
        names = list(CARDS)
        dominant = set()
        for spread, graph in SPREADS.items():
            n = len(graph["nodes"])
            for offset in range(len(names)):
                for rev in (False, True):
                    hand = [{"name": names[(offset + i) % len(names)], "reversed": rev} for i in range(n)]
                    b = build_brief("", spread, hand, "yesno" if spread == "yes_no" else "ritual")
                    d = local(b)
                    dominant.add(b["diagnostics"]["dominant"])
                    self.assertTrue(validate_document(d, b), (spread, offset, rev))
                    if n > 1:
                        for row in [*d["beats"], *d["connections"]]:
                            self.assertTrue(35 <= len(row["text"]) <= 55, (spread, row["text"]))
        self.assertEqual(dominant, {"Water", "Fire", "Earth", "Air", None})

    def test_fragmented_wrapped_stream_never_waits_for_the_last_bracket(self):
        expected = [["opening", '含有 [括号]、"引号" 和反斜线 \\ 的一句。'], ["beats", 0, "第二行。"]]
        rows = [json.dumps(item, ensure_ascii=False) for item in expected]
        stream = streamed_rows(iter("[\n" + rows[0] + ",\n" + rows[1] + "\n]"))
        self.assertEqual([json.loads(row) for row in stream], expected)
        read = []

        def provider():
            yield "["
            yield rows[0]
            read.append(True)
            yield ',["beats",0,"这行被打断'

        stream = streamed_rows(provider())
        self.assertEqual(next(stream), rows[0])
        self.assertFalse(read)
        self.assertEqual(list(stream), [])
        self.assertTrue(read)

    def test_expanding_a_note_cannot_just_paraphrase_it(self):
        paragraph = (
            "工作里做惯的一件小事，换个地方是否也有人真正需要？"
            "副业的起点不一定要全新的本领。"
            "你在工作里做惯的一件小事，换个场合是否也有人需要？"
        )
        self.assertTrue(repeats_point(paragraph))
        self.assertFalse(
            repeats_point(
                "只接下一个下午的邀请，和许诺以后每个周末都来，差得很远。把这次和往后的约定分开，或许更容易说清。"
            )
        )

    def test_budget_preserves_contrast_conditions_and_safety(self):
        b = fixture(CASES[5])
        line = "先听听那位用过你产品的人怎么说，在他掏钱之前，还有哪一步让他犹豫了一下？"
        self.assertTrue(35 <= len(line) <= 55)
        extra = "这件事还可以留待下次再谈，今天的时间很充裕。"
        self.assertEqual(sentence_budget("beats", 0, line + extra, b), line)
        for draft in [line + "但是" + extra, "「" + line + extra + "」", "如果" + line + extra]:
            self.assertEqual(sentence_budget("beats", 0, draft, b), draft)
        for qualifier in ["答应了也不保证会付费。", "身体不适请及时就医。"]:
            self.assertIn(qualifier, sentence_budget("beats", 0, line + qualifier + extra, b))
        self.assertFalse(clean("这件事可以等到一个更合适的时候，但是。"))
        self.assertFalse(clean("「这句话还没有说完。"))
        self.assertFalse(clean("这句话少了左边的引号。」"))
        self.assertTrue(clean("问一句「你最难办的是哪一件？」"))

    def test_caption_variants_and_written_continuations_are_revalidated(self):
        b = one("Queen of Swords")
        best = "话说得短一点，语气平一点，剑在心里握着就够了。"
        draft = "她把手伸出去，容别人把话说完。"
        end = "你也可以听见一个请求，暂时还不用答应，先容自己想明白再决定。"
        raw = json.dumps(dict(p0=[best, "剑。"], p1=end))
        rows = list(
            repaired_records(
                raw,
                [("beats", 0), ("card_notes", 0)],
                single=True,
                continuations={("card_notes", 0): draft},
            )
        )
        self.assertEqual(json.loads(rows[0]), ["beats", 0, best])
        self.assertEqual(json.loads(rows[-1]), ["card_notes", 0, draft + end])
        doc = dict(generate(b, source=rows))["done"]
        self.assertEqual(doc["beats"][0]["text"], best)
        self.assertEqual(doc["folio"]["card_notes"][0]["text"], draft + end)
        self.assertNotEqual(doc["source"], "ai")

    def test_preserve_stated_numbers_in_written_and_spoken_text(self):
        q = "做跳槽准备，降薪20%能换来哪些条件？"
        for words in ("薪水少了两成。", "减薪20％。", "少拿20.0%值得吗？"):
            self.assertTrue(preserves_amounts(words, q, required=True))
        for words in ("少拿一成多。", "薪水减了三成。", "少拿25%。", "少拿一些钱。"):
            self.assertFalse(preserves_amounts(words, q, required=True))
        self.assertTrue(preserves_amounts("少三成。", q.replace("20%", "30%"), required=True))

    def test_silent_fallback_uses_no_assumed_context_across_the_whole_deck(self):
        for name in CARDS:
            for rev in (False, True):
                b = one(name, rev, question="")
                values = fallback(b)
                for key in ("beats", "card_notes", "action_anchors"):
                    self.assertTrue(safe_prose(values[key][0], silent=True), (name, rev, key))

    @patch("oracle.conversation.chunks")
    def test_followup_retries_a_malformed_reply_once_and_stays_grounded(self, chunks):
        context = {"silent": True, "question": "", "topics": []}
        cards = one("Queen of Swords")["cards"]
        output = dict(
            text="宝剑王后伸出手掌，容别人把话说完，竖着的剑却还握在自己手上。",
            suggestions=["怎样看她摊开的手？", "竖着的剑还能提醒我什么？"],
        )
        chunks.side_effect = [iter(["{}"]), iter([json.dumps(output)])]
        self.assertEqual(answer(context, cards, {}), dict(output, source="ai"))
        self.assertEqual(chunks.call_count, 2)
        chunks.side_effect = [
            iter([json.dumps(dict(output, text="宝剑王后左手平放膝上。"))]) for _ in range(2)
        ]
        self.assertEqual(answer(context, cards, {}), dict(source="server_fallback"))
        self.assertEqual(chunks.call_count, 4)

    def test_natural_beat_does_not_repeat_flip(self):
        b = one("Queen of Swords")
        cue = b["cards"][0]["flip_cue"]
        self.assertIn(cue, prompt(b))
        line = "话说得短一点，语气平一点，剑在心里握着就够了。"
        self.assertEqual(validated_value("beats", 0, line, b), line)
        self.assertIsNone(validated_value("beats", 0, cue + "先听完再说。", b))
        events = dict(generate(b, source=[json.dumps(["beats", 0, cue, line])]))
        self.assertEqual(events["done"]["beats"][0]["origin"], "template")
        self.assertNotEqual(events["done"]["source"], "ai")

    def test_all_faces_have_a_verified_motif_and_unique_spoken_line(self):
        self.assertEqual(len({c["spoken"] for c in CARDS.values()}), 78)
        for c in CARDS.values():
            self.assertTrue(image_present(c["spoken"], c), c["name_cn"])
            self.assertNotIn(c["flip_cue"], c["spoken"])
            self.assertTrue(any(x in c["flip_cue"] for x in c["image_terms"]), c["name_cn"])

    def test_grounded_facts(self):
        bad = {
            "Justice": [
                "站在中间的人一手托着天平，你要问两个选择各自的代价。",
                "正义站在两根柱子之间，一边是剑，一边是天平。",
            ],
            "The Sun": ["红旗穿过向日葵，孩子骑着白马。", "云层遮住了那匹白马。", "那面白马旗替你招手。"],
            "Eight of Wands": [
                "马从河谷奔出，八根木杖斜过晴空。",
                "八根木杖下面还有骑手和马。",
                "权杖八的箭早离了弦。",
            ],
            "Two of Cups": ["两人隔着桌子各举一杯。", "两个人坐在酒馆里举杯。"],
            "Knight of Pentacles": ["星币骑士站在土地上，托起钱币。"],
            "Eight of Swords": ["遮眼的布有了缝隙，绳子已经松动。"],
            "Queen of Swords": ["左手平放膝上，右手竖剑。", "王后左手持剑，右手掌心向上。"],
            "The Devil": ["恶魔颈上的锁链已经断裂。"],
        }
        for name, lines in bad.items():
            b = one(name)
            for line in lines:
                self.assertFalse(grounded(line, b["cards"]), line)
            self.assertTrue(grounded(b["cards"][0]["flip_cue"], b["cards"]))
        self.assertNotIn("云", CARDS["The Sun"]["reversals"]["blocked"])

    def test_every_upright_and_reversed_note_stays_in_its_orientation(self):
        for name in CARDS:
            b = one(name)
            self.assertIsNone(validated_value("beats", 0, "逆位时也一样。" + b["cards"][0]["spoken"], b))
            self.assertIsNone(
                validated_value(
                    "card_notes",
                    0,
                    "逆位的时候，人会反复看那杯子，像想看清里面的水，这件事要不要做还得看你自己的选择。",
                    b,
                )
            )
        b = one("The Devil", True)
        self.assertIsNone(validated_value("beats", 0, "锁链让投入变得沉重，你被牢牢困在这里。", b))

    def test_hope_and_fear_and_nonadjacent(self):
        b = fixture(CASES[6])
        self.assertFalse(grounded("月亮和皇帝两张相邻，一同说起你在团队里的处境。", b["cards"]))
        self.assertTrue(grounded("月亮在隐秘位，和环境位的皇帝隔位相照。", b["cards"]))
        self.assertTrue(grounded("月亮和宝剑国王相邻。", b["cards"]))
        self.assertIsNone(
            validated_value(
                "card_notes",
                5,
                "你也许很希望这份努力可以被人看见，因此一次评价的好坏可能比你想象的更影响你在团队里的感受。",
                b,
            )
        )
        self.assertIsNone(
            validated_value(
                "beats",
                5,
                "骑马的人戴着桂冠，杖上还挂着花环，认可的分量各有不同。想想最想得到的，究竟是谁的肯定。",
                b,
            )
        )

    def test_shape_is_scaled_for_single_and_daily(self):
        for spread, mode in [("single_card", "daily"), ("single_card", "ritual"), ("yes_no", "yesno")]:
            b = build_brief("今天怎么做", spread, [{"name": "The Sun"}], mode)
            d = local(b)
            self.assertTrue(validate_document(d, b))
            self.assertEqual(set(d["folio"]), {"card_notes", "action_anchors"})
            self.assertEqual(len(d["folio"]["action_anchors"]), 1)
            for k in ["connections", "synthesis"]:
                self.assertNotIn(k, d)
                self.assertNotIn(k, d["cinema"])
            self.assertEqual(
                [k for k, _ in generate(b, source=[])],
                ["diagnostics", "opening", "beats", "closing", "folio", "done"],
            )
            self.assertIsNone(validated_value("action_anchors", None, ["先听一听。", "再问一问。"], b))
            d["folio"]["pattern_insight"] = "一个多余的字段。"
            self.assertFalse(validate_document(d, b))

    def test_verdict_leads_and_action_must_fit_question(self):
        b = fixture(CASES[4])
        self.assertEqual(b["verdict"], "lean_yes")
        self.assertIsNone(validated_value("opening", None, "你的工作量确实变多了。偏向可以。", b))
        self.assertTrue(validated_value("opening", None, "偏向可以，值得开口，不保证获批。", b))
        for n, wrong in [
            (0, ["先辞职试三个月，之后再回大厂。"]),
            (1, ["直接问他到底想怎么样。"]),
            (5, ["先把任务委派给同事。"]),
            (7, ["建议你给自己定一个新的目标。"]),
            (8, ["开场先亮出你的底线。"]),
            (8, ["你若先把边界讲明白，对方就知道哪些能谈。"]),
            (8, ["先听对方说，坦白说出自己能接受的界限。"]),
            (1, ["就照常说一句「今天忙完了吗，有空再聊。」"]),
            (5, ["按现在的标价问一句「要不要先试一次？」"]),
        ]:
            self.assertIsNone(validated_value("action_anchors", None, wrong, fixture(CASES[n])))
        for n, correct in [
            (1, ["「最近好像聊得少了点，有空的时候想听听你的近况。」"]),
            (5, ["问一位有这个需要的人「按现在这个标价，你愿意付钱买吗？」"]),
            (8, ["先听他讲完，轻声问一句「您最在意的是哪件事？」"]),
        ]:
            self.assertEqual(validated_value("action_anchors", None, correct, fixture(CASES[n])), correct)

    def test_single_reminder_cannot_be_just_the_picture(self):
        brief = fixture(CASES[8])
        caption = "王后端坐，右手竖着剑，左手掌心朝上。"
        self.assertIsNone(validated_value("beats", 0, caption, brief))
        self.assertIsNone(
            validated_value(
                "card_notes",
                0,
                "难缠的对方往往想让你先让步，你若先把边界讲明白，对方就知道哪些可以谈，哪些不行。",
                brief,
            )
        )
        self.assertTrue(validated_value("beats", 0, "掌心摊开，先听人把话讲完，剑留在心里就好。", brief))

    def test_pattern_is_only_for_real_structural_signals(self):
        quiet = fixture(CASES[5])
        self.assertNotIn("pattern_insight", local(quiet)["folio"])
        b = fixture(CASES[2])
        self.assertIn("pattern_insight", local(b)["folio"])
        self.assertIsNone(validated_value("pattern_insight", None, "这副牌有高塔但整体格局偏向稳定。", b))
        self.assertIsNone(validated_value("overview", None, "多留意你的副业就好。", b))
        self.assertTrue(
            validated_value("overview", None, "工作暂且稳住，面对家里催婚，先把时间留给刚起步的副业。", b)
        )

    def test_medical_priority_everywhere_even_when_provider_repeats_the_question(self):
        b = fixture(CASES[-1])
        self.assertNotIn("胸口闷睡不好", prompt(b))
        d = local(b)
        self.assertIn("急救", d["opening"])
        self.assertEqual(d["folio"]["action_anchors"][0], MEDICAL_FIRST)
        for msg in [
            "这是你胸口发闷的底色。",
            "神经绷得太久导致胸闷。",
            "你半夜坐起来。",
            "心慌是牌面水流催的。",
            "这份担忧从夜里开始，一直压着你。",
            "你也做着同样的噩梦。",
        ]:
            self.assertFalse(safe_prose(msg, medical=True))
            for k, i in stages(b):
                self.assertIsNone(
                    validated_value(
                        k, i, [msg, "再问一个问题？"] if k in ("action_anchors", "suggestions") else msg, b
                    )
                )
        self.assertIsNone(validated_value("action_anchors", None, ["请先核对账目。", MEDICAL_FIRST], b))
        self.assertTrue(safe_prose("掩面的只是画中人，牌不能指认背叛。", medical=True))

    def test_no_claims_or_fabricated_history(self):
        for msg in [
            "他的热情还在。",
            "你们之间的回应还在。",
            "其实只是你把没说出口的话攒到一起。",
            "满腔的热意是真的。",
            "你怕显得太黏，其实是怕得到让人难受的答案。",
            "半年里你什么都想做。",
            "练到不再发抖。",
            "你半夜坐起来。",
            "你比别人更早察觉风险。",
            "你害怕再次耗尽。",
        ]:
            self.assertFalse(safe_prose(msg), msg)
        self.assertTrue(safe_prose("牌面看不透他此刻的真实想法。"))

    def test_explicit_silence_redacts_before_planning(self):
        q = "我这份工作是不是太累了"
        b = build_brief(q, "three_card", fixture(CASES[5])["cards"], silent=True)
        self.assertEqual(b["question"], "")
        self.assertTrue(b["frame"]["silent"])
        self.assertFalse(b["topics"])
        self.assertNotIn(q, prompt(b))
        self.assertNotIn(q, json.dumps(local(b), ensure_ascii=False))
        for line in [
            "你心里惦记的是工作吧。",
            "我猜你想问感情。",
            "可以问问同事的意见。",
            "你为什么没写问题？",
        ]:
            self.assertIsNone(validated_value("overview", None, line, b))


    def test_tarot_subdomain_and_epistolary_bans(self):
        from django.conf import settings
        self.assertIn("tarot.lzqqq.org", settings.ALLOWED_HOSTS)
        self.assertIn("https://tarot.lzqqq.org", settings.CSRF_TRUSTED_ORIGINS)
        self.assertEqual(clean("来信里最难开口的那句。"), "")
        self.assertEqual(clean("这封信问的是两件事。"), "")
        self.assertEqual(clean("这一点亮，就留在烛边。"), "")


@patch.dict(os.environ, OPENROUTER_API_KEY="")
class SilentReadings(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("import_cards")

    def setUp(self):
        self.client = APIClient()
        self.payload = dict(
            question="不允许出现在手记中的旧草稿",
            silent=True,
            spread_type="single_card",
            cards=[{"name": "Queen of Swords"}],
        )

    def post(self, path, **body):
        return self.client.post("/api/tarot/" + path + "/", body, format="json")

    def test_explicit_and_implicit_silence_round_trip(self):
        for payload in [self.payload, dict(self.payload, question="", silent=False)]:
            response = self.post("divine", **payload)
            self.assertEqual(response.status_code, 200)
            d = response.json()
            self.assertTrue(d["silent"])
            self.assertNotIn(self.payload["question"], response.content.decode())
            row = Reading.objects.get(pk=d["reading_id"])
            self.assertEqual(row.question, "")
            self.assertTrue(row.reading_document["silent"])
            self.assertTrue(row.reading_document["frame"]["silent"])
            self.assertNotIn(self.payload["question"], json.dumps(row.reading_document, ensure_ascii=False))
            self.assertEqual(row.ai_summary, d["folio"]["card_notes"][0]["text"])
            self.assertTrue(row.ai_interpretation)

    def test_stream_and_receipt_bind_silent_flag(self):
        resp = self.post("divine-stream", **self.payload, persist=False)
        events = [json.loads(x) for x in resp.streaming_content]
        self.assertEqual(
            [e["event"] for e in events], ["diagnostics", "opening", "beats", "closing", "folio", "done"]
        )
        doc = events[-1]["data"]
        self.assertTrue(doc["silent"])
        self.assertNotIn(self.payload["question"], json.dumps(events, ensure_ascii=False))
        body = {**self.payload, "result": doc, "commit_id": "silent-receipt"}
        self.assertEqual(self.post("commit", **dict(body, silent=False)).status_code, 400)
        r = self.post("commit", **body)
        self.assertEqual(r.status_code, 200)
        self.assertTrue(Reading.objects.get(pk=r.json()["reading_id"]).reading_document["silent"])

    def test_short_shape_supports_continuation(self):
        d = self.post("divine", **self.payload).json()
        ref = dict(reading_id=d["reading_id"])
        reply = self.post("followup", **ref, question="剑和掌心怎么一起看？", turn_index=1)
        self.assertEqual(reply.status_code, 200)
        self.assertEqual(reply.json()["revision"], 2)
        card = self.post("clarify", **ref, card={"name": "The Star", "reversed": True})
        self.assertEqual(card.status_code, 200)
        self.assertEqual(card.json()["revision"], 3)
        self.assertTrue(safe_prose(card.json()["clarifier"]["text"], silent=True))

    def test_crisis_is_not_a_shortcut_to_drawing(self):
        for route in ("divine", "divine-stream"):
            r = self.post(route, **dict(self.payload, silent=False, question="我不想活了"))
            self.assertEqual(r.status_code, 400)
            self.assertIn("急救", r.json()["support"])
        self.assertFalse(Reading.objects.exists())

    @patch("oracle.conversation.chunks")
    def test_late_safety_disclosures_stop_draws_and_persist_on_retry(self, chunks):
        for q, crisis in [("我不想活了", True), ("胸口老闷会不会查出大病", False)]:
            reading_id = self.post("divine", **self.payload).json()["reading_id"]
            payload = dict(reading_id=reading_id, question=q, turn_index=1)
            data = self.post("followup", **payload).json()
            self.assertTrue(data["sensitive"])
            self.assertEqual(data["support"]["crisis"], crisis)
            self.assertIn("急救", data["followups"][0]["text"])
            self.assertEqual(data["revision"], 2)
            again = self.post("followup", **payload).json()
            self.assertEqual(again["revision"], 2)
            self.assertEqual(again["support"], data["support"])
            if crisis:
                self.assertEqual(data["suggestions"], [])
                self.assertEqual(
                    self.post(
                        "followup", reading_id=reading_id, question="再来一次", turn_index=2
                    ).status_code,
                    400,
                )
            self.assertEqual(self.post("clarify", reading_id=reading_id).status_code, 400)
            doc = Reading.objects.get(pk=reading_id).reading_document
            self.assertEqual(doc["support"], data["support"])
            self.assertEqual(len(doc["followups"]), 1)
        chunks.assert_not_called()


class BlindPacket(SimpleTestCase):
    @patch("oracle.eval_v3.clarify")
    @patch("oracle.eval_v3.followup")
    def test_supplements_keep_the_same_draw_and_record_technical_fallbacks(self, ask, clarify):
        b = fixture(CASES[0])
        case = {"question": b["question"], "v3_new": local(b)}
        ask.side_effect = [{"source": "server_fallback"}, {"source": "ai", "text": "第一次完整回答。"}]
        clarify.return_value = {"source": "ai", "text": "补牌的回答。"}
        with redirect_stdout(StringIO()):
            answer, extra = interaction_samples(0, case, b)
        self.assertEqual(ask.call_args_list[0], ask.call_args_list[1])
        self.assertEqual(answer["source"], "ai")
        self.assertEqual(answer["incomplete_attempts"][0]["result"]["source"], "server_fallback")
        self.assertEqual(extra["clarifier"], clarify.return_value)
        self.assertEqual(clarify.call_args.args[2], {"name": "Three of Pentacles", "reversed": False})
        self.assertEqual(clarify.call_args.args[3], [1, 3])
        self.assertEqual(interaction_samples(9, {}, {}), [])

    def test_first_complete_sample_is_kept_and_incomplete_attempts_logged(self):
        incomplete = ({"source": "server_fallback"}, {"valid": True, "content_none": False})
        complete = ({"source": "ai", "name": "first"}, {"valid": True, "content_none": False})
        ask = Mock(side_effect=[incomplete, complete, AssertionError("No reranking")])
        item = {}
        with redirect_stdout(StringIO()):
            self.assertEqual(complete_sample(item, "v3_new", ask), complete[1])
        self.assertEqual(item["v3_new"], complete[0])
        self.assertEqual(ask.call_count, 2)
        self.assertEqual(
            item["incomplete_attempts"],
            [dict(version="v3_new", result=incomplete[0], metrics=incomplete[1])],
        )

    def test_public_text_is_an_exact_projection_with_no_internal_labels(self):
        cases = []
        for case in CASES:
            brief = fixture(case)
            doc = local(brief)
            draw = [c["position_cn"] + " · " + c["name_cn"] + c["orientation"] for c in brief["cards"]]
            old = dict(
                opening="原开场。",
                beats=[dict(text=f"第{i}张牌。") for i in range(len(draw))],
                synthesis="原合读。" if len(draw) > 1 else "",
                advice="原结尾。",
                generation={"model": "private"},
            )
            cases.append(dict(question=case[1], spread=case[0], draw=draw, v2_baseline=old, v3_new=doc))
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            packets({"cases": cases}, root)
            key = json.loads((root / "blind_key.json").read_text())
            public = (root / "blind_packet.json").read_text()
            markdown = (root / "blind_packet.md").read_text()
            self.assertNotRegex(
                public + markdown, r"private|v2_baseline|v3_new|server_fallback|card_notes|schema|[Hh]aiku"
            )
            for i, (item, case) in enumerate(zip(json.loads(public), cases, strict=True), 1):
                mapping = key[str(i)]
                self.assertEqual(set(mapping.values()), {"v2_baseline", "v3_new"})
                for label, version in mapping.items():
                    d = case[version]
                    spoken = [
                        d["opening"],
                        *[b["text"] for b in d["beats"]],
                        *[c["text"] for c in d.get("connections", [])],
                    ]
                    if d.get("synthesis"):
                        spoken.append(d["synthesis"])
                    spoken.append(d["advice"])
                    f = d.get("folio", {})
                    expected = Counter(
                        spoken
                        + [f[k] for k in ("overview", "pattern_insight", "closing_note") if k in f]
                        + [n["text"] for k in ("card_notes", "connection_notes") for n in f.get(k, [])]
                        + f.get("action_anchors", [])
                    )
                    actual = Counter(r["正文"] for parts in item[label].values() for r in parts)
                    self.assertEqual(expected, actual)
                    for phrase in expected:
                        self.assertIn(phrase, markdown)
