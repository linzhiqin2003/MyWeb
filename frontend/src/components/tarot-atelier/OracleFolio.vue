<script setup>
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Icon from './AtelierIcons.vue'

const s = inject('atelier')
const sourceLabel = { ai: 'DeepSeek 解读', server_fallback: '服务器牌义解读', offline: '离线牌义解读' }
const typedLength = ref(0)
const dialogue = ref(null)
const body = ref(null)
let timer, observer, followText = true
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const beat = computed(() => s.currentBeat)
const fullText = computed(() => beat.value?.text || '')
const displayed = computed(() => fullText.value.slice(0, typedLength.value))
const isTyping = computed(() => Boolean(s.expanded && beat.value && typedLength.value < fullText.value.length))
const isLast = computed(() => s.storyBeats.length > 0 && s.storyIndex >= s.storyBeats.length - 1)
function stopTimer() {
  clearTimeout(timer)
  s.setSpeaking(false)
}

function typeNext() {
  if (!isTyping.value || s.paused || s.fullScroll || document.hidden) return
  const text = fullText.value
  const i = typedLength.value
  const mark = text.startsWith('——', i) ? '——' : text[i]
  const pause = '，、；'.includes(mark) ? 110 : '。！？'.includes(mark) ? 240 : mark === '——' || mark === '…' ? 180 : 0
  typedLength.value += mark.length
  if (pause || !isTyping.value) s.setSpeaking(false)
  else s.setSpeaking(true)
  if (pause && isTyping.value) {
    const remaining = text.slice(typedLength.value).replace(/[。！？…」』]+$/, '')
    s.triggerSpeakPulse(!/[，、；。！？…]|——/.test(remaining))
  }
  if (isTyping.value) timer = setTimeout(typeNext, 32 + pause)
}

function resumeTyping() {
  stopTimer()
  if (motion.matches) typedLength.value = fullText.value.length
  else typeNext()
}

function beginTyping() {
  typedLength.value = 0
  followText = true
  if (body.value) body.value.scrollTop = 0
  resumeTyping()
}

function advance() {
  if (!s.expanded || !beat.value) return
  if (isTyping.value) {
    typedLength.value = fullText.value.length
    stopTimer()
    return
  }
  if (!isLast.value) s.stepStory(1)
}

function onScroll({ target }) {
  followText = target.scrollTop + target.clientHeight >= target.scrollHeight - 4
}

function onKey(e) {
  if (!s.expanded || s.menu || s.fullScroll || e.isComposing || e.defaultPrevented) return
  if (e.target.matches?.('select, input, textarea, [contenteditable]')) return
  if (e.target.closest?.('button') && (e.key === ' ' || e.key === 'Enter')) return
  if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') {
    e.preventDefault()
    advance()
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault()
    s.stepStory(-1)
  }
}

watch([() => s.expanded, beat], beginTyping, { immediate: true, flush: 'post' })
watch([() => s.paused, () => s.fullScroll], resumeTyping)
watch(dialogue, element => {
  observer?.disconnect()
  if (element) {
    const paragraph = body.value.querySelector('p')
    observer = new ResizeObserver(() => {
      if (body.value && followText && isTyping.value) body.value.scrollTop = body.value.scrollHeight
    })
    observer.observe(paragraph)
    observer.observe(element)
  }
}, { flush: 'post' })
onMounted(() => {
  window.addEventListener('keydown', onKey)
  document.addEventListener('visibilitychange', resumeTyping)
  motion.addEventListener('change', resumeTyping)
})
onBeforeUnmount(() => {
  stopTimer()
  observer?.disconnect()
  window.removeEventListener('keydown', onKey)
  document.removeEventListener('visibilitychange', resumeTyping)
  motion.removeEventListener('change', resumeTyping)
})
</script>

