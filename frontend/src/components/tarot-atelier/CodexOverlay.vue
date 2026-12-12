<script setup>
import { computed, inject, ref } from 'vue'
import Icon from './AtelierIcons.vue'
const s = inject('atelier')
const filter = ref(''), query = ref('')
function inspect(card) {
  s.inspect(card)
}
const suits = { '': '全部', Major: '大阿卡纳', Wands: '权杖', Cups: '圣杯', Swords: '宝剑', Pentacles: '星币' }
const cards = computed(() => s.cards.filter(c => (!filter.value || c.arcana === filter.value || c.suit === filter.value)
  && (c.name + c.name_cn + c.keywords?.join('')).toLowerCase().includes(query.value.trim().toLowerCase())))
</script>

<template>
  <section class="at-panel at-side at-codex">
    <header class="at-row">
      <h2>{{ s.selected?.name_cn || '星图典藏' }}</h2>
      <button v-if="!s.fallback" class="at-icon" aria-label="旋转牌面" @click="s.rotate"><Icon name="rotate" /></button>
    </header>
    <div class="at-codex-head">
      <div v-if="s.selected" class="at-meanings">
        <small>{{ s.selected.name }}</small>
        <p><b>光面</b>{{ s.selected.meanings_light?.join('。') }}</p>
        <p><b class="reverse">阴影</b>{{ s.selected.meanings_shadow?.join('。') }}</p>
      </div>
      <input v-model="query" type="search" placeholder="搜索牌名或关键词" aria-label="搜索牌名或关键词">
      <div class="at-filters">
        <button v-for="(name, key) in suits" :key="key" :class="{ chosen: filter === key }" @click="filter = key">{{ name }}</button>
      </div>
    </div>
    <div class="at-scroll at-codex-list">
      <div class="at-index">
        <button v-for="card in cards" :key="card.name" :class="{ chosen: s.selected === card }" @click="inspect(card)">{{ card.name_cn }}</button>
      </div>
      <p v-if="!cards.length">没有找到对应的牌</p>
    </div>
  </section>
</template>
