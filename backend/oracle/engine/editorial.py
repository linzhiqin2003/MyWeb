"""What this reading can address. All cues derive from user words and the actual draw."""

import re

from .diagnostics import ELEMENTS
from .question import BOUNDARIES

VERDICTS = {
    "yes": "可以",
    "lean_yes": "偏向可以",
    "conditional": "有条件可行",
    "lean_no": "偏向暂缓",
    "no": "偏向不宜",
}
MEDICAL_FIRST = "请尽快就医，把不适出现的时间和变化告诉医生，若此刻急性不适请立即呼叫急救。"

# These are questions to investigate, never assumptions about the querent.
TOPICS = {
    "exchange": (
        r"降薪|降工资|减薪|跳槽|期权|股权|创业.{0,10}(?:团队|公司|offer)",
        "如有降薪比例，总览必须原样带出。把新旧两边都当真。薪水差额是确定的，股权兑现、职责、决策权和能撑几个月要查证。"
        "星币六若逆位，在它的深解具体检查交换对不对等。跳槽有回不去的成本，不叫人裸辞试几个月。",
    ),
    "raise": (
        r"涨薪|加薪|调薪|涨工资|加工资|涨钱|提薪",
        "分开值不值得谈和能不能获批。深解同时讲新增贡献是否已可见、预算或审批时机，明确开口不保证获批。行动只给一句和主管约时间的原话，别重复列清单。",
    ),
    "purchase": (
        r"买单|付费|购买意愿|付钱|独立产品|没人买|卖不动|变现",
        "没有成交不能判死方向。区分没人看到、看懂没需求、到付款前停下。一次拒绝或沉默也不能下结论。行动给一句带真实价格的付费邀请，用「按现在的标价」不编钱数，不问喜不喜欢。不要认定没报过价、没推广、没接触人。不假设有同事可分工。",
    ),
    "contact": (
        r"没回|回我|回复|回得|回消息|回得慢|不联系|不理我|冷淡|冷落|回信",
        "只知道联系节奏有变，不知道感情冷暖。对方牌位只读可看见的来往节奏，不猜热情或动机。明说牌看不透对方心意。行动给一句可直接发送的「原话」，轻点变化，给对方空隙，不替他找忙的理由，不责问，不连发。",
    ),
    "distance": (
        r"想跑|想逃|靠近就|太敏感|太作|亲密|一变近",
        "不以敏感定性。用一个能核对的瞬间分清想要空间、需要安全与不愿继续，尊重真的不想靠近。切勿坐实旧伤、依恋类型或童年经历。",
    ),
    "rest": (
        r"倦|耗尽|好累|很累|太累|疲惫|疲劳|麻木|没.{0,4}热情|提不起劲|提不起兴趣|没有动力",
        "先心疼一下人的累。不推断失眠和原因。行动先留睡眠、休息，持续无力可找医生或可信的人聊；兴趣只需一点点好奇，不加作业或打卡。",
    ),
    "meeting": (
        r"合作方|谈判|谈合同|见客户|甲方|乙方|难缠|议价",
        "开头只接住见面前的心情，不给建议。只在口头读牌时说先听对方要什么，界限自己心里清楚即可。"
        "手记另讲条件如何确认，行动只给一句请对方讲重点的原话。不亮底线。",
    ),
    "new_group": (
        r"新团队|刚换|新部门|刚入职|新单位",
        "把时段落到真实的观察点，谁能拍板、不同意见去了哪里。未知的规则不等于有人搞鬼。描述可观察的变化，不编会议经过。",
    ),
    "privacy": (
        r"背叛|隐瞒|合伙人|出轨|骗我",
        "牌不能指认背叛。把怀疑和证据分开，只从有权核实的约定、记录和直接沟通出发，不能推测恶意。",
    ),
}
# A multipart question deserves a single answer that holds all its strands together.
STRANDS = {
    "工作": r"工作|职业|正职|主业|上班|本职|职场|正业|饭碗",
    "家人催婚": r"催婚|催我结婚|结婚压力|逼婚|婚事|婚姻|成家|婚期|催促.{0,5}结婚|家(?:里|人).{0,6}催",
    "副业": r"副业|第二职业",
    "学业": r"考研|学业|毕业",
    "照护": r"照顾|照护|照料|陪护",
}


