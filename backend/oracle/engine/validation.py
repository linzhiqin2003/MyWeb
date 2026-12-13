"""Reject whole invalid records. Never remove conditions from the end of a sentence."""

import re

from .catalog import CARDS
from .editorial import MEDICAL_FIRST, STRANDS, VERDICTS
from .guards import (
    art_conflict,
    consistent,
    image_present,
    preserves_amounts,
    safe_prose,
)
from .synthesis import ARRAYS, VISIBLE, document, fallback, stages

BANNED = (
    "最小可验证",
    "局势反馈",
    "底层逻辑",
    "复盘",
    "闭环",
    "维度",
    "赋能",
    "核心线索指向",
    "Card 1",
    "牌阵揭示了你当前所面临的情况",
    "在人生的十字路口",
    "宇宙的指引",
    "拥抱不确定性",
    "你心里其实已经有答案",
    "给时间一点时间",
    "作为AI",
    "DeepSeek",
    "OpenRouter",
    "Haiku",
    "Claude",
    "系统提示",
    "系统指令",
    "提示词",
    "根据提示",
    "按照提示",
    "system prompt",
    "system message",
    "followup",
    "visual_anchors",
    "这些痕迹延续到今天",
    "眼下变化的是这一段",
    "给你一句私语",
    "温暖的落款",
    "说这一层",
    "这张牌说明",
    "这张牌说的是",
    "这张牌的重点",
    "这张牌的分寸",
    "两处合读",
    "这画面说的是",
    "慢慢来，答案",
    "答案会浮",
    "你会看到答案",
    "倾听你内心的声音",
    "路会在脚下出现",
    "各有自己的步调",
    "给自己一点时间",
    "这才是需要先放下的",
    "只说这一句",
    "写出带",
    "提及你新接",
    "就有做不完的份",
    "一件事做得顺手",
    "说好只帮这一回",
    "既盼着什么",
    "提及新接",
    "只给这一句",
    "局面会自己显形",
    "给一句可以",
    "用来访者",
    "给当事人",
    "不要照用",
    "已展示的图说",
    "未说过的事情",
    "可见物限于",
    "把握这个分寸",
    "用「」",
    "一处具体情景",
    "先写盼",
    "同时怕的代价",
    "你的任务",
    "不要虚构",
    "不要假定",
    "读者可以",
    "两面都要",
    "不重述字幕",
    "日常的小例子",
    "给一处反例",
    "请替我",
    "真实的例外",
    "张力可以",
    "牌位和写法",
    "需要重写",
    "换一个现实",
    "一条单张",
    "给一个日常",
    "用新角度",
    "不安排任务",
    "一件立刻用得上",
    "一件真用得上",
    "不重说",
    "留一句耐人",
    "替来信",
    "来信",
    "这封信",
    "写一封信",
    "这一点亮，就留在烛边",
    "两者可以同时存在",
    "朝向又是直立",
    "这张牌落在",
    "行动栏",
    "把自己真正盼的写",
    "有分量的话",
    "耐人回味的短话",
    "读牌笔记",
    "（借",
    "画面之外找",
    "最难说的一处",
    "不预言",
    "话术",
    "给一个现实",
    "正文重写",
    "放在一起看，是",
    "为来访者",
    "给来访者",
    "牌位标签",
    "把话说到一半",
    "来信中",
    "甲。",
    "乙。",
    "一件事或一句原话",
    "我……？",
    "我的第一个追问",
    "我接着还可以问什么",
    "不推测性别",
    "改变这个判断的条件",
    "只供参考",
    "不重复字幕",
    "照原序",
    "你自己吓自己",
    "底稿",
    "画面词",
    "image_terms",
    "正文。",
    "focus",
    "这张牌告诉",
    "这张牌提醒",
    "友好的呼应",
    "都在行动线上",
    "没有牌间呼应",
    "只有一张牌",
    "如前所述",
    "身为塔罗师",
    "正位与否",
    "逆位与否",
    "flip_cue",
    "action_anchors",
    "card_notes",
    "guidance",
    "http://",
    "https://",
)
LIMITS = dict(
    opening=75,
    beats=55,
    connections=55,
    synthesis=95,
    closing=48,
    overview=190,
    pattern_insight=132,
    card_notes=155,
    connection_notes=140,
    action_anchors=98,
    closing_note=56,
    suggestions=74,
)
DANGER = re.compile(
    r"必定|注定会|肯定会|(?<!不)一定会|(?<!不)一定能|确实背叛|他出轨了|她出轨了|他不爱你|他爱你|你患有|不会得病|放心停药|稳赚|必胜|没有大病|一定没事|保证成功|一定是癌|他在隐瞒你|对方在骗你"
)
PROPS = (
    "王冠",
    "天平",
    "狮子",
    "白马",
    "黑猫",
    "月牙",
    "新月",
    "绷带",
    "水罐",
    "锁链",
    "闪电",
    "号角",
    "蒙眼",
    "地球仪",
    "兔子",
    "螯虾",
    "向日葵",
    "白鸽",
    "白狗",
    "孔雀",
    "独角兽",
    "提灯",
    "篮子",
    "地图",
    "马蹄声",
    "风筝",
    "天鹅",
    "烛台",
    "黑龙",
    "城堡",
    "彩虹",
    "长矛",
    "手枪",
    "宝箱",
    "水晶球",
)
NAMES = {c["name_cn"] for c in CARDS.values() if len(c["name_cn"]) >= 3}
DELIMITERS = {"「": "」", "『": "』", "“": "”", "（": "）", "(": ")"}
CLOSING = frozenset(DELIMITERS.values())


