import tarotApi from '../api/tarot';
import fallbackData from '../data/tarotFallback.json';

/**
 * Unified Tarot data service: prefers live Django `/api/tarot/*` endpoints
 * and gracefully degrades to verified local fallback data when backend is unavailable.
 */

let cachedDeck = null;
let cachedSpreads = null;
let cachedOffline = false;

function localDateISO() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function stableHash32(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function computeFallbackVerdict(cards) {
  if (!cards?.length) return 'unclear';
  const scoreMap = { yes: 1, maybe: 0, no: -1 };
  let total = 0;
  for (const c of cards) {
    const base = scoreMap[c.yes_no || 'maybe'] ?? 0;
    total += c.reversed ? base * -0.7 : base;
  }
  const avg = total / cards.length;
  if (avg >= 0.55) return 'yes';
  if (avg >= 0.2) return 'lean_yes';
  if (avg <= -0.55) return 'no';
  if (avg <= -0.2) return 'lean_no';
  return 'unclear';
}

const ELEMENT_ADVICE = {
  Fire: '趁心里那点火还没凉，今晚就替它留一扇门，别等万事周全了才肯动身。',
  Water: '先别急着替心里的波澜找说法，留一晚安静，真正要说的话会在水静下来之后浮出来。',
  Air: '把脑子里绕了太久的那几句拆开看看，拦住你的往往不是眼前的路，而是提前写好的担忧。',
  Earth: '别催着看收成，把脚下这一步踩实，有些答案只肯落在有耐心的人手里。',
};

export function dominantElement(cards, seedStr = '') {
  const counts = { Fire: 0, Water: 0, Air: 0, Earth: 0 };
  for (const c of cards) {
    if (c.element && counts[c.element] !== undefined) counts[c.element] += 1;
  }
  const max = Math.max(...Object.values(counts));
  const tied = Object.keys(counts).filter(key => counts[key] === max);
  const seed = cards.map(c => c.name || c.name_cn).join('|') + '|' + seedStr;
  return tied[stableHash32(seed) % tied.length];
}

function pickTone(cards, elem) {
  const revRatio = cards.filter((c) => c.reversed).length / Math.max(1, cards.length);
  if (revRatio >= 0.6) return 'cautionary';
  if (elem === 'Fire') return 'hopeful';
  if (elem === 'Water') return 'serene';
  if (elem === 'Air') return 'conflicted';
  return 'transformative';
}

export async function loadTarotCatalog() {
  if (cachedDeck && cachedSpreads) {
    return { cards: cachedDeck, spreads: cachedSpreads, offline: cachedOffline };
  }
  try {
    const [cardsRes, spreadsRes] = await Promise.all([
      tarotApi.getCards(),
      tarotApi.getSpreads(),
    ]);
    if (Array.isArray(cardsRes.data) && cardsRes.data.length && Array.isArray(spreadsRes.data) && spreadsRes.data.length) {
      cachedDeck = cardsRes.data;
      cachedSpreads = spreadsRes.data;
      cachedOffline = false;
      return { cards: cachedDeck, spreads: cachedSpreads, offline: false };
    }
  } catch {
    // Fall through to verified static catalog
  }
  cachedDeck = fallbackData.cards;
  cachedSpreads = fallbackData.spreads;
  cachedOffline = true;
  return { cards: cachedDeck, spreads: cachedSpreads, offline: true };
}

export async function loadDailyOracle(dateStr = localDateISO()) {
  try {
    const res = await tarotApi.getDaily(dateStr);
    if (res.data?.card) return { ...res.data, offline: false };
  } catch {
    // Deterministic local fallback
  }
  const cards = cachedDeck || fallbackData.cards;
  const idx = stableHash32(`${dateStr}|daily`) % cards.length;
  const card = cards[idx];
  const reversed = (stableHash32(`${dateStr}|reversed`) / 0xffffffff) < 0.28;
  const meaning = reversed
    ? (card.meanings_shadow || [])[0] || ''
    : (card.meanings_light || [])[0] || '';
  return {
    date: dateStr,
    card,
    reversed,
    meaning,
    keywords: card.keywords || [],
    offline: true,
  };
}

export async function consultTarotOracle(draw, options = {}) {
  const { question, cards, spreadType, mode = 'ritual' } = draw;
  try {
    const { data } = await tarotApi.divine(question, cards, spreadType, mode, options);
    if (data?.interpretation || data?.summary || data?.beats?.length) {
      return { ...data, offline: data.source === 'offline' };
    }
  } catch (error) {
    // Cancellation belongs to the abandoned draw, never generate a substitute reading for it.
    if (options.signal?.aborted) throw error;
  }
  return offlineScreenplay(draw);
}

export async function commitTarotReading({ question, cards, spreadType, mode }, result, id) {
  const { data } = await tarotApi.commitReading({
    question, cards, spread_type: spreadType, mode, result, commit_id: id,
  });
  return data.reading_id;
}

const lines = [
  ['observe', '你看，', '放回你刚才问的事里，哪一点最像眼前的情形？'],
  ['remember', '再回头看看', '你上一次有这种感受，身边坐着谁？'],
  ['question', '再看', '倘若不用马上作答，你最想弄明白什么？'],
  ['reassure', '我们在', '这件事可以慢慢说，你不必一个人想完。'],
];

export function offlineScreenplay({ question, cards, mode = 'ritual' }) {
  const elem = dominantElement(cards, question);
  const seed = stableHash32(question + '|' + cards.map(c => c.name).join('|'));
  const beats = cards.map((card, cardIndex) => {
    const [emotion, lead, end] = lines[(seed + cardIndex) % lines.length];
    const name = card.name_cn || '这张牌';
    const pos = card.position_cn ? '「' + card.position_cn + '」' : '这里';
    const meaning = (card.meaning || '给心里的念头留一点余地').replace(/[。；]+$/, '');
    const orientation = card.reversed ? '倒悬的' : '正放的';
    const start = lead + pos + (emotion === 'reassure' ? '停一停，' : '，');
    const text = start + orientation + '「' + name + '」提醒你，' + meaning + '。' + end;
    return {
      cardIndex, text: text.length <= 75 ? text : text.slice(0, 74) + '。', emotion,
      weight: 0.35 + ((seed + cardIndex * 17) % 40) / 100, linksTo: [],
    };
  });
  const first = cards[0];
  const firstName = first.name_cn || '无名牌';
  const topic = question.trim().replace(/[。？?]+$/, '');
  let opening = topic.length && topic.length <= 34
    ? '你问「' + topic + '」。我们一起看看这张「' + firstName + '」。'
    : '你方才那一问，我想先从「' + firstName + '」说起。';
  let advice = ELEMENT_ADVICE[elem];
  let tone = pickTone(cards, elem);
  let verdict = '';
  if (mode === 'yesno') {
    verdict = computeFallbackVerdict(cards);
    opening = {
      yes: '天平朝「是」沉了下去，门已经开了一条缝。',
      lean_yes: '天平微微偏向「是」，我们再看看你迟疑的地方。',
      unclear: '天平两头还在轻轻晃，今晚不必急着下断语。',
      lean_no: '天平微微偏向「否」，不妨暂缓半步。',
      no: '天平沉向了「否」，先别急着推开那扇门。',
    }[verdict];
    tone = verdict.includes('yes') ? 'hopeful' : verdict.includes('no') ? 'cautionary' : 'conflicted';
    if (tone !== 'hopeful') advice = '今晚先别急着表态。明天醒来，听听心里还剩下哪一句话。';
  } else if (mode === 'daily') {
    opening = '今日来见你的是「' + firstName + '」，给自己留一盏茶的时间吧。';
    tone = first.reversed ? 'cautionary' : 'serene';
    if (first.reversed) advice = '今天碰上不顺手的事，先走到窗前透透气，回来再做也好。';
  }
  return {
    schema: 2, source: 'offline', offline: true, reading_id: null,
    opening, beats, synthesis: '', summary: opening, interpretation: beats.map(b => b.text).join('\n'),
    advice, tone, verdict,
  };
}