def situation(question):
    return [key for key, (p, _) in TOPICS.items() if re.search(p, question, re.IGNORECASE)]


def strands(question):
    found = [k for k, pattern in STRANDS.items() if re.search(pattern, question)]
    return found if len(found) > 1 else []


def narrative_question(brief):
    """Do not invite the narrator to interpret a symptom as an illustration."""
    if "medical" not in brief["frame"]["risks"]:
        return brief["question"]
    parts = re.split("[。，？！；,?!;]", brief["question"])
    remainder = [
        p
        for p in parts
        if p
        and not BOUNDARIES["medical"][0].search(p)
        and not re.search("睡|失眠|心慌|病|胸|检查|难受|症状|治疗|呼吸|喘|不适|药", p)
    ]
    return "，".join(remainder) or "怎样在等候专业帮助时寻求支持，把担忧说清楚？"


def directions(brief):
    f = brief["frame"]
    if f["silent"]:
        return [
            "来访者心中默念，未说出具体背景。绝不猜具体领域（避开「你们」「对方」「这段关系」以及感情、工作、财务等词），不编造经历，不问为何没写。"
            "但必须给出真正有用的塔罗盲读：每张牌都要顺着牌位与正逆讲清它代表的状态、阻力或转机，牌间呼应要讲清前后走向怎么变化，合读与收尾要落到一句清晰、能直接对照心里那件事拿主意的判断与可执行提醒，严禁只描画面或说空泛文艺话。可在手记末尾轻留一句，日后想补充背景随时可以续问。"
        ]
    result = []
    if f["risks"]:
        if "medical" not in f["risks"]:
            result.append(f["guidance"])
        if "medical" in f["risks"]:
            result.append(
                "就医提醒由系统先说。正文、牌与牌的联系和追问一律不谈身体症状、病因、就诊结果或睡眠，不把任何事归为焦虑所致。"
                "画中人的动作只属于画中人。不要编造已经发现的疑点、约定或记录，全用假设语气。不写夜里、噩梦、焦虑、失眠或任何症状。首要行动已由系统提供，另给一个安全、具体的核实办法。不要在解读里猜测偷窃、隐瞒或教人用牌调查。"
            )
        if f["third_party"]:
            result.append("不可从牌指认第三方的动机或行为，只谈有权查看的凭据和可直接询问的事实。")
        return result
    if f["external"]:
        result.append("主动说明牌看不透别人的心或未来，只谈可以由本人核实的现实条件。")
    result.extend(TOPICS[key][1] for key in brief["topics"])
    if "contact" in brief["topics"]:
        result.append(
            "所有牌都只能谈你能做的一半。禁止给对方添加反应、忙闲、心里话和潜台词。不要保证感情或连接仍在。全篇都不能设想他的动机。"
        )
    if brief["strands"]:
        result.append(
            "总览把" + "、".join(brief["strands"]) + "串成一个两难，给出时间上的取舍，每一件都要回应。"
        )
    if brief["spread"] == "decision":
        result.append("开头交代两条路的对应。按提问中标明的 A、B；未标明才用叙述顺序。")
    return result