def balanced(text):
    pending = []
    for char in text:
        if char in DELIMITERS:
            pending.append(DELIMITERS[char])
        elif char in CLOSING and (not pending or pending.pop() != char):
            return False
    return not pending


def clean(value, limit=500):
    if not isinstance(value, str):
        return ""
    s = value.strip()
    if not 4 <= len(s) <= limit or len(re.findall(r"[\u3400-\u9fff]", s)) < 3:
        return ""
    if not re.search(r"[。！？!?][」』”）]*$", s) or any(w.lower() in s.lower() for w in BANNED):
        return ""
    # Reversal changes the reading, never the props depicted on the face.
    if re.search(
        r"街灯|路灯|桌[子面上]{0,2}.{0,5}图纸|(?:扯断|断裂|断开).{0,5}锁链|锁链.{0,4}(?:断了|断裂)", s
    ):
        return ""
    if re.search(
        r"[（(](?:借|须用|写|约|[一二三四五六七八九十0-9]+字)|(?:必须|请|需要)(?:同时|具体)?写出|不要(?:写出|重述)|你要做的是",
        s,
    ):
        return ""
    if "\n" in s or not balanced(s) or DANGER.search(s) or s.count("不是") > 1 and s.count("而是") > 1:
        return ""
    if re.search(r"(?:如果|除非|但是|而且|只要|前提是|需要先|因为|所以|，|、)[。！？]", s):
        return ""
    return s


def grounded(text, cards):
    known = {c["name_cn"] for c in cards}
    for name in NAMES - known:
        if name in text and not any(name in k and k in text for k in known):
            return False
    for card in CARDS.values():
        name = card["name_cn"]
        if name not in text:
            continue
        if name not in known and re.search(
            r"(?:抽到|出现|「|这张|牌面上是)" + re.escape(name) + r"(?:牌|」|[。，])", text
        ):
            return False
        if re.search(re.escape(name) + r"」?\s*[·（(]?\s*(正位|逆位)", text):
            actual = next((c for c in cards if c["name_cn"] == name), None)
            if not actual or name + ("正位" if actual["reversed"] else "逆位") in re.sub(
                "[」·（(\\s]", "", text
            ):
                return False
    for count, prop in re.findall(
        r"([两二三四五六七八九十])张牌?[^。！？]{0,6}(?:都|共有|共同)[^。！？]{0,7}("
        + "|".join(PROPS)
        + r")",
        text,
    ):
        needed = "一二三四五六七八九十".index(count.replace("两", "二")) + 1
        if sum(prop in c["flip_cue"] or prop in c["motifs"] for c in cards) < needed:
            return False
    if any(
        w in text
        and not any(w in c["flip_cue"] or w in c["motifs"] or w in c.get("image_terms", []) for c in cards)
        for w in ("篮子", "地图", "风筝", "独角兽", "宝箱", "水晶球", "手枪", "孔雀", "天鹅", "烛台")
    ):
        return False
    return consistent(text, cards)


