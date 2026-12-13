<script setup>
import { computed, inject } from 'vue'
import { CARD_BACK } from '../../three/atelier/cardTextures.js'
import ReadingFolio from './ReadingFolio.vue'
const s = inject('atelier')
const reader = s.reader
const collection = computed(() => s.station === 'codex' && s.selected
  ? [{ card: s.selected, revealed: true }]
  : ['daily','yesno'].includes(s.station) && !s.drawn.length ? [{}] : s.drawn)
</script>

<template>
  <section v-if="s.station === 'journal'" class="journal-static" aria-label="占卜手记">
    <div v-if="!reader.current">
      <h2>占卜手记</h2>
      <p>有些问题，值得留给未来的自己。</p>
      <button @click="s.go('ritual')">去起一局 →</button>
    </div>
    <template v-else>
      <div v-if="reader.focus === 'index'" class="journal-index">
        <h2>占卜手记</h2>
        <button v-for="(entry, i) in reader.rows" :key="entry.id" :aria-current="entry.id === reader.current.id"
          @click="reader.select(reader.start + i)">
          <small>{{ entry.createdAt && new Date(entry.createdAt).toLocaleDateString('zh-CN') }}　{{ entry.spreadNameCn }}</small>
          {{ entry.silent ? '默念一问' : entry.question }}
        </button>
        <p>第 {{ reader.page + 1 }} / {{ reader.pages }} 页</p>
      </div>
      <div v-else :key="reader.current.id">
        <button @click="reader.act('focus', -1)">‹ 返回目录</button>
        <h2>{{ reader.current.spreadNameCn }}</h2>
        <ReadingFolio :reading="reader.current" />
      </div>
    </template>
  </section>
  <div v-else class="at-static">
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

<style scoped>
.journal-static {
  --gold: #763615;
  --sage: #634621;
  position: absolute;
  z-index: 1;
  top: var(--safe-top);
  bottom: calc(100% - var(--panel-top) + 10px);
  width: min(650px, 94%);
  left: 50%;
  transform: translateX(-50%);
  padding: clamp(14px, 5vw, 36px);
  background: #efdbb3;
  color: #382218;
  overflow: auto;
  overflow-wrap: anywhere;
  line-height: 1.8;
}
.journal-index button {
  display: grid;
  justify-content: start;
  text-align: left;
  padding-block: 6px;
  width: 100%;
  border-bottom: var(--line);
}
.journal-index [aria-current=true] { color: var(--gold); text-decoration: underline }
</style>
