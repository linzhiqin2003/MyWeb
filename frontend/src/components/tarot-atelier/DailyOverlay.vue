<script setup>
import { inject } from 'vue'
const s = inject('atelier')
</script>

<template>
  <section v-if="s.daily && !s.expanded" class="at-oracle">
    <small>今日神谕　{{ s.daily.date }}</small>
    <template v-if="s.drawn.length">
      <h2>{{ s.daily.card.name_cn }} <small :class="{ reverse: s.daily.reversed }">{{ s.daily.reversed ? '逆位' : '正位' }}</small></h2>
      <div class="at-scroll at-daily-meaning">
        <p>{{ (s.daily.keywords || s.daily.card.keywords)?.join('　') }}</p>
        <p>{{ s.daily.meaning || (s.daily.reversed ? s.daily.card.meanings_shadow : s.daily.card.meanings_light)?.[0] }}</p>
      </div>
      <button v-if="s.result" @click="s.reopenStory">听塔罗师解读</button>
      <button v-else :disabled="s.busy || !s.spreads.length" @click="s.consult">{{ s.busy ? '聆听中…' : '请神谕解读今日' }}</button>
    </template>
    <button v-else :disabled="s.aligning" @click="s.turnDaily">{{ s.aligning ? '静候星辰归位' : '翻开今日之牌' }}</button>
  </section>
</template>