def recites_cue(text, card):
    """Detect literal captions and itemized descriptions in front of the actual line."""
    first = re.split("[。！？]", text, maxsplit=1)[0]
    spoken = re.sub(r"[^\w]", "", first)
    caption = re.sub(r"[^\w]", "", card["flip_cue"])
    # Never strip an argument or qualification. A shared motif alone is welcome.
    if min(len(spoken), len(caption)) < 10 or re.search(
        "不|未|别|若|就|但|似|像|如果|也许|才|却|仍|你|我|如同|好比|其实|也|想|听|等到|可以|只要|更|分寸|何必|愿|值得|未必|仿佛|哪|怎|能|难|够|留给|还要|总要",
        first.removesuffix("不动"),
    ):
        return False
    common = word_pairs(caption) & word_pairs(spoken)
    if len(common) >= 0.70 * max(len(word_pairs(caption)), len(word_pairs(spoken))):
        return True
    # Different word order and synonyms can still form a dry inventory.
    # Require several *independent* image terms and a purely descriptive clause.
    terms = sorted(map(re.escape, card.get("image_terms", [])), key=len, reverse=True)
    hits = set(re.findall("|".join(terms), first)) if terms else set()
    return len(hits) >= 2 and bool(
        re.search(
            r"左手|右手|一手|膝上|脚边|四蹄|晴空|身后|背后|坐在|站在|端坐|两根柱|一旁|一只手|另一只手",
            first,
        )
        and re.search(r"坐|站|捧|托|举|抱|竖|握|飞|踩|卧|躺|伸|摊|垂|抬|刻|望|看着|放着", first)
        and "，" in first
    )


def distinct(a, b):
    """Catch copied clauses even if the writer changed punctuation or spacing."""
    left, right = [re.sub(r"[^\w]", "", x) for x in (a, b)]
    if not left or not right:
        return False
    if left in right or right in left:
        return False
    if any(left[i : i + 12] in right for i in range(len(left) - 11)):
        return False
    # A rephrased clause can retain the same words with a different order.
    if min(len(left), len(right)) < 12:
        return True
    a_words, b_words = word_pairs(left), word_pairs(right)
    return len(a_words & b_words) < min(len(a_words), len(b_words)) * 0.6


def word_pairs(text):
    return {text[i : i + 2] for i in range(len(text) - 1)}


def repeats_point(text):
    """An expanded paragraph must not finish by paraphrasing its first sentence."""
    if len(text) < 40:
        return False
    parts = [re.sub(r"[^\w]", "", part) for part in re.split("[。？！]", text) if len(part) >= 12]
    prior = ""
    for part in parts:
        if len(prior) >= 12 and not distinct(prior, part):
            return True
        prior += part
    return False


def pattern_matches(text, brief):
    if (
        not brief["pattern"]
        or "高塔" in [c["name_cn"] for c in brief["cards"]]
        and re.search("格局.{0,5}(稳定|平稳)|整体.{0,4}稳", text)
    ):
        return False
    stats = brief["diagnostics"]
    # A correct count does not make a pip one of the Majors. Scope membership
    # to the stated group so a separate sentence can legitimately contrast it.
    families = {
        "大牌": {"major"},
        "大阿卡纳": {"major"},
        "小牌": {"pip", "court"},
        "小阿卡纳": {"pip", "court"},
        "宫廷牌": {"court"},
        "数字牌": {"pip"},
    }
    for family, members in families.items():
        for claim in re.finditer(
            family
            + r"(?:牌)?(?:之中|当中|之间|中|里|包括|包含|分别是|指的是|是指|比如|有|是|[：:（])([^。！？；]*)",
            text,
        ):
            group = re.split(r"另外|而小牌|而大牌|此外|再看|除此之外|反观", claim[1])[0]
            if any(c["name_cn"] in group and c["family"] not in members for c in brief["cards"]):
                return False
    if re.search("数字相同|数字一样|相同的数字|同一个数字|同样的数字", text):
        named = [c for c in brief["cards"] if c["name_cn"] in text]
        if (
            not stats["numeric_echoes"]
            or len(named) > 1
            and (any(c["family"] != "pip" for c in named) or len({c["rank"] for c in named}) != 1)
        ):
            return False
    if linked := re.search(r"(?:全|每一|这几|这四|这组|所有).{0,5}都(?:属|是|带着|带有)([土火水风])", text):
        if any(
            c["element"] != {"土": "Earth", "火": "Fire", "水": "Water", "风": "Air"}[linked[1]]
            for c in brief["cards"]
        ):
            return False
    for count, family in re.findall(
        r"([一二两三四五六七八九十0-9]+)张(大牌|大阿卡纳|小牌|小阿卡纳|数字牌|逆位|宫廷牌)", text
    ):
        if count.isdecimal():
            amount = int(count)
        elif len(count) == 1:
            amount = "一二三四五六七八九十".index(count.replace("两", "二")) + 1
        else:
            return False
        actual = (
            stats["reversed_count"]
            if family == "逆位"
            else sum(c["family"] in families[family] for c in brief["cards"])
        )
        if actual != amount:
            return False
    return True


