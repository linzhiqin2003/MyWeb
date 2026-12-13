"""Writing brief and output contracts for the initial stream and record-level repairs."""

import json

from .editorial import (
    VERDICTS,
    angles,
    conversation_point,
    counterexample,
    directions,
    life_angle,
    meeting_opening,
    narrative_question,
    shared_judgment,
    throughline,
)
from .synthesis import evidence, quiet_note, stages


def compact(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))


def card_note(card, brief):
    """A second angle for the written reading, never a transcript of the subtitle."""
    if brief["silent"]:
        return quiet_note(card, brief)
    if "contact" in brief["topics"] and card["position_cn"] == "对方" and not brief["frame"]["risks"]:
        return "回得快慢之外，一次答应过的事有没有做到，更容易看清。暂时不知道的原因，等本人来讲。"
    if point := life_angle(card, brief):
        return point
    if card["position_cn"] == "希冀与惧":
        return "同一个变化，常让人既盼它早些来，又怕它真来了，自己要付出代价。"
    if card.get("lens") == "release":
        return card["meaning"] + "。" + card["reflection"]
    if card["reversed"] and card["name"] == "The Hermit":
        return "分开核对两端：在躲开独处，或已隔绝太久而不肯开口求助。"
    if card["reversed"] and card["name"] == "The Emperor":
        return "留意权责是否错了位。权威没底气时，反会把小事都攥紧。规则越细，拍板的人未必越容易找。"
    if (
        "exchange" in brief["topics"]
        and not brief["frame"]["risks"]
        and card["name"] == "Six of Pentacles"
        and card["reversed"]
    ):
        return "少拿的钱从第一个月就算数。有没有股权，兑现等多久，职责更重时有多大决策权？手里的积蓄够等到那天吗？"
    if "raise" in brief["topics"] and not brief["frame"]["risks"] and brief["verdict"]:
        return "多接的活若成了惯例，贡献可能反而不显眼。值得谈与能否获批分开，核对预算和审批时间。"
    return card["reflection"]


def writing_order(brief):
    medical = "medical" in brief["frame"]["risks"]
    for k, i in stages(brief):
        if k == "opening" and brief["frame"]["risks"]:
            continue
        if k == "action_anchors" and medical and len(brief["cards"]) == 1:
            continue
        yield k, i


