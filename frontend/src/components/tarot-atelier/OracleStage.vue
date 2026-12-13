<script setup>
import { onMounted, inject, computed, ref, watch, nextTick } from 'vue'
import ReadingFolio from './ReadingFolio.vue'
import Icon from './AtelierIcons.vue'

const s = inject('atelier')
const content = ref(null)
const input = ref(null)
const interactive = computed(
  () => s.result.schema_version === 3 && !!s.result.reading_id && !s.result.support?.crisis,
)
const scrollEnd = () =>
  nextTick(() => {
    if (content.value) content.value.scrollTop = content.value.scrollHeight
  })
onMounted(() => {
  if (s.asking || s.offer) scrollEnd()
  content.value?.closest('article').querySelector('button')?.focus({ preventScroll: true })
})
watch(() => [s.asking, s.offer, s.result?.followups?.length, s.additionError, s.continuation], scrollEnd)
function ask(draft = '') {
  s.offer = false
  s.asking = true
  s.questionDraft = draft
  nextTick(() => input.value?.focus())
}
function offer() {
  s.asking = false
  s.offer = !s.offer
}
</script>

<template>
  <div class="at-scrim at-modal-wrap" :class="{ 'at-conversation': s.asking }" @click.self="s.fullScroll = false">
    <article class="at-panel at-full-scroll" role="dialog" aria-modal="true" aria-label="神谕全文">
      <header class="at-row">
        <h2>{{ s.result.spreadNameCn }} {{ s.verdict }}</h2>
        <button class="at-icon" aria-label="关闭全文" @click="s.fullScroll = false"><Icon name="close" /></button>
      </header>
      <div ref="content" class="at-scroll">
        <template v-if="s.result.streaming || s.result.interrupted">
          <p v-for="beat in s.storyBeats" :key="beat.id">{{ beat.text }}</p>
          <button v-if="s.result.interrupted && !s.result.localNotes" @click="s.useLocalNotes">
            解读中断，查看离线牌典参考
          </button>
        </template>
        <ReadingFolio v-if="s.result.localNotes || (!s.result.streaming && !s.result.interrupted)" :reading="s.result" />
        <template v-if="interactive">
          <div v-if="s.asking && s.result.followups.length < 3" class="at-after">
            <button v-for="q in s.result.suggestions" :key="q" :disabled="!!s.continuation" @click="ask(q)">
              {{ q }}
            </button>
            <form @submit.prevent="s.askMore">
              <input
                ref="input"
                v-model="s.questionDraft"
                aria-label="追问"
                maxlength="320"
                placeholder="还有一处，我想问…"
                :disabled="!!s.continuation"
              />
              <button class="at-d-btn primary" :disabled="!!s.continuation || !s.questionDraft.trim()">
                问牌
              </button>
            </form>
          </div>
          <div v-if="s.offer" class="at-after">
            <p>{{ s.result.clarifier_suggestion?.focus }} 从余牌里再请一张，只看这一处。</p>
            <select aria-label="补牌位置" v-model="s.targetIndex" :disabled="!!s.continuation">
              <option value="">整副牌阵</option>
              <option v-for="(card, i) in s.result.cards" :key="i" :value="i">
                {{ card.position_cn }} · {{ card.name_cn }}
              </option>
            </select>
            <div class="at-row">
              <button class="at-d-btn" :disabled="!!s.continuation" @click="s.drawClarifier(0)">我来抽</button>
              <button class="at-d-btn" :disabled="!!s.continuation" @click="s.drawClarifier()">请你代抽</button>
              <button class="at-d-btn" :disabled="!!s.continuation" @click="s.offer = false">就到这里</button>
            </div>
          </div>
          <p v-if="s.continuation" role="status">
            {{ s.continuation === 'clarify' ? '正在为你细看补牌…' : '让我再看看这几张牌…' }}
          </p>
          <p v-if="s.additionError" role="alert">{{ s.additionError }}</p>
        </template>
      </div>
      <div v-if="interactive" class="at-row at-post-actions">
        <button
          v-if="s.result.followups.length < 3"
          class="at-d-btn"
          :disabled="!!s.continuation"
          @click="ask(s.questionDraft)"
        >
          再问一句（余 {{ 3 - s.result.followups.length }} 次）
        </button>
        <small v-else>三问已毕</small>
        <button
          v-if="!s.result.clarifier && s.result.mode !== 'daily' && !s.result.sensitive"
          class="at-d-btn"
          :disabled="!!s.continuation"
          @click="offer"
        >
          补抽一张
        </button>
      </div>
      <footer class="at-row at-scroll-foot">
        <div class="at-scroll-exports">
          <button class="at-d-btn" :disabled="s.exporting || s.result.streaming || s.result.interrupted" @click="s.download('png')">
            <Icon name="download" :size="15" /> 保存长图
          </button>
          <button class="at-d-btn" :disabled="s.exporting || s.result.streaming || s.result.interrupted" @click="s.download('txt')">
            <Icon name="download" :size="15" /> 保存文本
          </button>
        </div>
        <button class="at-d-btn primary ready" @click="s.fullScroll = false">回到情节</button>
      </footer>
    </article>
  </div>
</template>

<style scoped>
.at-conversation { background: linear-gradient(90deg, transparent, #06100e88); justify-content: end }
.at-conversation .at-full-scroll { width: min(46vw, 610px) }
@media (max-width: 840px) {
  .at-conversation { align-items: end; background: linear-gradient(transparent, #06100e99) }
  .at-conversation .at-full-scroll { width: 100%; max-height: min(64dvh, 100%) }
  .at-keyboard .at-conversation .at-full-scroll { max-height: 100% }
}
</style>