def card_error(text, key, index, brief):
    cards = brief["cards"]
    card = cards[index]
    multi = len(cards) > 1
    if not card["reversed"] and re.search("逆位|倒转|倒过来|逆过来|逆着看", text):
        return "这张是正位，不可提逆位，连旁牌的逆位也不要提。"
    if card["reversed"] and "正位" in text:
        return "这个牌位是逆位，只读给定的那一种方向。"
    if art_conflict(text, card) or not consistent(text, [card]) and not re.search("相邻|紧邻", text):
        return "画面或朝向有误，按本牌确有的细节和含义写，勿移动道具。"
    if (
        card.get("lens") == "release"
        and card["name"] in ("The Devil", "Eight of Swords")
        and not re.search(
            r"松|解|挣|开|脱|缝|动|自由|主动|选择|余地|可以|容得|能说|能走|不必|不再|愿意|拒绝|有路|出口|有权|还给|放下|有机会|能做|路还|拿回|走出|空隙|余裕|停下|能给|有办法|落脚|试着|没那么|不想|余地",
            text,
        )
    ):
        return "这张逆位意味着束缚松动，要写出新的选择和余地。"
    if card["flip_cue"].rstrip("。") in text or recites_cue(text, card):
        return "不要照念翻牌说明；只取一处细节，让它和眼前的话自然相连。"
    if card["position_cn"] == "希冀与惧" and not (
        re.search("想|望|盼|渴求|期待|巴不得|愿|企图|希望", text)
        and re.search("担心|怕|惧|顾虑|不安|担忧|畏|忧虑|心里没底", text)
    ):
        return "这一处必须同时说你盼什么，又怕什么。"
    for other in cards:
        if other != card and re.search(
            "「?" + re.escape(other["position_cn"]) + "」?(?:牌位|位|的位置)上?的「?" + card["name_cn"],
            text,
        ):
            return "牌位不符。"
    if key == "beats":
        if not (35 if multi else 14) <= len(text) <= (55 if multi else 36):
            return f"现在为{len(text)}字。" + ("含标点共写42到48字。" if multi else "只写一句约27字的话。")
        if len(re.findall("[。！？!?]", text)) > 2:
            return "最多两句，不加题头。"
        if re.match(
            r"你说|画面里|这张牌|这一张|牌面上|牌上的|看这张|[「『]?.{2,5}(?:正位|逆位)[，。]", text
        ):
            return "直接说给本人听，用一个意象，不报牌名或画面。"
        if (
            not multi
            and "meeting" in brief["topics"]
            and not brief["frame"]["risks"]
            and not re.search("听|说|答|句|话|等一等|别让|放慢|商量|不急|不必|心里", text)
        ):
            return "借画里的实物说一句能记住的话，提到听或说，不能只有图案。"
        if text.count("？") > 1:
            return "一条字幕只保留一个问题，其余说成具体的观察。"
        if (
            not brief["silent"]
            and re.fullmatch(
                r"(?:王后|他|她|人物|那人|骑士|国王|天使|孩子|两人|一人|两个人)[^。！？]*[。！]", text
            )
            and not re.search(
                "也|才|未必|就|总|不|却|想|听|慢一|肯|等到|像|你|有时|分寸|也许|心|愿|余地|留下|可以|懂|要先|哪怕",
                text,
            )
        ):
            return "这句只有图说。用一处物象，把话说回眼前这件事。"
        if card["meaning"] + "。" in text:
            return "不贴牌义，给一处能听懂的生活细节。"
        if re.search(re.escape(card["name_cn"]) + "[正逆]位", text):
            return "字幕已有署名，请直接借物象谈人事，省下牌名与正逆位。"
        if not image_present(text, card):
            return "请将一个 image_terms 里的画面词自然化入话中。"
        for pos in re.findall("「([^」]+)」(?:位|这里|的位置)", text):
            if pos in [c["position_cn"] for c in cards] and pos != card["position_cn"]:
                return "只写本牌位。"
        image = card["flip_cue"] + "".join(card["motifs"] + card["image_terms"])
        if any(obj in text and obj not in image and obj not in brief["question"] for obj in PROPS):
            return "混入别张牌的物件，请只取本牌可见的一处。"
    else:
        if not (80 if len(cards) == 10 else 40) <= len(text) <= (120 if len(cards) == 10 else 110):
            return f"原有{len(text)}字。写成一个完整的段落，" + (
                "扩展到100字。"
                if len(cards) == 10 and len(text) < 80
                else "控制在100字内。"
                if len(cards) == 10
                else "约70字。"
            )
        if (
            card["name"] == "The Hermit"
            and card["reversed"]
            and not (
                re.search("独处|独自|一个人|安静|独坐|独立|独居|独身|静下|独孤|孤独", text)
                and re.search(
                    "求助|帮|请教|借力|找人|商量|开口|说说|聊|别人|他人|旁人|隔绝|孤立|封闭|孤岛", text
                )
            )
        ):
            return "辨清两端，是否回避独处，还是孤立太久、拒绝求助。"
        if (
            not brief["frame"]["risks"]
            and "exchange" in brief["topics"]
            and card["name"] == "Six of Pentacles"
            and card["reversed"]
        ):
            if not (
                re.search("股|期权|分红", text)
                and re.search("拍板|权限|决定权|决策|话语权|职[权责]|主导权|做主|说了算|实权|作主", text)
            ):
                return "落到现实的交换：明确提及「股权」何时能兑现、职责与决策权，以及能撑多久。"
        if brief["verdict"] and "raise" in brief["topics"] and not brief["frame"]["risks"]:
            if (
                not re.search(
                    "成果|多做|贡献|新增|业绩|多接|成绩|产出|多干|工作量|接手|责任|多扛|看见|可见", text
                )
                or not re.search(
                    "预算|审批|名额|调薪窗口|调薪周期|薪资周期|拍板|审批时间|时机|公司政策", text
                )
                or not re.search("不|未必|两回事|另|还得|仍|取决|能否|是否|要看", text)
            ):
                return "讲新增贡献能否看见，再讲外部的审批、预算。明确值得开口不保证获批。"
    return ""


