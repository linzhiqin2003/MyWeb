import { dailyDraw, knowledge, offlineScreenplay } from '../three/atelier/oracleRules.js'
export { offlineScreenplay, computeFallbackVerdict } from '../three/atelier/oracleRules.js'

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

export function dominantElement(cards) {
  const counts = { Fire: 0, Water: 0, Air: 0, Earth: 0 };
  for (const c of cards) {
    if (c.element && counts[c.element] !== undefined) counts[c.element] += 1;
  }
  const max = Math.max(...Object.values(counts));
  const tied = Object.keys(counts).filter(key => counts[key] === max);
  return tied.length === 1 ? tied[0] : null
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
  const { card, reversed } = dailyDraw(dateStr, cards)
  const info = knowledge(card.name)
  const meaning = reversed ? info.reversals[info.preferred_lens] : info.upright_core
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
    const { data } = await tarotApi.divine(question, cards, spreadType, mode, { ...options, silent: draw.silent, allowReversed: draw.allowReversed });
    if (data?.interpretation || data?.summary || data?.beats?.length) {
      return { ...data, offline: data.source === 'offline' };
    }
  } catch (error) {
    // Cancellation belongs to the abandoned draw, never generate a substitute reading for it.
    if (error.response?.status === 400) error.rejected = true
    if (options.signal?.aborted || error.rejected || error.interrupted) throw error;
  }
  return offlineScreenplay(draw);
}

export async function commitTarotReading({ question, cards, spreadType, mode, allowReversed, silent = false }, result, id) {
  const { data } = await tarotApi.commitReading({
    question: silent ? '' : question, silent, cards, spread_type: spreadType, mode, result, allow_reversed: allowReversed, commit_id: id,
  });
  return data.reading_id;
}