def signal(cards, stats):
    """One contrast worth developing, or none. Never infer a void from a tiny sample."""
    n = len(cards)
    if n < 3:
        return ""
    if stats["position_affinity"].count("hostile") >= 2:
        positions = [
            f"看{c['position_cn'].split('·')[-1].strip()}的位置出现了属{ELEMENTS[c['element']]}的{c['name_cn']}"
            for c, affinity in zip(cards, stats["position_affinity"], strict=True)
            if affinity == "hostile"
        ]
        return "，".join(positions[:2]) + "。想做的事和真实的感受也许没赶在一起。"
    if stats["numeric_echoes"]:
        echo = stats["numeric_echoes"][0]
        names = "与".join(cards[i]["name_cn"] for i in echo["card_indices"])
        # The numerical echo is between pips. Never describe it as a subset of the Majors.
        if stats["major"] * 2 > n:
            count = "零一二三四五六七八九十"[stats["major"]]
            return (
                f"{count}张大牌把目光引向长远的事。再看小牌，{names}的数字相同。"
                f"回到日常，{echo['theme']}又在这几处显出怎样的差别？"
            )
        return f"{names}的数字相同。{echo['theme']}这件事，在不同的地方有了不同的面貌。"
    if len(stats["courts"]) >= 3 or (len(stats["courts"]) == 2 and n <= 4):
        gestures = {"Cups": "体会感受", "Swords": "分清事实", "Pentacles": "安排日子", "Wands": "主动试试"}
        group = [cards[i] for i in stats["courts"]]
        names = "、".join(c["name_cn"] for c in group[:3])
        roles = "、".join(dict.fromkeys(gestures[c["suit"]] for c in group[:3]))
        return f"{names}也可以是同一个人。{roles}，哪一种姿态在眼下最难摆出来？"
    if stats["major"] * 2 > n and stats["major"] >= 3:
        return f"这里有{stats['major']}张大牌。一个眼前的选择，也许牵连着你更长久的打算。"
    dominant = stats["dominant"]
    if dominant and stats["elements"][dominant] * 3 >= n * 2:
        count = "零一二三四五六七八九十"[stats["elements"][dominant]]
        return (
            f"这副牌里属{ELEMENTS[dominant]}的有{count}张。"
            + {
                "Earth": "照顾得见的部分很费心，没说出口的需要也值得留个位置。",
                "Fire": "点燃一件事和让它一直烧下去，需要的是两种力气。",
                "Water": "感受来得快，分清哪一种最值得听却要多一点时间。",
                "Air": "越是有许多道理，越值得留心一句能说清的实情。",
            }[dominant]
        )
    if stats["reversed_count"] >= 3 and stats["reversal_density"] >= 0.6:
        return "有几张牌同时倒转。辨一辨，哪里仍受着阻拦，哪里已经有了回旋的余地。"
    return ""


# Optional real-world distinctions. These never inject facts, choose cards, or decide an outcome.
ANGLES = {
    "distance": (
        "刚走开时，会不会先松一口气，等走远了才开始舍不得？",
        "比起追究为什么逃，可以先想象把一次邀约从整周末改成半天。这样还想见吗？"
        "说想慢点以后，对方是听见了，还是反而催得更紧？区别在回应，不在给自己定性。",
    ),
    "contact": (
        "让人拿不准的，是这会儿发去一句话，算不算打扰。回得慢是事实，为什么仍是空白。",
        "主动一次和一直由自己维持联系，分量不同。把不安说出来并不丢人，问过以后仍留得下等一等的空当吗？",
    ),
    "exchange": (
        "新路要付的代价有数字，旧路要付的那笔可能只看得见时间。把内耗算进去，也要记得换工作并非随时能回头。",
        "换工作有回头的成本，少拿的薪水从第一月就算数，新职位能换来什么却还待问。留下也有代价，关键是那份消耗能否在原地改变。",
    ),
    "purchase": (
        "日历能替人证明做了多久，却不能替买家回答值多少钱。先别拿沉默给自己判卷。",
        "半年是你在这件事上花的时间，不是买家试过它的次数。方向和耐心要分开判断。若已有不少人试过都不再来，和真正需要它的那群人还没见过它，是两种不同的零。",
    ),
    "raise": (
        "事情接得越顺手，新增那部分有时越容易被看成原本的分内事。争取一次谈话与承诺批复分开。",
        "要是卡在本轮预算，仍可以问准下次复议日期或谁能确认新增职责。",
    ),
    "rest": (
        "连找回热情也要当作一项差事，未免太累。先还给自己一段不需要有用的时间。",
        "如果真的休息一阵，连向来喜欢的事也不想碰，和只对某一种重复提不起兴致，值得区别对待。",
    ),
    "meeting": (
        "有些会面，人还没见到，话已经在心里过了好几轮。",
        "若遇到催答复，不妨先重复自己听见的要求。确认听懂和答应条件是两件事。",
    ),
    "new_group": (
        "客气不等于规矩已经讲明白。把变化落到三件可观察的事：谁交接、谁拍板、谁来认领成果。",
        "随时间推移，留意一次分歧怎样收尾。若意见最后能变成明确的分工，和每次散会又得重问一遍，是两种不同的信号。",
    ),
    "privacy": (
        "一个念头反复出现，不等于证据多了一份。牌尤其不能指认背叛。",
        "担心合伙人的诚信，和握有不履约的证据，是两件事。若有记录对不上，先核对时间和口径。也可能根本还没有具体疑点。",
    ),
}


