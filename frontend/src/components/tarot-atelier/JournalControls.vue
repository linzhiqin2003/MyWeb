<script setup>
import { computed, inject, ref, watch } from 'vue'
import Icon from './AtelierIcons.vue'

const s = inject('atelier')
const r = s.reader
const replayable = computed(() => Boolean(s.cards.length && r.current?.cards?.length))
const bar = ref(null), list = ref(null)
const question = item => item.silent ? '默念一问' : item.question || '默念一问'

function run(action) {
  r.menu = ''
  action()
}

watch(() => r.menu, (menu, previous) => {
  if (!bar.value || (!menu && !previous)) return
  const focus = menu ? 'button:enabled' : '.journal-more'
  bar.value.querySelector(focus)?.focus({ preventScroll: true })
}, { flush: 'post' })

watch(() => r.index, () => {
  if (list.value?.contains(document.activeElement)) {
    list.value.querySelector('[aria-current=true]')?.focus({ preventScroll: true })
  }
}, { flush: 'post' })
</script>

<template>
  <ol v-if="!s.fallback && !s.journalUnavailable" ref="list" aria-label="占卜手记目录" class="journal-index">
    <li v-for="(item, i) of s.journal" :key="item.id">
      <button :aria-current="i === r.index" :tabindex="i === r.index ? 0 : -1"
        @focus="i !== r.index && r.select(i, 'index')" @click="r.select(i)">
        {{ item.createdAt && new Date(item.createdAt).toLocaleDateString('zh-CN') }}
        {{ item.spreadNameCn }}，{{ question(item) }}
      </button>
    </li>
    <li v-if="!r.current"><button @click="s.go('ritual')">去起一局</button></li>
  </ol>
  <nav ref="bar" class="journal-controls" aria-label="翻阅手记" :data-focus="r.focus" :data-entry="r.index">
    <template v-if="!r.current">
      <small>手记保存在这台设备上</small>
    </template>
    <template v-else-if="r.menu">
      <button @click="r.menu = ''">返回</button>
      <template v-if="r.menu === 'export'">
        <button :disabled="s.exporting" @click="run(() => s.downloadReading(r.current, 'png'))">导出长图 PNG</button>
        <button :disabled="s.exporting" @click="run(() => s.downloadReading(r.current, 'txt'))">导出文本 TXT</button>
      </template>
      <template v-else>
        <button class="narrow" :disabled="!replayable" @click="s.replay(r.current, { invoke: true })">重温星象</button>
        <button class="narrow" :disabled="s.exporting" @click="r.menu = 'export'">导出</button>
        <button @click="run(() => s.changeJournal(r.current.id))">删除</button>
        <button @click="run(() => s.changeJournal())">清空手记</button>
      </template>
    </template>
    <template v-else>
      <template v-if="r.pages > 1">
        <button class="paging" :disabled="!r.page" @click="r.pageBy(-1)">‹ 上页</button>
        <button class="paging" :disabled="r.page + 1 >= r.pages" @click="r.pageBy(1)">下页 ›</button>
      </template>
      <button class="narrow" @click="r.act('focus', r.focus === 'index' ? 1 : -1)">{{ r.focus === 'index' ? '正文' : '目录' }}</button>
      <button class="replay" aria-label="回到牌桌重演" :disabled="!replayable" @click="s.replay(r.current)">
        <Icon class="wide" name="cards" :size="18" /><span><span class="wide">回到牌桌</span>重演</span>
      </button>
      <button class="wide" :disabled="!replayable" @click="s.replay(r.current, { invoke: true })">重温星象</button>
      <button class="read" @click="r.act('folio')"><Icon class="wide" name="book" :size="18" />展阅长文</button>
      <button class="wide" :disabled="s.exporting" @click="r.menu = 'export'">导出</button>
      <button class="journal-more" @click="r.menu = 'more'">更多</button>
    </template>
    <span class="journal-live" aria-live="polite">{{ r.current && question(r.current) }}</span>
  </nav>
</template>

<style scoped>
.journal-controls {
  position: absolute;
  bottom: calc(var(--bottom) + var(--keyboard));
  left: 0;
  width: 100%;
  display: flex;
  justify-content: center;
  align-items: center;
  gap: clamp(8px, 1.8vw, 34px);
  min-height: 44px;
  text-shadow: 0 2px 5px #0c0803;
  color: #e1c994;
}
.journal-controls button {
  padding-inline: 7px;
  font-size: 16px;
  letter-spacing: .07em;
  white-space: nowrap;
  text-shadow: inherit;
}
.journal-controls .read { color: #ffe8b9; border-block: var(--line); padding-inline: 16px }
.journal-controls small { color: #c9b693; letter-spacing: .12em }
.journal-controls .narrow { display: none }
.journal-index, .journal-live {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.journal-index button { width: 44px; overflow: hidden }
.journal-index:focus-within + nav { text-decoration: underline; text-underline-offset: 6px }
@media (max-width: 639px) {
  .journal-controls { gap: clamp(2px, 1vw, 8px) }
  .journal-controls button { padding-inline: 6px; font-size: 15px; letter-spacing: .03em }
  .journal-controls .narrow { display: inline-flex }
  .journal-controls .wide, .journal-controls[data-focus=index] .replay,
  .journal-controls[data-focus=detail] .paging { display: none }
  .journal-controls .read { padding-inline: 9px }
}
@media (max-width: 355px) {
  .journal-controls button { font-size: 14px; padding-inline: 4px }
}
</style>
