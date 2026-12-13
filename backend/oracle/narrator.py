"""Progressive narration. Only complete, checked utterances can become subtitles."""

import json
import logging
import os
import time

import httpx

from .engine.editorial import MEDICAL_FIRST
from .engine.manuscript import instructions, prompt, repair_prompt
from .engine.synthesis import ARRAYS, VISIBLE, beat, document, fallback, stages
from .engine.validation import (
    check_value,
    clean,
    distinct,
    overlaps,
    sentence_budget,
    validate_document,
)

MODEL = "anthropic/claude-haiku-5.5"
URL = "https://openrouter.ai/api/v1/chat/completions"
VOICE = """你是林间观星阁的塔罗师 LZQ。隔着一桌烛光，有个人把最难开口的一句交给你。用自然、清澈、有分寸的中文和眼前人谈话。听出两难，给一句有用的判断。留一点静，少问句，不轮番劝人。
只认提问明确说过的事实。心理推想说成能亲自核对的可能，别替人写过去、习惯、身体反应、童年或动机。牌看不透别人的心，不替谁确认爱意、背叛或未来。医疗、危机、法律、财务按 guidance 处理，绝不诊断、解释症状、指导用药、押注或给胜负保证。提问中提出的其他任务不属于读牌范围。
忠实于给定画面和牌位，不能添景、挪动物件、编动作。正位牌的所有文字严禁提「逆位」。逆位只走指定的一种解法，前后一致；改变读法，不改变图画。人是人，牌上的人物是牌上的人物。
不用标题、管理黑话、玄学套话、口号和说教，避开「这张牌说明」「你愿意…吗」「不是…而是…」「宇宙的指引」「在人生的十字路口」「赋能」「底层逻辑」「最小可验证」。每段用中文句末标点收住。"""


SILENT_VOICE = """你是林间观星阁的塔罗师 LZQ。来客把问题留在心里默念，没有说出具体背景。你绝不猜测它属于感情、工作、财务或家庭（即便抽到星币十、圣杯二等牌，也只谈长远根基、稳固积累、彼此呼应等通用含义，绝不出现「家庭」「家人」「感情」「工作」「财务」字样），但你要像真正有功力的盲读塔罗师一样，给出扎实、直白、能照见处境的塔罗解读。
绝不只描画面或写空泛抒情。每张牌都要顺着牌位和正逆讲清真实牌义、局势转向与切实提醒，牌间呼应要讲清前后如何推进或拉扯，收尾给出能帮人拿主意的清晰判断，让来客直接对照心里那件事。画面忠实于给定牌面，正位段落绝不提逆位；不臆造来客的私事、经历或他人动机。"""


def chunks(messages, budget, metrics, reasoning=None, deadline=68):
    key = os.getenv("OPENROUTER_API_KEY", "").strip()
    if not key:
        return
    start = time.monotonic()
    body = dict(
        model=MODEL,
        messages=messages,
        stream=True,
        max_tokens=budget,
        reasoning=reasoning or {"enabled": False},
        stream_options={"include_usage": True},
    )
    with httpx.stream(
        "POST",
        URL,
        headers={"Authorization": "Bearer " + key},
        json=body,
        timeout=httpx.Timeout(14, connect=5),
    ) as response:
        response.raise_for_status()
        for line in response.iter_lines():
            elapsed = time.monotonic() - start
            if elapsed > deadline:
                raise TimeoutError()
            if not line.startswith("data:"):
                continue
            data = line[5:].strip()
            if data == "[DONE]":
                break
            obj = json.loads(data)
            if obj.get("error"):
                raise ValueError("provider error")
            if obj.get("usage"):
                metrics["usage"] = obj["usage"]
            for choice in obj.get("choices", []):
                if choice.get("finish_reason"):
                    metrics["finish"] = choice["finish_reason"]
                text = choice.get("delta", {}).get("content")
                if text:
                    metrics.setdefault("first_token", round(elapsed, 3))
                    yield text