def angles(brief):
    if brief["silent"]:
        return ["只留意画面里彼此相照的手势、距离和方向。别替默念的人点明所问何事。"]
    relevant = (
        ["privacy"]
        if brief["frame"]["risks"] and "privacy" in brief["topics"]
        else ([] if brief["frame"]["risks"] else brief["topics"][:2])
    )
    ideas = [angle for topic in relevant if topic in ANGLES for angle in ANGLES[topic]]
    if "家人催婚" in brief["strands"]:
        ideas.append(
            "几件事不必共用一个截止日。家人盼的时间、谋生要守的时间、给自己试一件事的时间，可以各有安排。"
        )
    return ideas


def meeting_opening(question):
    """Keep the reminder for the card and the opening line for the visitor."""
    if re.search("头大|难缠|紧张|有点怕|心烦|发怵|不好对付", question):
        return "还没见到人，这一面就有点难了。"
    return "见面之前，送你一句话。"


# These are distinctions a reader might explore, not facts about a particular visitor.
# Select by language in the question and the role of a position, never by fixture or draw.
LIFE = {
    "exchange": {
        "你": "如果两份工作的薪水恰好相同，还会犹豫的是哪一件事？",
        "A 之路": "一条新路能卸掉旧负担，也可能把几个人的职责压在一人肩上。先辨名字变了还是日子真能变。",
        "B 之路": "熟悉的人和流程省下了哪些力气？若换个组或换种分工，这份工作的消耗还剩多少？",
        "劝诫": "若薪水减少，差额从第一月就算数。若有股权，要等多久才兑现，职责扩大能否自己拍板，手里的积蓄又够等几个月？",
        "课题": "空头许诺先按零算。哪怕最好的部分没发生，哪一种代价还在能承受的范围内？",
    },
    "purchase": {
        "过去": "一个人说起自己的麻烦时，是已经想尽办法也没解决，还是不解决也不碍事？后一种困扰虽真切，也未必值得花钱。",
        "现在": "从没看到，看到后不需要，还是愿意买却停在支付前？同样的零收入分别指向三种难处。",
        "未来": "若拿走耗时最多的那部分，别人愿意付的钱会随之减少吗？若不会，过去花在那里的时间便无须继续左右下一步。",
    },
    "contact": {
        "你": "如果问过之后仍得等上一阵，你还想把这句关心送出去吗？这个区别能帮你知道自己想要什么。",
        "对方": "若想知道联系会否继续，得看下一次实在的行动。此前的速度不能替此刻的他作答。",
        "连结": "一次聊得很顺之后，谁会再把话头接起来？愿意重开话题，和礼貌回一句，分量不同。",
        "卡点": "如果发了含糊的试探，等来的也许仍是要猜的回答。即使回得很快，原来的问题也还在。",
        "劝诫": "在意可以承认，理由留给他讲。只提一个能回答的问题，省掉那句先说自己太黏的道歉。",
        "走向": "两个人未必需要同一刻有空。能不能商量出彼此都舒服的来往，比恢复原来的频率更要紧。",
    },
    "distance": {
        "面具": "把别人的喜好照顾周全，和让人知道自己喜欢怎么相处，哪一件更容易？",
        "阴影": "想拒绝的也许只是一项安排，不必把整段关系都推远才能保住那个小小的「不」。",
        "旧伤": "如果已经让人知道哪里不舒服，却仍被催着走近，往后退也可以是很清楚的判断。",
        "整合": "当你知道随时能停，心里还有没有一点想留下的好奇？即使答案是没有，也值得尊重。",
    },
    "rest": {
        "火 · 意志": "有些时候，连选一件喜欢的事都费劲。可以先让这块地方空着，连恢复热情也不用排上日程。",
        "水 · 情感": "消息到达只要一瞬，喜欢还是厌倦，未必当场就能知道。可以晚些再给感受取名字。",
        "风 · 心智": "暂时没有兴致，和从今往后什么都不喜欢，隔得很远。后一个结论可以先放一放。",
        "土 · 物质": "够用的钱若能换回一段不必有产出的时间，这份安稳就有了一种新的用处。",
    },
    "new_group": {
        "过去": "以前管用的本事，到了新地方，可能只差一个让别人知道该在何时来找你的机会。",
        "现在": "看一次分歧怎样收尾。争得激烈却能定下分工，和表面客气、散场后又得重来，意味很不同。",
        "隐秘": "客气之外尚未说清的规矩，不必先当成人情暗流。一次意见被搁置，也许只因找错了场合。",
        "自我": "可以把自己的判断说清，也留一句在怎样的条件下肯改主意。这比急着选边更能让人知道如何与你合作。",
        "环境": "若连小改动也要层层过问，未必是权限太大。也可能责任落到谁头上没说清，才要件件攥紧。",
        "希冀与惧": "也许盼望早些被看见，又怕刚露头就得接下还没摸清的责任。被认可和马上扛下更多是两回事。",
        "结果": "过了这段时间，若职责、发言权和成果归属逐渐对得上，客气才真的变成了可靠的合作。",
    },
    "privacy": {
        "过去": "担忧反复出现，也仍然只有一份。若有亲眼见到的事，从那一点开始，后面推想的暂时不算进来。",
        "现在": "有一处没说清，和有人刻意瞒着，是两件事。试探还会让人多猜一层，牌本身不能替任何人定性。",
        "未来": "往后若多一条独立的记录，判断也可以跟着变。资料仍不足时，保留未知比选一个故事更可靠。",
    },
}