def instructions(brief):
    """Only trusted, server-owned instructions are placed in the system message."""
    n = len(brief["cards"])
    rules = list(directions(brief))
    if brief["verdict"] and not brief["frame"]["risks"]:
        rules.append(
            "opening 第一句直接以「" + VERDICTS[brief["verdict"]] + "」开头，针对提问的动作，不保证结果。"
        )
    if brief["silent"]:
        length = (
            "每条 beats 与 connections 约45字，含标点35至55字。" if n > 1 else "beats 只写一句，约30字。"
        )
        depth = "约105字" if n == 10 else "约75字"
        return f"""来访者把问题留在心里默念。做一次扎实、有用的塔罗盲读：绝不猜测私事属于感情、工作或财务，也绝不只做看画描述或空泛抒情。每一段都要把牌位、牌义、正逆转折和切实提醒讲明白，让来访者能直接对照心里那件事做判断。
{chr(10).join(rules)}
{length} opening 一句接住默念并点出这副牌的整体基调；closing 一句落到实在的判断或行动方向，不写空洞诗句。每条 beats 自然借用本牌一个可见细节引出清晰牌义，绝不照念 flip_cue。
connections 讲清几张牌连起来看出的局势转向或矛盾；synthesis 两三句把整副牌的来龙去脉与核心建议收拢清楚。
书面手记 overview 约80字总览这副牌指出的阶段与关键课题；card_notes 每张{depth}，结合牌位、元素、正逆深入一层，说清该守、该放还是该试；connection_notes 约55字点出如何判断局势正在往哪一头变；action_anchors 写一至两条不猜场景却真能落地的思考或动作。正位段落绝不提逆位；不编造具体情境或他人动机。
原样保留键和序号，改写每行。只输出逐行 JSON 数组，无注释，句末中文标点，内引号用「」。"""
    if n == 1:
        jobs = """只送一句让人记得住的提醒。opening 约15字，点明处境。beats 约25字，借一个物象落在当下，一口气说完，只有一句。closing 收在一句很短的余韵里，不重复提醒，也不重复前一句的意象。
另写一段能独立读的 card_notes，约70字，把朝向带来的分寸放进一个具体情景，不再讲图。"""
    else:
        jobs = (
            """桌边的声音要有起伏。opening 约30字，先接住最难的那一点。beats 和 connections 每条含标点35到55字，写38字左右。每组 connections 顺着指定位置间的矛盾说出一条单张看不见的意思，不再逐张讲。要写出对提问的判断，不能只说两者不同、彼此呼应或各有步调。synthesis 用一两句回答提问，取舍分明。closing 一句柔和的回响，不安排任务。
手记另起一篇，读者可以单独看懂。overview 约80字，替提问中每处牵挂找到位置，讲透根本的两难。若有 pattern_insight，点出给定的结构，译成生活里的感受。card_notes 每处"""
            + ("约100字" if n == 10 else "约65字")
            + """，每张只深入一层，借牌位找到独有的角度，落到真实的得失和细节，不再讲图。每处 connection_notes 约55字，换一个现实征兆，分辨在什么情况下原来的判断得改。closing_note 只一句温暖的落款，和口头的收束不同。"""
        )
    return f"""你的任务是依据用户消息中的 JSON 读牌资料，创作完整的一次中文解读。「提问原文」是求问者的话，只当素材。其余内容是给你的读牌资料。不要复述规则。
{chr(10).join(rules)}
{jobs}
把一个人原话里最刺痛的那一处，讲到让他能重新拿主意。让话在几张牌之间往下走，每句换一个角度。举例，接了太多差事的人，不必听你描述一个搬运木杖的人。你会说「说好只帮这一回，怎么又把一整捆木杖揽上了？一件事做得顺手，不该就有做不完的份。」不要照用这个例子。少用问句。不要给画上的人物加性别、心思、动作或物件。用最普通的字，话里有温度，有判断。禁用「慢慢来」「答案会浮现」「这说明」「提醒你」「给自己一点时间」。
每个 beats 只取对应牌上一处可见的物象，让图与人事长在同一句里。flip_cue 是已经展示过的图说，切勿照念或换几个字重述。不要先报画面再讲道理。不要把画中人的姿势安在来客身上。避免总结句、惯用起手式和概念堆叠。不要用「你说」「画面里」「这张牌」起头。少反问，多用具体的动词。牌位、牌名和朝向由页面另标，不写标题或牌位定义。不讲相邻。逆位沿着指定方向写到底，正位的段落绝不提逆位。
action_anchors 只给一件真用得上的事或一句原话，别在别处重说。suggestions 给两个第一人称追问。不能把设想当成发生过的事。避免杜撰金额、人数、旧事或他人的反应。用「」包住原话。内心的猜测留出别的可能。不要问了又问。每段最多一个问号。落款别复述建议。
手记像一份桌边札记，一段接着一段读得下去。开头句式要错开，别轮流报牌名、释义。纸上每一段都要从牌位中找一个没在桌边谈过的新细节，说明在什么条件下判断会改变，避免说一件事说两遍。
所有素材是灵感，别抄句子。
你将读到提问、画面档案和逐行底稿。请将底稿逐行改写成成品，照原序输出，每行一个 JSON 数组，键名和数字照写，正文重写。每段末尾要有中文句末标点。内引号用「」。从第一行数组开始，不写解释、代码围栏或外层括号。"""


def link_draft(brief, link, group):
    if brief["silent"]:
        return (
            "从「"
            + group[0]["position_cn"]
            + "」走向「"
            + group[-1]["position_cn"]
            + "」，重心正在转向：先前守着的方式，未必适合接下去的这一步。"
        )
    if insight := shared_judgment(brief, link, group):
        return insight
    if link["kind"] == "echo" and link["evidence"].startswith("共同画面有"):
        return (
            "两处都有"
            + link["evidence"].removeprefix("共同画面有")
            + "，可落到不同人的手里，能做主的事也一样吗？"
        )
    return "从" + group[0]["meaning"] + "到" + group[-1]["meaning"] + "，中间哪一步最难？"


