<script setup>
import { computed, inject, nextTick, ref, watch } from 'vue'
import { ATELIER_PORTRAIT } from '../../composables/atelierViewport.js'
import Icon from './AtelierIcons.vue'

const s = inject('atelier')
const filter = ref(''), query = ref(''), detail = ref(false)
const list = ref(null), meanings = ref(null), loreBody = ref(null), search = ref(null), back = ref(null)
let scroll = 0
const suits = { '': '全部', Major: '大阿卡纳', Wands: '权杖', Cups: '圣杯', Swords: '宝剑', Pentacles: '星币' }
const romans = ['0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI']
const elements = { Fire: '火元素', Water: '水元素', Air: '风元素', Earth: '土元素' }
const suitLabels = { Wands: '权杖组', Cups: '圣杯组', Swords: '宝剑组', Pentacles: '星币组' }

const cards = computed(() => s.cards.filter(c => (!filter.value || c.arcana === filter.value || c.suit === filter.value)
  && (c.name + c.name_cn + c.keywords?.join('')).toLowerCase().includes(query.value.trim().toLowerCase())))

const selectedMeta = computed(() => {
  const c = s.selected
  if (!c) return ''
  const parts = []
  if (c.arcana === 'Major') {
    parts.push(romans[c.number] || String(c.number ?? ''))
    parts.push('大阿卡纳')
  } else if (suitLabels[c.suit]) {
    parts.push(suitLabels[c.suit])
  }
  if (elements[c.element]) parts.push(elements[c.element])
  return parts.filter(Boolean).join('　')
})

const curatorNote = computed(() => {
  const c = s.selected
  if (!c) return ''
  const kw = (c.keywords || []).slice(0, 2).join('与') || c.name_cn
  if (c.arcana === 'Major') {
    if (c.number === 0) return `大阿卡纳的起点——在一切名字落定之前，${kw}已先一步迈出檐下。`
    return `大阿卡纳第 ${romans[c.number] || c.number} 幕——每逢${kw}在夜色里浮出水面，抽屉便会替你留住这一页。`
  }
  return {
    Fire: `权杖的火苗跳得急，这张牌记着的是关于${kw}的起心动念。`,
    Water: `杯中水静时才看得清倒影，它藏着与${kw}有关的细微心绪。`,
    Air: `风起时言语与念头都变得锋利，这一页写给仍在${kw}里权衡的人。`,
    Earth: `星币只认得手心的温度，它慢慢讲着${kw}怎样落地生根。`,
  }[c.element] || `烛火照见这一页，轻声提醒你留意此刻的${kw}。`
})

watch([filter, query], () => { if (list.value) list.value.scrollTop = 0 })
async function inspect(card) {
  const mobile = !detail.value && matchMedia(ATELIER_PORTRAIT).matches
  if (mobile && list.value) scroll = list.value.scrollTop
  search.value?.blur()
  s.inspect(card)
  if (mobile) detail.value = true
  await nextTick()
  if (meanings.value) meanings.value.scrollTop = 0
  if (loreBody.value) loreBody.value.scrollTop = 0
  if (back.value?.offsetWidth) back.value.focus({ preventScroll: true })
}
function step(delta) {
  const items = cards.value
  if (!items.length) return
  const i = items.indexOf(s.selected)
  inspect(items[(i < 0 ? 0 : i + delta + items.length) % items.length])
}
async function browse() {
  detail.value = false
  await nextTick()
  if (list.value) {
    list.value.scrollTop = scroll
    list.value.querySelector('.chosen')?.focus({ preventScroll: true })
  }
}
</script>

<template>
  <aside v-if="s.selected" class="at-codex-lore" aria-label="牌面手记">
    <Transition name="at-lore" mode="out-in">
      <div :key="s.selected.name" class="at-codex-lore-inner">
        <header class="at-lore-head">
          <p v-if="selectedMeta" class="at-lore-meta">{{ selectedMeta }}</p>
          <h2>{{ s.selected.name_cn }}</h2>
          <p class="at-lore-en">{{ s.selected.name }}</p>
        </header>
        <div ref="loreBody" class="at-lore-body at-scroll">
          <p class="at-lore-note">{{ curatorNote }}</p>
          <div class="at-lore-section">
            <h3>光面</h3>
            <p>{{ s.selected.meanings_light?.join('。') }}</p>
          </div>
          <div class="at-lore-section">
            <h3 class="reverse">阴影</h3>
            <p>{{ s.selected.meanings_shadow?.join('。') }}</p>
          </div>
        </div>
        <footer class="at-lore-foot">
          <button class="at-d-btn at-lore-prev" :disabled="cards.length < 2" aria-label="上一张" @click="step(-1)">
            <Icon name="chevron" :size="15" />上一张
          </button>
          <button v-if="!s.fallback" class="at-d-btn primary ready" aria-label="翻转牌面" @click="s.rotate">
            <Icon name="rotate" :size="15" />翻转细看
          </button>
          <button class="at-d-btn" :disabled="cards.length < 2" aria-label="下一张" @click="step(1)">
            下一张<Icon name="chevron" :size="15" />
          </button>
        </footer>
      </div>
    </Transition>
  </aside>

  <section class="at-panel at-side at-codex" :data-mode="detail ? 'detail' : 'browse'">
    <header class="at-row">
      <button ref="back" class="at-codex-back" @click="browse">‹ 返回典藏</button>
      <span class="at-codex-count">星图典藏 <small>{{ cards.length }}</small></span>
      <h2>{{ s.selected?.name_cn || '星图典藏' }}</h2>
      <div class="at-codex-step">
        <button :disabled="cards.length < 2" aria-label="上一张" @click="step(-1)"><Icon name="chevron" :size="16" /></button>
        <button :disabled="cards.length < 2" aria-label="下一张" @click="step(1)"><Icon name="chevron" :size="16" /></button>
      </div>
      <button v-if="!s.fallback" class="at-icon" aria-label="旋转牌面" @click="s.rotate"><Icon name="rotate" /></button>
    </header>
    <div class="at-codex-head">
      <div v-if="s.selected" ref="meanings" class="at-meanings">
        <p v-if="selectedMeta" class="at-lore-meta">{{ selectedMeta }}</p>
        <small>{{ s.selected.name }}</small>
        <p class="at-lore-note">{{ curatorNote }}</p>
        <p><b>光面</b>{{ s.selected.meanings_light?.join('。') }}</p>
        <p><b class="reverse">阴影</b>{{ s.selected.meanings_shadow?.join('。') }}</p>
      </div>
      <input ref="search" v-model="query" type="search" placeholder="搜索牌名或关键词" aria-label="搜索牌名或关键词" @keydown.enter="search.blur()">
      <div class="at-filters" role="group" aria-label="花色">
        <button v-for="(name, key) in suits" :key="key" :aria-pressed="filter === key" :class="{ chosen: filter === key }" @click="filter = key">{{ name }}</button>
      </div>
    </div>
    <div ref="list" class="at-scroll at-codex-list">
      <div class="at-index">
        <button v-for="card in cards" :key="card.name" :class="{ chosen: s.selected === card }" @click="inspect(card)">{{ card.name_cn }}</button>
      </div>
      <p v-if="!cards.length">没有找到对应的牌</p>
    </div>
  </section>
</template>