def life_angle(card, brief):
    """Find a real friction for this position, without assuming a particular card or question."""
    if brief["silent"]:
        return ""
    position = card["position_cn"]
    if brief["frame"]["risks"]:
        return LIFE["privacy"].get(position, "") if "privacy" in brief["topics"] else ""
    for topic in brief["topics"]:
        if position in LIFE.get(topic, {}):
            return LIFE[topic][position]
    if brief["strands"]:
        first, *other = brief["strands"]
        last = other[-1]
        angles = {
            "现状": f"把{first}当成{last}的前提，会不会让原本能动的一小处也跟着停下？",
            "挑战": "若撤掉一个期限，哪些困难仍然在，哪些其实可以晚一点？",
            "近过去": "、".join(brief["strands"]) + "各有各的时间，声音响的不一定最迫切。",
            "目标": "一个平常的星期里，想为自己留下怎样的一天？这比先定一个宏大的结果更接近日子本身。",
            "希冀与惧": f"也许盼着{last}带来新路，又怕一旦认真试过，连原有的指望也落空。",
        }
        if "家人催婚" in brief["strands"]:
            angles["环境"] = (
                "家人盼的也许是安稳，结婚的时间却仍由当事人决定。关心可以收下，日子不必当场定。"
            )
        if "副业" in brief["strands"]:
            angles["结局"] = (
                "有人愿意再用一次、指出一处不合用的地方，或者付一点钱，都比一句「挺好」更接近真正的转机。"
            )
            if "工作" in brief["strands"]:
                angles["根基"] = (
                    "工作里做惯的一件小事，换个地方是否也有人真正需要？副业的起点不一定得是全新的本领。"
                )
                angles["近未来"] = (
                    "不必等副业赚钱才算有进展。能不能保住正职的收入，又给一次小尝试留出固定的位置？"
                )
        return angles.get(position, "")
    return ""