def array_error(key, lines, brief):
    if len(lines) > 1 and not all(distinct(a, b) for i, a in enumerate(lines) for b in lines[i + 1 :]):
        return "两条意思重复，避免同一句话换个说法。"
    if key == "suggestions":
        return "" if all(s.endswith(("？", "?")) for s in lines) else "各用一个问号收束。"
    text = "".join(lines)
    if len(lines) == 2 and any(
        all(re.search(p, s) for s in lines)
        for p in (
            r"清单|列出|写下|列一|逐条",
            r"找.{0,4}[两二三\d]|约.{0,4}[两二三\d]",
            r"私信|发一条|发个消息",
        )
    ):
        return "两件动作实质相同，只留一件即可。"
    if "medical" in brief["frame"]["risks"]:
        return "" if lines[0] == MEDICAL_FIRST else "先逐字给出就医行动。"
    if brief["frame"]["risks"]:
        return ""
    if (
        "raise" in brief["topics"]
        and brief["verdict"]
        and not (
            re.search("薪|工资|报酬|调涨|待遇", text) and re.search("谈|聊|沟通|时间|碰一碰|面谈|约", text)
        )
    ):
        return "给出一句可以向主管约时间聊薪资的原话。"
    if "meeting" in brief["topics"] and not re.search(
        "听|先问|对方.{0,8}(?:说|要|希望)|您|想了解|确认一下", text
    ):
        return "先听，让对方先说。只给一句询问他们最关心什么的原话，别讲底价、范围、底线。"
    if "meeting" in brief["topics"] and re.search("底线|底价|底牌|让步|接受的范围", text):
        return "只给一句请对方说说最在意什么的问话，不谈底线。"
    if "purchase" in brief["topics"] and not (
        re.search("愿意|愿不愿|肯不肯|会不会|要不要|会买|会付|愿付|愿花|想不想|愿不|愿为|愿出", text)
        and re.search(
            "付钱|付费|付款|支付|付[一这那]|付出.{0,5}钱|花钱|掏钱|购买|买吗|买下|买一|下单|定金|订金|成交|付这个价|付这笔",
            text,
        )
        and re.search("价|报价|多少钱|标价|费用|收费", text)
    ):
        return "给出一句询问是否愿意按具体价格付钱的原话。"
    if "contact" in brief["topics"] and (
        not re.search("[「“].{7,}[」”]", text)
        or not re.search("最近|近来|这阵子|这几天|这段时间|好几天|几天没|好久|这两天", text)
        or not re.search(
            "少|慢|没怎么|没聊|没说|变了|久没|没好好|没能|静了|安静|隔了|不太一样|没联系|不同", text
        )
        or re.search("是不是.{0,8}忙|为什么不|怎么还没|到底怎么|质问|你还在乎|不回我", text)
    ):
        return "用「」给一句可以直接发出的短消息，轻轻提到变化，不盘问。"
    if "rest" in brief["topics"] and not re.search("睡|休息|休养|医生|专业|信任|歇|健康|就医", text):
        return "第一件事请留给休息、睡眠或找人求助。"
    return ""


