<script setup>
import { inject } from 'vue'
import Icon from './AtelierIcons.vue'
const s = inject('atelier')
</script>

<template>
  <section class="at-panel at-side at-journal">
    <header class="at-row">
      <h2>占卜手记</h2>
      <button v-if="s.journal.length" class="reverse" @click="s.changeJournal()">清空手记</button>
    </header>
    <div class="at-scroll">
      <div v-if="!s.journal.length" class="at-empty">
        <Icon name="book" :size="36" />
        <p>还没有手记。完成解读后，会在这台设备上留下记录。</p>
        <button class="at-cta" @click="s.go('ritual')">开始占卜</button>
      </div>
      <details v-for="item in s.journal" :key="item.id">
        <summary>
          <small>{{ new Date(item.createdAt).toLocaleDateString('zh-CN') }}　{{ item.spreadNameCn }}</small>
          <p>{{ item.question }}</p>
        </summary>
        <p class="at-gold">{{ item.opening || item.summary }}</p>
        <template v-for="(card, i) in item.cards" :key="card.name">
          <h3>{{ card.position_cn }}　{{ card.name_cn }} <small :class="{ reverse: card.reversed }">{{ card.reversed ? '逆位' : '正位' }}</small></h3>
          <p v-if="item.schema === 2">{{ item.beats?.find(line => line.cardIndex === i)?.text }}</p>
        </template>
        <h3 v-if="item.synthesis">合读</h3>
        <p v-if="item.synthesis || item.interpretation">{{ item.synthesis || item.interpretation }}</p>
        <h3 v-if="item.advice">临别建议</h3>
        <p v-if="item.advice">{{ item.advice }}</p>
        <div class="at-row">
          <button class="at-gold" :disabled="!s.cards.length" @click="s.replay(item)"><Icon name="cards" />在牌桌重现</button>
          <button class="reverse" @click="s.changeJournal(item.id)">删除</button>
        </div>
      </details>
    </div>
  </section>
</template>