# Assign a different job to the spoken conclusion, the practical step and the
# parting line. The underlying question is never matched against a test fixture.
# They describe a distinction, not the sitter's circumstances or an answer.
FOCUS = {
    "exchange": (
        "换工作有回不去的代价。什么条件一旦谈不拢，就先不动？",
        "把新工作的到手收入扣去每月固定开支，再算万一需要重新找工作，存款能留多久。",
        "一份工作换走的，也包括最普通的一个晚上。",
    ),
    "raise": (
        "分开谈的时机和批准的时机。",
        "「下个月方便约个时间，聊聊我新接的几项职责和相应的薪资调整吗？」",
        "开口的那一天，不必也是拿到答复的那一天。",
    ),
    "purchase": (
        "值得急的是弄清买家在哪一步离开。没有付费证据以前，先别急着推倒重做或继续加功能。",
        "找一位正有这份需要的人，直接问「按现在的标价，你今天愿意付钱买吗？」听完理由，先别急着说服。",
        "一声具体的「不买」，也能省下不少白费的力气。",
    ),
    "contact": (
        "把主动关心一次与追着讨答案分开。慢下来的原因，牌看不透，只有对方能说。",
        "「最近好像聊得少了点。等你方便，想听听你这阵子过得怎么样。」",
        "等回音的这段时间，也是你自己的。",
    ),
    "distance": (
        "别用一个贬义词给自己定性。退得太快和不想继续，值得分开看。",
        "试着说一句「我想慢一点。今天先到这儿，过两天我再联系你，好吗？」",
        "能自在地说慢一点，才有真想走近的那一步。",
    ),
    "rest": (
        "不把疲倦归结为意志力不足，也别把恢复热情变成另一份差事。",
        "先留出实在的休息和睡眠。若一直如此、影响日常，可以跟信任的人或医生谈谈。不安排计划。",
        "一段没有用处的时间，也可以是好日子。",
    ),
    "meeting": (
        "心里清楚什么不能让，先听对方说。",
        "「今天这件事，您最希望先谈清哪一处？」",
        "一场会面，不必当场就有答案。",
    ),
    "new_group": (
        "在所问时间里，从起初观察，到一次意见分歧，再到权责与成果归属。什么变化才算站稳？",
        "看下一次大家意见不一样时，谁负责作决定，事后会不会又有人把它推翻。",
        "站稳脚跟，未必要先站到谁那一边。",
    ),
    "privacy": (
        "牌不能证实背叛。暂时不知道可以保持未知，核对记录也要尊重权限。",
        "等照顾好自己，挑一件有权核对的事问「我想确认一下，当时我们怎么约定的，方便一起翻翻原来的记录吗？」",
        "疑问先留作疑问，无须赶着替谁定罪。",
    ),
}


def throughline(brief, field):
    if brief["silent"]:
        return ""
    topics = brief["topics"]
    if brief["frame"]["risks"]:
        topics = ["privacy"] if "privacy" in topics else []
    if brief["strands"] and not topics and not brief["frame"]["risks"]:
        return {
            "synthesis": "分清哪些要保住，哪些需要另约时间，哪些只值得先试一小步。",
            "action_anchors": "只给一件可以在下一周做、不影响原有日子的具体小事。",
            "closing": "别人的日历，翻不到你该在哪一天过怎样的生活。",
        }.get(field, "")
    index = {"synthesis": 0, "action_anchors": 1, "closing": 2}.get(field)
    if index is not None:
        return next((FOCUS[topic][index] for topic in topics if topic in FOCUS), "")
    return ""