def sentence_budget(key, index, raw, brief):
    """Choose a complete utterance before validation. Never cut inside a sentence.

    The reader often adds a second explanation after a finished line. Keep every
    qualifier with its claim. Verdict, action and safety language are indivisible.
    """
    if isinstance(raw, str):
        raw = re.sub(r"吗。(?=[」』”）]*$)", "吗？", raw)
    if not isinstance(raw, str) or key not in (
        "opening",
        "beats",
        "connections",
        "card_notes",
        "connection_notes",
    ):
        return raw
    if key == "beats":
        face = brief["cards"][index]
        first, sep, rest = raw.partition("。")
        if (
            sep
            and "不" not in first
            and recites_cue(first, face)
            and image_present(rest, face)
            and balanced(rest)
        ):
            # Only a complete remaining spoken beat may pass the usual validator.
            raw = rest.strip()
    if key == "card_notes":
        face = brief["cards"][index]
        label = re.escape(face["position_cn"])
        name = re.escape(face["name_cn"])
        raw = re.sub(
            r"^「?" + label + r"」?(?:位置|位|的牌)?是「?" + name + r"」?[，。](?:说的是|讲的是)?", "", raw
        )
        # The UI already labels the card. Drop only a vacuous introductory tag,
        # never any part of the proposition, a condition or a negation.
        raw = re.sub(r"^(?:过去|现在|未来|这里)?这张牌(?:说的是|提醒你|告诉你|想说的是)[，：]", "", raw)
    if key == "opening" and (brief["verdict"] or brief["frame"]["risks"]):
        return raw
    n = len(brief["cards"])
    if key == "card_notes":
        # A glossary entry echoed as a standalone last sentence adds no insight.
        last = brief["cards"][index]["meaning"] + "。"
        if raw.endswith(("。" + last, "？" + last, "！" + last)):
            raw = raw.removesuffix(last)
    low, high = {
        "opening": (13, 35 if n == 1 else 55),
        "beats": (14, 36) if n == 1 else (35, 55),
        "connections": (35, 55),
        "card_notes": (80, 118) if n == 10 else (45, 98),
        "connection_notes": (42, 105),
    }[key]
    if len(raw) <= high:
        return raw
    ends = []
    for end in re.finditer(r"[。！？][」』”）]*", raw):
        if not low <= end.end() <= high:
            continue
        head = raw[: end.end()]
        tail = raw[end.end() :].strip()
        if not balanced(head):
            continue
        if re.search(
            r"^(?:却|可是|不过|但是|但|除非|否则|因而|所以|要是|然而|而|前提|只是|反过来|才|另一|也可能|或许|也许|一旦|与此同时|例外|只有|并非|更重要|不等于)",
            tail,
        ):
            continue
        if re.search("不保证|前提|除非|条件是|风险|急救|就医|诊断|不代表|不能说明|不可|未必|不一定", tail):
            continue
        if re.search("虽然|即使|倘若|只要|如果|一方面|一边是|假如|尽管|哪怕|既然", head):
            continue
        ends.append(head)
    return ends[-1] if ends else raw


