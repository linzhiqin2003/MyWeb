<script setup>
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { progressLabel } from '../../three/atelier/invocationScript.js'
import { subtitlePages } from '../../three/atelier/storyScript.js'
import OracleStage from './OracleStage.vue'
import Icon from './AtelierIcons.vue'

const s = inject('atelier')
const typedLength = ref(0)
const dialogue = ref(null)
const body = ref(null)
let timer,
  observer,
  followText = true
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const beat = computed(() => s.currentBeat)
const page = ref(0)
const pages = computed(() => subtitlePages(beat.value?.text || ''))
const fullText = computed(() => pages.value[page.value] || '')
const more = computed(() => page.value + 1 < pages.value.length)
const waiting = computed(
  () => s.result?.streaming && s.storyIndex === s.storyBeats.length - 1 && !more.value && !isTyping.value,
)
const label = computed(() => progressLabel(beat.value, s.storyIndex, s.storyBeats.length, s.result?.streaming))
watch([waiting, () => s.expanded, () => s.fullScroll], ([atEnd, expanded, full]) => {
  s.waitForBeat(!!atEnd && expanded && !full)
})
const displayed = computed(() => fullText.value.slice(0, typedLength.value))
const isTyping = computed(() => Boolean(s.expanded && beat.value && typedLength.value < fullText.value.length))
const isLast = computed(
  () => !more.value && !s.result?.streaming && s.storyBeats.length > 0 && s.storyIndex >= s.storyBeats.length - 1,
)
function stopTimer() {
  clearTimeout(timer)
  s.setSpeaking(false)
}

function typeNext() {
  if (!isTyping.value || s.clarifying || s.paused || s.fullScroll || document.hidden) return
  const text = fullText.value
  const i = typedLength.value
  const mark = text.startsWith('——', i) ? '——' : text[i]
  const pause = '，、；'.includes(mark)
    ? 110
    : '。！？'.includes(mark)
      ? 240
      : mark === '——' || mark === '…'
        ? 180
        : 0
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
  typedLength.value = s.instantOpening && beat.value?.kind === 'opening' ? fullText.value.length : 0
  followText = true
  if (body.value) body.value.scrollTop = 0
  resumeTyping()
}

function continueReading() {
  s.asking = true
  s.fullScroll = true
}

function advance() {
  if (!s.expanded || s.clarifying || !beat.value) return
  if (isTyping.value) {
    typedLength.value = fullText.value.length
    stopTimer()
    return
  }
  if (more.value) page.value++
  else if (!isLast.value) s.stepStory(1)
}

function onScroll({ target }) {
  followText = target.scrollTop + target.clientHeight >= target.scrollHeight - 4
}

function onKey(e) {
  if ((e.repeat && (e.key === 'Enter' || e.key === ' ')) || s.clarifying || !s.expanded || s.menu || s.fullScroll || e.isComposing || e.defaultPrevented) return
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

watch(
  () => beat.value?.id,
  () => {
    page.value = 0
  },
)
watch([() => s.expanded, () => beat.value?.id, fullText, page], beginTyping, { immediate: true, flush: 'post' })
watch([() => s.paused, () => s.fullScroll, () => s.clarifying], resumeTyping)
watch(
  dialogue,
  (element) => {
    observer?.disconnect()
    if (element) {
      const paragraph = body.value.querySelector('p')
      observer = new ResizeObserver(() => {
        if (body.value && followText && isTyping.value) body.value.scrollTop = body.value.scrollHeight
      })
      observer.observe(paragraph)
      observer.observe(element)
    }
  },
  { flush: 'post' },
)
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
      v-if="s.result && s.expanded && beat && !s.clarifying"
      ref="dialogue"
      class="at-dialogue"
      :data-beat="beat.kind"
      :data-linked="beat.card_indices?.join(',')"
      :inert="s.fullScroll"
      :class="{ 'at-finale': isLast && !isTyping }"
      aria-label="塔罗师解读字幕"
      @click="advance"
    >
      <div class="at-dialogue-inner">
        <header class="at-dialogue-head">
          <div class="at-dialogue-speaker">
            <Icon name="star" :size="13" />
            <strong>{{ s.result.offline ? '离线牌典参考' : '塔罗师 LZQ' }}</strong>
            <span class="at-dialogue-sep" aria-hidden="true" />
            <span class="at-dialogue-badge">{{ beat.badge }}</span>
            <small v-if="beat.cardLabel" :class="{ reverse: beat.reversed }">{{ beat.cardLabel }}</small>
          </div>
          <div class="at-dialogue-meta" @click.stop>
            <label class="at-beat-choice" :class="{ always: s.result.streaming || s.storyBeats.length > 7 }">
              <span>{{ label }}</span
              ><Icon name="chevron" :size="13" />
              <select
                aria-label="选择解读情节"
                :value="s.storyIndex"
                @change="s.jumpStory(Number($event.target.value))"
              >
                <option v-for="(item, i) in s.storyBeats" :key="item.id" :value="i">
                  {{ i + 1 }} · {{ item.badge }}
                </option>
              </select>
            </label>
            <span v-if="!s.result.streaming && s.storyBeats.length <= 7" class="at-dialogue-step"
              >{{ label }}</span
            >
            <button class="at-dialogue-close" aria-label="收起字幕赏牌" @click="s.closeStory">
              <Icon name="close" :size="15" />
            </button>
          </div>
        </header>

        <div ref="body" class="at-dialogue-body" @scroll="onScroll" @click.stop>
          <p>{{ displayed }}<span v-if="isTyping" class="at-caret" aria-hidden="true" /></p>
        </div>

        <footer class="at-dialogue-foot" @click.stop>
          <div v-if="!s.result.streaming && s.storyBeats.length <= 7" class="at-dialogue-pips" role="group" aria-label="情节进度">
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
            <button class="at-d-btn" @click="s.fullScroll = true">全文</button>
            <button
              v-if="s.storyIndex > 0 && (!isLast || isTyping)"
              class="at-d-btn at-d-prev"
              @click="s.stepStory(-1)"
            >
              上一句
            </button>
            <button
              v-if="!isLast || isTyping"
              class="at-subtitle-cue"
              :class="{ ready: !isTyping }"
              @click="advance"
            >
              <span v-if="waiting && s.awaitingBeat" role="status">让我再看看。</span>
              <template v-else>
                <span class="at-cue-desktop">按空格或点击继续</span>
                <span class="at-cue-touch">轻触继续</span>
              </template>
              <Icon name="chevron" :size="13" />
            </button>
            <template v-else>
              <button class="at-d-btn" @click="s.replayStory">重播</button>
              <button
                v-if="s.result.schema_version === 3 && s.result.reading_id && !s.result.support?.crisis"
                class="at-d-btn"
                @click="continueReading"
              >
                {{
                  s.result.sensitive || s.result.clarifier || s.result.mode === 'daily' ? '烛下续谈' : '续问与补牌'
                }}
              </button>
              <button
                v-else-if="s.station !== 'daily' && !s.result.support?.crisis"
                class="at-d-btn"
                @click="s.restart"
              >
                再问一次
              </button>
              <button class="at-d-btn primary ready" @click="s.go('overview')">
                离席 <Icon name="chevron" :size="14" />
              </button>
            </template>
          </div>
        </footer>
      </div>
    </section>
  </Transition>

  <section v-if="s.clarifying" class="at-shuffle" role="status"><div><p>再请一张。</p></div></section>
  <OracleStage v-if="s.result && s.fullScroll" />
</template>