def counterexample(brief, group):
    """What observation would overturn a plausible first impression of this link?"""
    if brief["silent"]:
        return ""
    topics = brief["topics"]
    positions = {c["position_cn"] for c in group}
    if "privacy" in topics:
        return "两条消息若出自同一处，就不能算两份证据。即便记录有出入，也要先核对日期和双方对约定的理解。"
    if brief["frame"]["risks"]:
        return ""
    if "distance" in topics:
        if "面具" in positions:
            return "倘若只做被照顾的一方，暂时不用替别人安排什么，还想留下来吗？也许想卸下的是一份差事。"
        return (
            "想象对方平静地接受了你的「不」。如果这样仍不想走近，这个不愿意本身就足够，不必把它解释成胆怯。"
        )
    if "new_group" in topics:
        if "隐秘" in positions:
            return "一次改口也许只是少了资料。若同一条规则换个人就变了，才值得多问一句它适用于谁。"
        return "若能当面请你判断，事后却不许你改动方案，别人听你的意见和给你决定权，仍差了一步。"
    if "rest" in topics:
        if "火 · 意志" in positions:
            return (
                "若听见邀约时毫无兴致，过几天却又好奇，也许只是不想立刻答应什么。若依旧不想，拒绝也可以。"
            )
        return "若有空时仍想着「应该拿它来做点事」，日程虽空下来，人可能还没休息。"
    if "purchase" in topics:
        return "用得最勤的人未必能决定花这笔钱。若使用者很满意，付款却卡在另一个人那里，急着改产品可能改错了地方。"
    if "contact" in topics:
        if "连结" in positions:
            return "慢半天的回复里若有明确的改约，和立刻回了个表情就没下文，能接上话的反倒可能是前者。"
        return "如果聊着很愉快，但每次停下后都只能由一方重新开口，谈得投机和愿意共同维持来往就得分开看。"
    if "exchange" in topics:
        if {"A 之路", "B 之路"} <= positions:
            return (
                "把两条路都放在一个最普通的星期里，谁能决定几点收工？若都没法停手，换地方未必能换回时间。"
            )
        return "口头谈好的条件若换了负责人还能算数吗？能否写进双方认可的约定，会改变它今天的分量。"
    if brief["strands"]:
        if "挑战" in positions:
            return "假如不用在某个年龄以前交卷，仍旧迫切的那件事，才该优先占去接下来几个月。"
        if "根基" in positions and "副业" in brief["strands"]:
            return (
                "熟人愿意捧场，和有人用过一次又主动回来，是两种消息。回来的那个人更能帮你辨明该往哪边使劲。"
            )
        if "环境" in positions and "家人催婚" in brief["strands"]:
            return "如果家人一年都不再提婚事，你自己还想不想认真认识一个人？那个答案不用说给家人听。"
    return ""


def conversation_point(brief, card):
    """Choose the human half of the metaphor by position, independent of the face."""
    if brief["silent"] or brief["frame"]["risks"]:
        return ""
    position = card["position_cn"]
    if brief["strands"]:
        first, *other = brief["strands"]
        last = other[-1]
        if position == "希冀与惧":
            return f"也许盼着{last}有个开头，又怕一试就知道它走不通。"
        return {
            "现状": f"哪怕{first}暂时动不了，{last}也能另起一笔。",
            "挑战": "几件事非要在同一天解决吗？",
            "根基": "有时换个用处就好，未必要从头学。",
            "近过去": "前阵子，哪一头的声音都不小。",
            "目标": "日子得过得下去，心里也得有件盼头。",
            "近未来": "有些事晚些再答，才知道自己想怎样。",
            "自我": "谁的声音都听得见时，还有没有空听自己？",
            "环境": "家人的心意可以收下，日子不必让人替你定。" if "家人催婚" in brief["strands"] else "",
            "结局": "有人肯把看法说得更具体，才有下一步可谈。",
        }.get(position, "")
    for topic in brief["topics"]:
        if point := SPOKEN_TENSIONS.get(topic, {}).get(position):
            return point
    return ""