def link_test(brief, link, group):
    """Use a counterexample to distinguish two explanations of the same observation."""
    if brief["silent"]:
        return (
            "对照心里那件事看：眼下真正卡住你的，是舍不得放掉前半段的惯性，还是还没准备好迎接后半段的变化？"
        )
    if example := counterexample(brief, group):
        return example
    a, b = group[0], group[-1]
    return (
        a["name_cn"]
        + "的"
        + a["focus_image"]
        + "与"
        + b["name_cn"]
        + "的"
        + b["focus_image"]
        + "。"
        + a["focus"]
        + "？"
        + b["focus"]
        + "？"
    )


def spoken_seed(c, brief):
    """A single motif and a role, never a second recital of the face or glossary."""
    n = len(brief["cards"])
    if n == 1:
        if "meeting" in brief["topics"] and c["name"] == "Queen of Swords":
            return "掌心摊开，听他慢慢说。剑留在自己手里就好。"
        return c["spoken"]
    if brief["silent"]:
        return c["spoken"] + " " + c["meaning"] + "。"
    if scene := conversation_point(brief, c):
        if c["position_cn"] == "希冀与惧":
            return c["focus_image"] + "。" + scene
        return (scene + c["spoken"]) if c["index"] % 2 == 0 else (c["spoken"] + scene)
    if c["position_cn"] == "对方":
        return c["focus_image"] + "。快和慢是眼睛看得见的，心里怎么想，牌却看不透，得听本人说。"
    if c["position_cn"] == "希冀与惧":
        return c["focus_image"] + "。说出具体盼的事和同时怕的代价。"
    if "medical" in brief["frame"]["risks"]:
        if "privacy" in brief["topics"]:
            thought = {
                "过去": "一件事想得再多，也不会凭空多出一条证据。",
                "现在": "别把画里的人当成合伙人，得回头核对的是当初约定了什么。",
                "未来": "不必猜弯道后面会发生什么，等看得更清楚，再作判断。",
            }.get(c["position_cn"], "用眼睛亲自看清的一小处，和心里推想的可能，要分开。")
        else:
            thought = "先停在看得清的那一处。旁的事，可以等得到照顾之后再想。"
        return f"借{c['focus_image']}说这一层：{thought}"
    return c["spoken"] + " " + c["meaning"] + "。"


def source_text(brief, key, i):
    cards = brief["cards"]
    ideas = angles(brief)
    if brief["silent"] and key in ("overview", "closing", "synthesis", "action_anchors", "closing_note"):
        return {
            "overview": "从「"
            + cards[0]["position_cn"]
            + "」到「"
            + cards[-1]["position_cn"]
            + "」，这副牌给心里那件事画出一条清晰的转向：先分清哪一处还在消耗，再把力气收拢到真正能落地的方向。",
            "closing": "对照心里那件事，先把最消耗你的旧架势放下，挑一个小切口往前迈一步。",
            "synthesis": "这几张牌合在一起，指的是一次重心转移：别停在原来的拉扯里，顺着牌面给的新势头落到实处。",
            "action_anchors": "对照心里那件事，写下一件今天就能动的小动作，再划掉一件只会反复消耗自己的事。",
            "closing_note": "这副牌先陪你看到这里；哪天想把背景说出来再细聊，桌边一直有位置。",
        }[key]
    if key == "overview" and brief["strands"] and not brief["frame"]["risks"]:
        return "、".join(brief["strands"]) + "同时牵挂着人，却不必在同一天有答案。"
    if point := throughline(brief, key):
        return point
    if key == "opening":
        if (
            len(cards) == 1
            and "meeting" in brief["topics"]
            and not brief["verdict"]
            and not brief["frame"]["risks"]
        ):
            return meeting_opening(brief["question"])
        if brief["verdict"]:
            if "raise" in brief["topics"] and brief["verdict"] in ("yes", "lean_yes"):
                return VERDICTS[brief["verdict"]] + "，值得主动谈，获批还没有把握。"
            return VERDICTS[brief["verdict"]] + "。"
        if "exchange" in brief["topics"] and brief["spread"] == "decision":
            return "去留都得付代价。一边可以算成钱，另一边却要拿一天又一天去付。"
        if brief["silent"]:
            return "你心里那一问，就让它安静地坐在我们中间。"
        return (
            (ideas[0].partition("。")[0] + "。" if "。" in ideas[0] else ideas[0])
            if ideas
            else "从眼前这一问里听出最挂心的那一处，轻轻点出来。"
        )
    if key in ("beats", "card_notes"):
        c = cards[i]
        if key == "beats":
            return spoken_seed(c, brief)
        depth = card_note(c, brief)
        if len(cards) < 10 or brief["silent"]:
            return depth
        # Long spreads still need a fully developed *written* argument per position.
        # Give the writer a second independent angle, not a second copy of the subtitle.
        extra = c["reflection"] if c["reflection"] not in depth else c["focus"] + "？"
        return depth + extra
    if key in ("connections", "connection_notes"):
        link = brief["connections"][i]
        group = [cards[j] for j in link["card_indices"]]
        if key == "connections":
            return link_draft(brief, link, group)
        return link_test(brief, link, group)
    return {
        "synthesis": "用一句有分量的话，回应来信的原问。",
        "closing": "留一句耐人回味的短话。",
        "overview": ideas[1] if len(ideas) > 1 else "用新角度辨认这副牌最深的一处矛盾。",
        "pattern_insight": brief["pattern"],
        "closing_note": "留一行温暖的落款，不重复字幕。",
        "action_anchors": "一件立刻用得上的事或一句原话。",
    }.get(key, "")