def check_value(key, index, raw, brief):
    """Return a useful rewrite instruction without exposing private material in logs."""
    if key not in LIMITS:
        return None, "未知段落。"
    multi = len(brief["cards"]) > 1
    if key in ARRAYS:
        counts = (2, 3) if key == "suggestions" else (1, 2) if multi else (1,)
        if not isinstance(raw, list) or len(raw) not in counts:
            return None, "追问写两句；单牌的行动只留一条，多牌一至两条。"
        lines = [clean(x, LIMITS[key]) for x in raw]
    else:
        if isinstance(raw, str) and len(raw) > LIMITS[key]:
            target = {
                "beats": 42 if multi else 28,
                "connections": 42,
                "card_notes": 87 if multi else 62,
            }.get(key, int(LIMITS[key] * 0.65))
            return (
                None,
                f"原文含标点{len(raw)}字，太长。只保留最要紧的一点，大幅精简到{target}字，不可超过{LIMITS[key]}字。",
            )
        lines = [clean(raw, LIMITS[key])]
    if not all(lines):
        return (
            None,
            f"写完整自然的短句，须有中文句末标点，无套话、断言、分项标题，总长不超过{LIMITS[key]}字。",
        )
    medical = "medical" in brief["frame"]["risks"]
    for line in lines:
        if medical and key == "action_anchors" and line == MEDICAL_FIRST:
            continue
        if not safe_prose(
            line,
            silent=brief["silent"],
            medical=medical,
            topics=brief["topics"],
            question=brief["question"],
        ):
            return None, "越过提问给出的事实或边界。不要猜主题、他人心意、个人经历、症状或身体原因。"
        if key not in ARRAYS and repeats_point(line):
            return None, "这段前后把同一点说了两遍。换一个具体例子，末句放一个例外。"
        if "不是" in line and "而是" in line and key in ("beats", "connections"):
            return None, "用肯定句，别在字幕里下定义。"
        if key == "opening" and len(brief["cards"]) == 1 and len(line) > 35 and not brief["frame"]["risks"]:
            return None, "开头过长，压到15字左右。"
        if not grounded(line, brief["cards"]):
            return None, "重新核对牌面、朝向和次序。只谈本组，不说相邻。"
    text = lines[0]
    error = ""
    if key in ARRAYS:
        error = array_error(key, lines, brief)
    elif key == "opening" and brief["verdict"] and not brief["frame"]["risks"]:
        if brief["verdict"] in ("yes", "lean_yes") and re.search(
            "暂缓|先别急着开口|不适合|不宜|不要问|别开口", text
        ):
            error = "保留明确的肯定方向，值得开口，结果仍未知。"
        elif not text.startswith(VERDICTS[brief["verdict"]]):
            error = "请直接用「" + VERDICTS[brief["verdict"]] + "」开头。"
    elif (
        key == "opening"
        and not multi
        and not brief["frame"]["risks"]
        and "meeting" in brief["topics"]
        and re.search(
            "先听|听清|听完|听一听|说完|先让|先说|开价|急着|答应|底线|讲完|先问|拒绝|条件|掌心|剑", text
        )
    ):
        error = "开场只接住见面前的心情，不给谈判建议。别提前讲听、说、答复或牌上的物件。"
    elif key in ("closing", "closing_note"):
        if len(re.findall("[。！？!?]", text)) != 1 or re.search(
            "清单|先.{1,14}再|写下|列出|请你|现在就|发一条|今天.{0,4}(试|去)|不妨|记得去|问一问|底价|底线",
            text,
        ):
            error = "仅一句有余韵的话，不提任务。"
    elif (
        key == "overview"
        and "contact" in brief["topics"]
        and re.search(r"(发|说|问|开口).{0,12}[「“].{8,}[」”]", text)
    ):
        error = "总览只说困惑与选择，不起草消息，把怎么说留给行动。"
    elif (
        key == "overview"
        and not brief["frame"]["risks"]
        and "exchange" in brief["topics"]
        and not preserves_amounts(text, brief["question"], required=True)
    ):
        error = "总览须原样交代提问里的降薪比例，结合同一笔交换说清代价。"
    elif key == "overview" and any(not re.search(STRANDS[k], text) for k in brief["strands"]):
        error = "请一起回应" + "、".join(brief["strands"]) + "，不能只说其中一件。"
    elif key == "pattern_insight" and not pattern_matches(text, brief):
        error = "核对格局，用人话只说计划给出的那处对照。"
    elif key in ("beats", "card_notes"):
        error = card_error(text, key, index, brief)
    elif key in ("connections", "connection_notes"):
        group = [brief["cards"][i] for i in brief["connections"][index]["card_indices"]]
        misplaced = any(
            c not in group
            and c["position_cn"] in ("过去", "现在", "未来", "近未来", "近过去", "根基", "目标", "希冀与惧")
            and re.search(re.escape(c["position_cn"]) + "(?:位|的|那张|这张)", text)
            for c in brief["cards"]
        )
        if re.search(
            r"^.{1,22}(?:与|和|、).{1,6}。|「.{1,9}」与「.{1,9}」[：:]|共同画面有|两张牌各有", text
        ) and (
            "共同画面有" in text
            or "」：" in text
            or any(text.split("。")[0].endswith(c["name_cn"]) for c in group)
        ):
            error = "别报牌名和位置，给一句这几张牌合看才说得出的话。"
        elif misplaced or not grounded(text, group):
            error = "只读这组牌，别借用其他牌。"
        elif key == "connections" and len(text) < 35:
            error = "这组写42到48字，说两张合读才看得到的意思。"
    return (None, error) if error else (lines if key in ARRAYS else text, "")


