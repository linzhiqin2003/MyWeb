<script setup>
import { computed, inject } from 'vue'
import { CARD_BACK } from '../../three/atelier/cardTextures.js'
const s = inject('atelier')
const collection = computed(() => s.station === 'codex' && s.selected
  ? [{ card: s.selected, revealed: true }]
  : ['daily','yesno'].includes(s.station) && !s.drawn.length ? [{}] : s.drawn)
</script>

<template>
  <div class="at-static">
    <small>当前设备使用静态牌桌</small>
    <div v-if="s.station === 'ritual' && s.phase === 'pick'" class="at-static-pick">
      <button v-for="n in 15" :key="n" :aria-label="'抽取第' + n + '张牌'" :disabled="s.drawn.some(d => d.source === n - 1)" @click="s.pick(n - 1)">
        <img :src="CARD_BACK" alt="">
      </button>
    </div>
    <div v-else-if="collection.length" class="at-static-cards" :class="{ many: collection.length > 3 }">
      <button v-for="(item,i) in collection" :class="{ resonant:s.currentBeat?.card_indices?.includes(i) }" :key="i" :disabled="item.revealed || s.station === 'yesno'"
        @click="s.station === 'daily' ? s.turnDaily() : s.reveal(i)">
        <img :src="item.revealed ? '/cards/' + item.card.img : CARD_BACK" :alt="item.revealed ? item.card.name_cn : '翻牌'" :class="{ inverted: item.revealed && item.reversed }">
      </button>
      <img v-if="s.result?.clarifier" class="at-extra" :src="'/cards/'+s.result.clarifier.card.img"
        :alt="'补牌 '+s.result.clarifier.card.name_cn" :class="{inverted:s.result.clarifier.card.reversed}">
    </div>
    <img v-else class="at-static-back" :src="CARD_BACK" alt="塔罗牌">
  </div>
</template>