<template>
  <!-- Subtle top atmospheric letterbox edge during 3D story cutscene -->
  <div v-if="s.result && s.expanded" class="at-cinema-bars" aria-hidden="true" />

  <!-- Feathered Cinema Subtitle Band (no hard box, click/space to advance) -->
  <Transition name="at-fade">
    <section
      v-if="s.result && s.expanded && beat"
      ref="dialogue"
      class="at-dialogue"
      :class="{ 'at-finale': isLast && !isTyping }"
      aria-label="塔罗师解读字幕"
      @click="advance"
    >
      <div class="at-dialogue-inner">
        <header class="at-dialogue-head">
          <div class="at-dialogue-speaker">
            <Icon name="star" :size="13" />
            <strong>塔罗师 LZQ</strong>
            <span class="at-dialogue-sep" aria-hidden="true" />
            <span class="at-dialogue-badge">{{ beat.badge }}</span>
            <small v-if="beat.cardLabel" :class="{ reverse: beat.reversed }">{{ beat.cardLabel }}</small>
          </div>
          <div class="at-dialogue-meta" @click.stop>
            <label class="at-beat-choice">
              {{ s.storyIndex + 1 }} / {{ s.storyBeats.length }} ﹀
              <select aria-label="选择解读情节" :value="s.storyIndex" @change="s.jumpStory(Number($event.target.value))">
                <option v-for="(item, i) in s.storyBeats" :key="item.id" :value="i">{{ i + 1 }} · {{ item.badge }}</option>
              </select>
            </label>
            <span class="at-dialogue-step">{{ s.storyIndex + 1 }} / {{ s.storyBeats.length }}</span>
            <button class="at-dialogue-close" aria-label="收起字幕赏牌" @click="s.closeStory">
              <Icon name="close" :size="15" />
            </button>
          </div>
        </header>

        <div ref="body" class="at-dialogue-body" @scroll="onScroll" @click.stop>
          <p>{{ displayed }}<span v-if="isTyping" class="at-caret" aria-hidden="true" /></p>
        </div>

        <footer class="at-dialogue-foot" @click.stop>
          <div class="at-dialogue-pips" role="group" aria-label="情节进度">
            <button
              v-for="(item, idx) in s.storyBeats"
              :key="item.id"
              class="at-pip"
              :class="{ active: idx === s.storyIndex, passed: idx < s.storyIndex }"
              :aria-current="idx === s.storyIndex ? 'step' : undefined"
              :aria-label="`第 ${idx + 1} 幕：${item.badge}`"
              @click="s.jumpStory(idx)"
            />
          </div>

          <div class="at-dialogue-controls">
            <button v-if="s.storyIndex > 0 && (!isLast || isTyping)" class="at-d-btn at-d-prev" @click="s.stepStory(-1)">上一句</button>
            <button v-if="!isLast || isTyping" class="at-subtitle-cue" :class="{ ready: !isTyping }" @click="advance">
              <span class="at-cue-desktop">按空格或点击继续</span>
              <span class="at-cue-touch">轻触继续</span>
              <Icon name="chevron" :size="13" />
            </button>
            <template v-else>
              <button class="at-d-btn" @click="s.fullScroll = true">全文</button>
              <button class="at-d-btn" @click="s.replayStory">重播</button>
              <button v-if="s.station !== 'daily'" class="at-d-btn" @click="s.restart">再问一次</button>
              <button class="at-d-btn primary ready" @click="s.go('overview')">
                离席 <Icon name="chevron" :size="14" />
              </button>
            </template>
          </div>
        </footer>
      </div>
    </section>
  </Transition>

  <!-- On-demand full reading parchment modal (only when user clicks 全文) -->
  <div v-if="s.result && s.fullScroll" class="at-scrim at-modal-wrap" @click.self="s.fullScroll = false">
    <article class="at-panel at-full-scroll" role="dialog" aria-modal="true" aria-label="神谕全文">
      <header class="at-row">
        <h2>{{ s.result.spreadNameCn }}</h2>
        <button class="at-icon" aria-label="关闭全文" @click="s.fullScroll = false"><Icon name="close" /></button>
      </header>
      <div class="at-scroll">
        <small v-if="sourceLabel[s.result.source]">{{ sourceLabel[s.result.source] }}</small>
        <p class="at-muted">{{ s.result.question }}</p>
        <h3 v-if="s.verdict || s.tone">{{ s.verdict || s.tone }}</h3>
        <p v-if="s.result.opening && s.result.opening !== s.result.summary">{{ s.result.opening }}</p>
        <p v-if="s.result.summary" class="at-gold">{{ s.result.summary }}</p>
        <template v-if="s.result.schema === 2">
          <p v-for="line in s.result.beats" :key="line.cardIndex">{{ line.text }}</p>
          <p v-if="s.result.synthesis">{{ s.result.synthesis }}</p>
        </template>
        <p v-else>{{ s.result.interpretation }}</p>
        <h3 v-if="s.result.advice">临别建议</h3>
        <p>{{ s.result.advice }}</p>
        <details v-for="({ card, reversed }, i) in s.drawn" :key="i">
          <summary>{{ s.result.cards[i]?.position_cn }}　{{ card.name_cn || card.name }} <small :class="{ reverse: reversed }">{{ reversed ? '逆位' : '正位' }}</small></summary>
          <p>{{ (reversed ? card.meanings_shadow : card.meanings_light)?.join('。') }}</p>
        </details>
      </div>
      <footer class="at-row at-scroll-foot">
        <div class="at-scroll-exports">
          <button class="at-d-btn" :disabled="s.exporting" @click="s.download('png')"><Icon name="download" :size="15" /> 保存长图</button>
          <button class="at-d-btn" :disabled="s.exporting" @click="s.download('txt')"><Icon name="download" :size="15" /> 保存文本</button>
        </div>
        <button class="at-d-btn primary ready" @click="s.fullScroll = false">回到情节</button>
      </footer>
    </article>
  </div>
</template>