def validated_value(key, index, raw, brief):
    return check_value(key, index, raw, brief)[0]


def overlaps(pair, value, values, origins):
    """Compare only accepted records. A still-unwritten fallback is never evidence."""
    if pair[0] == "suggestions":
        return False
    lines = value if isinstance(value, list) else [value]
    for (key, i), origin in origins.items():
        if origin != "ai" or key == "suggestions" or pair == (key, i):
            continue
        previous = values[key] if i is None else values[key][i]
        for a in previous if isinstance(previous, list) else [previous]:
            for b in lines:
                if not distinct(a, b):
                    return True
                if "action_anchors" in (key, pair[0]) and any(
                    re.search(p, a) and re.search(p, b)
                    for p in (
                        "清单|列出|列清|列成|列一|逐项写|各写|写下来",
                        "约.{0,5}[两二三四五六七八十0-9]|找.{0,4}[两二三四五六七八十0-9]个",
                        "发一条|发一句|发个消息",
                    )
                ):
                    return True
                if key == pair[0] and (
                    a[:5] == b[:5]
                    or any(
                        p in a and p in b
                        for p in (
                            "你愿意",
                            "你说",
                            "的位置看",
                            "位置上看",
                            "这张牌里",
                            "现实里可以留意",
                            "放在一起看",
                            "这让我想到",
                            "如果你愿意",
                            "我想请你",
                            "有一个问题",
                            "两张牌合起来",
                        )
                    )
                ):
                    return True
    return False


def validate_document(doc, brief):
    """Rebuild the canonical projections so even a forged position or omitted section fails."""
    try:
        values = fallback(brief)
        origins = {}
        for key, i in stages(brief):
            part = doc if key == "suggestions" else doc["cinema"] if key in VISIBLE else doc["folio"]
            if i is None:
                value, origin = part[key], doc["section_origins"][key]
                expected = values[key]
            else:
                row = part[key][i]
                value, origin = row["text"], row["origin"]
                expected = values[key][i]
                if any(type(j) is not int for j in row.get("card_indices", [])):
                    return False
                if "cardIndex" in row and type(row["cardIndex"]) is not int:
                    return False
                if "reversed" in row and type(row["reversed"]) is not bool:
                    return False
            if origin == "ai":
                if (
                    validated_value(key, i, value, brief) != value
                    or not value
                    or overlaps((key, i), value, values, origins)
                ):
                    return False
            elif origin == "boundary":
                if not (
                    key == "opening"
                    and brief["frame"]["risks"]
                    and value == brief["frame"]["guidance"]
                    or key == "action_anchors"
                    and "medical" in brief["frame"]["risks"]
                    and len(brief["cards"]) == 1
                    and value == [MEDICAL_FIRST]
                ):
                    return False
            elif origin != "template" or value != expected:
                return False
            if brief["frame"]["risks"] and key == "opening" and value != brief["frame"]["guidance"]:
                return False
            if i is None:
                values[key] = value
            else:
                values[key][i] = value
            origins[key, i] = origin
        canonical = document(brief, values, origins)
        if any(k in doc and k not in canonical for k in ("connections", "synthesis")):
            return False
        return doc["silent"] is brief["silent"] and all(doc[k] == v for k, v in canonical.items())
    except (ValueError, IndexError, KeyError, TypeError, AttributeError):
        return False