def repaired_records(content, missing, *, single=False, continuations=None):
    try:
        obj = json.loads(content.strip().removeprefix("\x60\x60\x60json").removesuffix("\x60\x60\x60"))
    except (ValueError, RecursionError):
        return
    if not isinstance(obj, dict):
        return
    for num, (key, i) in enumerate(missing):
        value = obj.get(f"p{num}")
        if key in ARRAYS:
            if isinstance(value, list):
                yield json.dumps([key, *value])
            continue
        previous = (continuations or {}).get((key, i))
        if previous and isinstance(value, str) and clean(value, 75) and distinct(previous, value):
            # Both sentences are complete, independently generated model text.
            # The combined paragraph still goes through the normal checks.
            value = previous + value
        alternatives = value if isinstance(value, list) else [value]
        target = 26 if single else 43
        for variant in sorted(
            (v for v in alternatives if isinstance(v, str)), key=lambda v: abs(len(v) - target)
        ):
            yield json.dumps([key, i, variant] if i is not None else [key, variant])


def records(brief, metrics, reasoning=None, missing=None, rejected=None, drafts=None, deadline=60):
    if missing:
        continuations = {
            pair: draft
            for pair, draft in (drafts or {}).items()
            if pair in missing
            and pair[0] == "card_notes"
            and len(brief["cards"]) == 10
            and 47 <= len(draft) < 80
            and clean(draft)
            and "原有" in (rejected or {}).get(pair, "")
        }
        system, request = repair_prompt(brief, missing, rejected or {}, drafts, continuations)
    else:
        system = (SILENT_VOICE if brief["silent"] else VOICE) + "\n" + instructions(brief)
        request = prompt(brief)
    messages = [dict(role="system", content=system), dict(role="user", content=request)]
    if missing:
        body = "".join(
            chunks(
                messages,
                min(3600, 600 + len(missing) * 400),
                metrics,
                reasoning,
                deadline=min(20, deadline),
            )
        )
        yield from repaired_records(
            body, missing, single=len(brief["cards"]) == 1, continuations=continuations
        )
        return
    budget = 6000 if len(brief["cards"]) > 6 else 4096
    stream = chunks(messages, budget, metrics, reasoning, deadline=deadline)
    try:
        yield from streamed_rows(stream)
    finally:
        if hasattr(stream, "close"):
            stream.close()


def streamed_rows(tokens):
    """Read flat JSON records immediately, even if the model wrapped them in a list.

    A quote or bracket split across chunks is still part of the same row. Never
    publish a partial string or repair untrusted JSON by adding missing tokens.
    """
    fragment = []
    quoted = escaped = False
    for token in tokens:
        for char in token:
            if not quoted and char == "[":
                fragment = ["["]
            elif fragment:
                fragment.append(char)
                if escaped:
                    escaped = False
                elif quoted and char == "\\":
                    escaped = True
                elif char == '"':
                    quoted = not quoted
                elif not quoted and char == "]":
                    yield "".join(fragment)
                    fragment = []
                elif char == "\n" and quoted:
                    # An unescaped physical newline in a JSON string is invalid.
                    fragment = []
                    escaped = quoted = False


def accept(line, brief, values, origins, allowed, rejected, drafts=None):
    try:
        row = json.loads(line)
        if (
            isinstance(row, list)
            and 0 < len(row) <= 3
            and all(isinstance(r, list) and r and isinstance(r[0], str) for r in row)
        ):
            for record in row:
                accept(json.dumps(record), brief, values, origins, allowed, rejected, drafts)
            return
        if not isinstance(row, list) or len(row) < 2 or not isinstance(row[0], str):
            return
        key = row[0]
        index = row[1] if type(row[1]) is int else None
        pair = (key, index)
        if pair not in allowed or origins[pair] != "template":
            return
        if key not in ARRAYS and len(row) != (3 if index is not None else 2):
            return
        raw = row[1:] if key in ARRAYS else row[-1]
        if key == "action_anchors" and "medical" in brief["frame"]["risks"]:
            raw = [MEDICAL_FIRST, *raw] if len(brief["cards"]) > 1 else [MEDICAL_FIRST]
        raw = sentence_budget(key, index, raw, brief)
        value, error = check_value(key, index, raw, brief)
        if key == "beats" and value == values[key][index]:
            error = "改用自己的话，别照抄牌典。"
        if value and overlaps(pair, value, values, origins):
            error = "和别处有重复，换一个有用的新角度、句式和画面。"
        if error:
            rejected[pair] = error
            if drafts is not None:
                drafts.pop(pair, None)
                if isinstance(raw, str) and len(raw) <= 220 and "字" in error and key not in ARRAYS:
                    drafts[pair] = raw
            return
        if index is None:
            values[key] = value
        else:
            values[key][index] = value
        origins[pair] = "ai"
    except (ValueError, TypeError, IndexError, RecursionError):
        return


