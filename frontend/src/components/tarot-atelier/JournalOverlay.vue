<script setup>
import { inject } from 'vue'
import ReadingFolio from './ReadingFolio.vue'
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
      <p class="at-muted">联网解读会保存在服务器。此处删除只会清除本机手记。</p>
      <div v-if="!s.journal.length" class="at-empty">
        <Icon name="book" :size="36" />
        <p>还没有手记。完成解读后，会在这台设备上留下记录。</p>
        <button class="at-cta" @click="s.go('ritual')">开始占卜</button>
      </div>
      <details v-for="item in s.journal" :key="item.id">
        <summary>
          <small>{{ new Date(item.createdAt).toLocaleDateString('zh-CN') }}　{{ item.spreadNameCn }}</small>
          <p>{{ item.silent ? '默念一问' : item.question }}</p>
        </summary>
        <ReadingFolio :reading="item" />
        <div class="at-row">
          <button class="at-gold" :disabled="!s.cards.length" @click="s.replay(item)"><Icon name="cards" />在牌桌重现</button>
          <button class="reverse" @click="s.changeJournal(item.id)">删除</button>
        </div>
      </details>
    </div>
  </section>
</template>