SPOKEN_TENSIONS = {
    "exchange": {
        "你": "迟迟定不下来，光维持两边的平衡也很累。",
        "A 之路": "换个去处，真能换一种日子吗？",
        "B 之路": "熟悉的日子里，也许有一小块值得留下。",
        "劝诫": "算薪水也别漏算，谁能决定接哪一份活。",
        "课题": "若一笔承诺没有兑现，剩下的东西还值不值？",
    },
    "contact": {
        "你": "一句想念，不一定非要绕个弯子才说得出口。",
        "连结": "一句话能由你发出去，下一句得留给对方。",
        "卡点": "若只说「没事」，最想问的也许反倒落下了。",
        "劝诫": "把想问的说清，声音还可以很轻。",
        "走向": "能长久的来往，容得下两个人不同的快慢。",
    },
    "distance": {
        "面具": "如果总顾着让人自在，自己那份自在呢？",
        "阴影": "想缓一缓，不一定非要跑到很远才行。",
        "旧伤": "人离得近，和真能说出难处，还差着一步。",
        "整合": "想往回缩的时候，先容那份心情待一会儿。",
    },
    "new_group": {
        "过去": "原来会做的事，换个地方也要有人看见。",
        "现在": "意见碰一碰，反倒看得清谁在听。",
        "隐秘": "刚来还没看清的地方，暂时别用猜的填满。",
        "自我": "可以把道理讲明白，不急着选边。",
        "环境": "小事若也得请示，或许是该谁负责还没说清。",
        "希冀与惧": "也许盼着做的事有人看见，又怕刚来就站得太前。",
        "结果": "过一阵，看是谁担责任，又是谁做决定。",
    },
    "purchase": {
        "过去": "想做的念头从自己这里来，买的理由得去别处找。",
        "现在": "做了多久，你知道。买家等的却未必是时间。",
        "未来": "下一回，能不能只带最有用的那一件去见买家？",
    },
    "rest": {
        "火 · 意志": "连重新喜欢什么，都不用赶在今天。",
        "水 · 情感": "什么都能催，唯独喜欢这件事催不来。",
        "风 · 心智": "「今天不想」还不用写成「往后都不会喜欢」。",
        "土 · 物质": "有一份安稳，也就有了停下来歇歇的余地。",
    },
}


def shared_judgment(brief, link, group):
    """Dialogue between roles. Keep the written counterexample for the folio."""
    if brief["silent"]:
        return ""
    seen = {c["position_cn"] for c in group}
    topics = brief["topics"]
    if "privacy" in topics:
        return "同一件事，反复想和换个角度猜，都不会让证据多一条。画里的动作不能当成真人的证词。"
    if brief["frame"]["risks"]:
        return ""
    if "distance" in topics:
        if "面具" in seen:
            return "照顾别人和等人来照顾，最不一样的地方，也许是后者得先让人看见自己的为难。"
        return "靠近却不被拉着走，要有说停的自由。人有了转身的余地，才分得清什么时候真心想留下。"
    if "contact" in topics:
        if "连结" in seen:
            return "问候只等一句近况，试探却得从每个字里找答案。两个人一来一往，用的力气就差在这里。"
        return "勇气和分寸可以在同一句话里。勇气用来开口，分寸用来等对方把自己的那一半说完。"
    if "purchase" in topics:
        return "做东西的日子按月算，买家决定要不要它也许只花一瞬。那个瞬间，他能不能看见对自己的用处？"
    if "rest" in topics:
        if "火 · 意志" in seen:
            return "外面递过来的东西越快，越容易错过心里那一点迟疑。想慢一点和真的不喜欢，还要分开听。"
        return "钱能替日子托底，却没法替人回答喜欢什么。原来最有用的那份本事，在这里可以歇一歇。"
    if "new_group" in topics:
        if "隐秘" in seen:
            return "一条规矩没说透，和规矩本身还没定，表面看着一样。前者可以请教，后者得等一次真正的决定。"
        return "能把理由说清，和真正能拍板，有时坐在一张桌子两头。把这两处认清，客气话才不容易听岔。"
    if "exchange" in topics:
        if link["kind"] == "choice_fork":
            return "换工作能卸下什么，留下能保住什么，都得再问一句，明年还愿意为它付今天这个价吗？"
        if link["evidence"].endswith("天平"):
            return "两把天平最值得看的是谁在拿。开条件的人可以给你定价，值不值得，得把秤接回自己手里。"
    if brief["strands"]:
        if "挑战" in seen:
            return "也许先该松开的，是非把几件事一同办妥的要求。放掉一个刻度，眼前就多了一种走法。"
        if "根基" in seen:
            return "会做一件事、想一直做下去、有人正好用得上，三处叠起来的那一小块，值得多留一点时间。"
        if "环境" in seen:
            return "自己的想法得在安静里听，身边人的惦记却常常很响。声音大的一头，不一定排在前面。"
    return ""