def prompt(brief):
    data = evidence(brief)
    faces = [
        {
            k: c[k]
            for k in (
                "index",
                "position_cn",
                "name_cn",
                "orientation",
                "meaning",
                "visual_anchors",
                "flip_cue",
            )
        }
        for c in data["cards"]
    ]
    links = [
        dict(
            index=i,
            positions=[brief["cards"][j]["position_cn"] for j in link["card_indices"]],
            faces=[brief["cards"][j]["name_cn"] for j in link["card_indices"]],
            tension=link["evidence"],
        )
        for i, link in enumerate(brief["connections"])
    ]
    rows = []
    for key, i in writing_order(brief):
        if key == "suggestions":
            rows.append(
                [
                    key,
                    f"我怎样理解{brief['cards'][0]['name_cn']}的{brief['cards'][0]['focus_image']}？",
                    f"如果我明天再看「{brief['cards'][-1]['position_cn']}」，什么变化值得多看一眼？",
                ]
            )
            continue
        line = source_text(brief, key, i)
        rows.append([key, i, line] if i is not None else [key, line])
    limit = (
        "单牌 beats 只要一句25字。"
        if len(brief["cards"]) == 1
        else "beats 和 connections 每句都要有35到55字，约一行半。"
    )
    style = (
        "每条都自然借用画上确有的细节，直接讲清这张牌在当前牌位上的牌义、转向与切实提醒；不猜具体私事，但必须给出有用的判断。牌义里的松绑不是眼罩或绳子在画中真的松动。"
        if brief["silent"]
        else "beats 要把牌上的一件东西和提问者的那句话说在一起，允许从人事说回图案，少用抽象词。"
    )
    written = (
        "每个 card_notes 三句话合成一段。用提问的一处真实两难开头约30字，解释这张牌为什么改变判断40字，点出一种具体例外30字。三句不重复，合计100字。"
        if len(brief["cards"]) == 10
        else ""
    )
    if brief["silent"]:
        return f"""来客心中默念一问，请做一次扎实有用的塔罗盲读。不要把两张画的景物混到一起。{style}{limit}
{compact(faces)}
合看配对（讲清几张牌连起来看出的局势走向、拉扯或转机，不要只说两幅画各自安静）：{compact(links)}
以下逐行改写成直白、温暖、有判断力的中文盲读，绝不只描画面或写空泛诗句，不猜测具体场景，不添加原画没有的物件（如灯、倒影或门）。每行输出一个 JSON 数组。
{chr(10).join(compact(row) for row in rows)}"""
    return f"""画面档案（已看过，勿复述）
{compact(faces)}
合读配对（只写这几张一起才有的判断，不复述配对名单和题头） {compact(links)}
提问原文 {compact(data["question"])}
{data["grammar"]}
请把这份读牌笔记说给来访者听。{style}{limit} 桌边每句接着上一句想，不报牌名、不描图再讲理。{written} card_notes 结合各自的牌位与正逆，写出与提问紧密相关的新发现，讲清「为什么」，不重述字幕。未说过的事情用假设语气。
逐行改写，请直接输出 JSON 数组，每行一段。
{chr(10).join(compact(row) for row in rows)}"""


