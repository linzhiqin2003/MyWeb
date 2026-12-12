<script setup>
import { inject } from 'vue'
import QuestionBar from './QuestionBar.vue'
const s = inject('atelier')
</script>

<template>
  <QuestionBar v-if="s.inVeil" />
  <section v-else-if="!s.expanded" class="at-oracle">
    <h2 class="at-seal">{{ s.busy ? '衡量中' : s.verdict || '迷雾' }}</h2>
    <p v-if="!s.busy">{{ s.drawn[0].card.name_cn }}　{{ s.drawn[0].reversed ? '逆位' : '正位' }}</p>
    <div v-if="s.result" class="at-row">
      <button @click="s.reopenStory">听塔罗师解读</button>
      <button @click="s.restart">再问一题</button>
    </div>
  </section>
</template>