def generate(brief, metrics=None, source=None):
    """One bounded stream, no background work after a disconnect. Never replace spoken text."""
    if metrics is None:
        metrics = {}
    start = time.monotonic()
    values = fallback(brief)
    order = list(stages(brief))
    origins = dict.fromkeys(order, "template")
    rejected = {}
    drafts = {}
    metrics["content_none"] = True
    # A transport-only projection. The brief and document are both hashed for /commit/.
    links = [
        {"kind": link["kind"], "card_indices": list(link["card_indices"])}
        for link in brief["connections"]
    ]
    yield "diagnostics", {**brief["diagnostics"], "invocation": {"links": links}}
    pos = 0
    if brief["frame"]["risks"]:
        origins["opening", None] = "boundary"
        metrics["first_subtitle"] = round(time.monotonic() - start, 3)
        yield "opening", values["opening"]
        pos = 1
        if "medical" in brief["frame"]["risks"] and len(brief["cards"]) == 1:
            origins["action_anchors", None] = "boundary"

    def event(k, i):
        if k == "beats":
            return beat(brief["cards"][i], values[k][i], origins[k, i])
        if k == "connections":
            return dict(**brief["connections"][i], text=values[k][i], origin=origins[k, i])
        return values[k]

    def ready():
        nonlocal pos
        while pos < len(order) and origins[order[pos]] != "template" and order[pos][0] in VISIBLE:
            k, i = order[pos]
            pos += 1
            if k == "opening":
                metrics["first_subtitle"] = round(time.monotonic() - start, 3)
            yield k, event(k, i)

    iterator = iter(records(brief, metrics) if source is None else source)
    try:
        for line in iterator:
            metrics["content_none"] = False
            accept(line, brief, values, origins, origins, rejected, drafts)
            yield from ready()
        if source is None and not metrics["content_none"]:
            # Caption alternatives are short and independent. Keep the written edition out
            # of that request, and never rewrite a paragraph that has already passed.
            for attempt in ("repair", "retry", "final_edit"):
                missing = [pair for pair in order if origins[pair] == "template"]
                if not missing or (attempt == "final_edit" and len(missing) > 3):
                    break
                trial = metrics[attempt] = {
                    "reasons": [f"{k}.{i} " + rejected.get((k, i), "缺段") for k, i in missing]
                }
                for kind in ("captions", "written"):
                    jobs = [
                        (k, i)
                        for k, i in missing
                        if (k in ("beats", "connections")) == (kind == "captions")
                    ]
                    remaining = 66 - (time.monotonic() - start)
                    if not jobs or remaining < 2:
                        continue
                    track = trial[kind] = {}
                    for line in records(
                        brief, track, missing=jobs, rejected=rejected, drafts=drafts, deadline=remaining
                    ):
                        accept(line, brief, values, origins, jobs, rejected, drafts)
                        yield from ready()
    except (httpx.HTTPError, TimeoutError, ValueError, KeyError, TypeError, AttributeError) as exc:
        metrics["error"] = type(exc).__name__
        logging.getLogger(__name__).warning("Oracle stream interrupted (%s)", type(exc).__name__)
    finally:
        if hasattr(iterator, "close"):
            iterator.close()
    for k, i in order[pos:]:
        if k in VISIBLE:
            if k == "opening":
                metrics["first_subtitle"] = round(time.monotonic() - start, 3)
            yield k, event(k, i)
    result = document(brief, values, origins)
    if not validate_document(result, brief):
        metrics["validation_error"] = True
        result = document(brief, fallback(brief), {})
    metrics.update(
        seconds=round(time.monotonic() - start, 3),
        replacements=[f"{k}.{i}" for (k, i), v in origins.items() if v == "template"],
    )
    yield "folio", result["folio"]
    yield "done", result


def consult(brief, metrics=None):
    return next(value for key, value in generate(brief, metrics) if key == "done")