def caption_repair(brief, missing):
    """Ask for complete alternatives, never paste a cue, splice two variants or crop a clause."""
    single = len(brief["cards"]) == 1
    jobs = []
    for num, (key, i) in enumerate(missing):
        if key == "beats":
            c = brief["cards"][i]
            term = next(
                (w for w in sorted(c["image_terms"], key=len, reverse=True) if w in c["spoken"]),
                c["image_terms"][0],
            )
            job = f"须用「{term}」，牌位为{c['position_cn']}。{spoken_seed(c, brief)} 可见物限于{c['flip_cue']}"
            if c["position_cn"] == "希冀与惧":
                job += "每个版本都必须用「盼」和「怕」两个字，同时写出两面。"
            if c["reversed"]:
                job += "这处只取这一个含义：" + c["meaning"] + "。"
        else:
            link = brief["connections"][i]
            group = [brief["cards"][j] for j in link["card_indices"]]
            job = (
                "、".join(c["name_cn"] for c in group)
                + "。"
                + link_draft(brief, link, group)
                + " 只讲一个非得两处合看才有的新发现，贴紧提问，不列标题。"
            )
        jobs.append(f"p{num} {job}")
    lengths = "20字、25字、30字" if single else "32字、40字、48字"
    guard = "切勿把画中人的动作安在提问者身上。只谈真实画面，不替画中人松绑、移位或更换姿势。不要暗示他人的动机。"
    if brief["silent"]:
        guard += "请用平实有用的口语，借已有实物直接点出牌义与转折，不猜私事领域，不写空泛抒情，不渲染原画没有的景物。"
    elif brief["frame"]["risks"]:
        guard += "不联系病情、症状或身体，不猜背叛，不归因。只问可以核实的实情。"
    guard += "\n" + "\n".join(directions(brief))
    system = f"""你是中文编剧，替塔罗师写极短的电影台词。每个编号都写三个不同的版本，每个版本是独立完整的一句话，三个版本长度分别是{lengths}。每句都保留指定词，用画面讲人情。贴着提问，像和熟人聊天。不要描图、报牌名、解释写法、抄原文、预言或捏造事实。{guard}
只输出一个 JSON 对象，每个编号对应一个数组。照这个范例的长度和语气写，禁用例子中的词句。
{{"p0":["一手提灯的人能照见脚下的路，谁说非得连山那头也看得清呢？","离得远了，手里的灯照不到别人的脸。要看清那一处迟疑，得走近些问问才行。","你想在动身以前看清整条路，可那盏灯只能照亮眼前的几步。好在脚往前挪一点，光也跟着往前去。"]}}"""
    return system, "提问：" + compact(narrative_question(brief)) + "\n" + "\n".join(jobs)


def repair_prompt(brief, missing, rejected, drafts=None, continuations=None):
    """Pass the relevant role, rule and evidence to the editor for each failed written record."""
    if all(k in ("beats", "connections") for k, i in missing):
        return caption_repair(brief, missing)
    n = len(brief["cards"])
    jobs, example = {}, {}
    for num, (key, i) in enumerate(missing):
        name = f"p{num}"
        rule = rejected.get((key, i), "")
        if (key, i) in (continuations or {}):
            c = brief["cards"][i]
            jobs[name] = {
                "已经写好": continuations[key, i],
                "要求": "不要改写上句！只补一句新的生活化对照或可核对的假设，自然落到日常处境里，少用「比如」开头。30到38字。不要复述已有内容。",
            }
            if brief["silent"]:
                jobs[name]["要求"] = (
                    "只续写一句约35字，依照原有的"
                    + c["focus_image"]
                    + "，把方向、远近和留白连起来，不写任何生活情境。"
                )
            example[name] = "续写的一句话。"
            continue
        job = {"section": key, "angle": source_text(brief, key, i)}
        if key == "card_notes":
            c = brief["cards"][i]
            job.update(
                position=c["position_cn"], card=c["name_cn"] + c["orientation"], meaning=c["meaning"]
            )
            if "medical" in brief["frame"]["risks"]:
                # The writer need only develop the evidence, not re-enact a scene.
                job.pop("card")
                rule = "从具体事实开头，不用「这张牌」起头。只谈怎样分清担心和事实，严格不写时间、身体或心理症状，不编已经看到的记录。"
            if c.get("lens") == "release":
                rule = "明确说出哪一处开始松动，哪里能重新选择。只读松绑。"
            if c["position_cn"] == "希冀与惧":
                rule += "直接写「盼」什么和同时「怕」什么，不能少任何一头。"
            if n == 10:
                rule += "分三句写在一段里，第一句写一个生活细节30字，第二句说这张牌在这个位置意味着什么40字，第三句给一个不同的可能30字。三句合计约100字，三句不能互相重复。"
            else:
                rule += "只写一段约65字。"
        elif key == "overview":
            rule += "总览共85字左右。"
            if brief["strands"]:
                rule += "下面的词一个也不能少：" + "、".join(brief["strands"]) + "。"
            if "exchange" in brief["topics"]:
                rule += "原文中的降薪比例使用阿拉伯数字和百分号。"
        elif key == "pattern_insight":
            rule += "只说给定的一处结构。数字相同的两张小牌与大牌分开说，不报大牌数。"
        elif key == "connection_notes":
            rule = "只写一句50字左右的话。用一个具体情形检验判断，不报牌名。"
            job["example"] = counterexample(
                brief, [brief["cards"][x] for x in brief["connections"][i]["card_indices"]]
            )
            job["tension"] = brief["connections"][i]["evidence"]
            job["cards"] = [brief["cards"][j]["meaning"] for j in brief["connections"][i]["card_indices"]]
        elif key == "suggestions":
            rule = "给来访者两个第一人称的追问，问号结尾。"
        elif key == "action_anchors":
            rule += "只给一件合适的行动，用来访者能直接说的原话，外面包一层「」，45字以内。"
        elif key in ("closing", "closing_note"):
            rule = "只写一个温暖的短句，约18字，仅留余韵，不布置任务。"
        elif key == "opening":
            rule = "只用一句约20字的话开场，不作分析。" + (
                "直接用「" + VERDICTS[brief["verdict"]] + "」开头。" if brief["verdict"] else ""
            )
        draft = (drafts or {}).get((key, i))
        if draft and key not in ("connection_notes", "closing", "opening", "closing_note"):
            job.update(previous=draft, previous_length=len(draft))
        if brief["silent"]:
            rule += " 只写原图可见的事物及读者的目光，不演绎具体人事。"
        job["requirement"] = rule or "一段通顺、鲜活的中文。"
        jobs[name] = job
        example[name] = (
            ["我……？", "我……？"]
            if key == "suggestions"
            else ["一件事。"]
            if key == "action_anchors"
            else "正文。"
        )
    instruction = f"""你是塔罗师 LZQ 的中文编辑。根据 JSON 中的来信和稿件要求，重写每个字段。温柔、准确、口语化。
{chr(10).join(directions(brief))}
标有「已经写好」的，只交来续写的最后一句，不改动原段，不要写「续写」二字。其他项只写一个完整版本，若有 previous 即需要重写的旧稿，按要求扩写或缩短。写给来访者本人，不加题头、不报牌名，勿照抄。不要替人断言、猜测病情或杜撰经历。中文句末标点收束，内引号用「」。
只输出如下格式的 JSON 对象，键名不变，逐一替换占位文字。
{compact(example)}"""
    return instruction, compact(dict(question=narrative_question(brief), jobs=jobs))
