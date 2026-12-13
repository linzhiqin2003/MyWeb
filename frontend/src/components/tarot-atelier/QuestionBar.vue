<script setup>
import { computed, inject, ref, watch } from 'vue'
import Icon from './AtelierIcons.vue'

const s = inject('atelier')
const props = defineProps({ ritual: Boolean })
const selecting = computed(() => props.ritual && s.phase === 'select')
const framing = computed(() => props.ritual && s.phase === 'frame' && s.framing)
const pondering = computed(() => props.ritual && s.phase === 'listen' && s.intakePending)
const input = ref(null)
const note = ref(null)

function submit(event, browse = false) {
  if (event.isComposing || s.composing || event.keyCode === 229 || !s.cards.length) return
  input.value?.blur()
  if (props.ritual) s.submitQuestion(browse)
  else s.askYesNo()
}

watch(
  [() => s.phase, pondering],
  ([next, waiting], [previous, wasWaiting]) => {
    if (next === 'frame') note.value?.focus({ preventScroll: true })
    if (next === 'listen' && !waiting && (['select', 'frame'].includes(previous) || wasWaiting)) {
      input.value?.focus({ preventScroll: true })
    }
  },
  { flush: 'post' },
)
</script>

<template>
  <section
    class="at-veil"
    :class="{ 'at-framing': framing, 'at-pondering': pondering, 'at-urgent': framing?.crisis, 'at-long-note': !pondering && s.notice.length > 31 }"
    :aria-label="selecting ? '立阵' : framing ? '轻梳理' : pondering ? '凝神听问' : '倾听'"
  >
    <div class="at-veil-inner">
      <header class="at-listen">
        <span class="at-dialogue-speaker"><Icon name="star" :size="14" /><strong>塔罗师 LZQ</strong></span>
        <span class="at-dialogue-sep" aria-hidden="true" />
        <p ref="note" :key="s.whisper" class="at-listen-text" :role="framing?.crisis ? 'alert' : 'status'" tabindex="-1">
          {{ s.whisper }}
        </p>
      </header>
      <slot v-if="selecting" />
      <template v-else-if="framing">
        <div v-if="!framing.crisis" class="at-reframes" aria-label="换个问法">
          <button v-for="line in framing.reframes" :key="line" @click="s.adoptQuestion(line)">
            <span>{{ line }}</span>
            <small>采纳此问 <Icon name="chevron" :size="13" /></small>
          </button>
        </div>
        <footer class="at-veil-actions">
          <button class="at-d-btn" @click="s.editQuestion">修改问题</button>
          <button v-if="!framing.crisis" class="at-d-btn primary" @click="s.adoptQuestion()">就按原话立阵</button>
        </footer>
      </template>
      <template v-else-if="pondering">
        <div class="at-ponder" role="status" aria-live="polite" aria-busy="true">
          <p class="at-ponder-quote">「{{ s.question.trim() }}」</p>
          <span class="at-ponder-rail" aria-hidden="true"><i /></span>
        </div>
        <footer class="at-veil-actions">
          <button class="at-d-btn primary" @click="s.cancelIntake">改写问题</button>
        </footer>
      </template>
      <template v-else>
        <input
          ref="input"
          v-model="s.question"
          class="at-inquiry"
          maxlength="320"
          aria-label="你的问题"
          :placeholder="ritual ? '写下此刻最挂心的事…' : '写下一个可以用是或否回答的问题'"
          enterkeyhint="done"
          @compositionstart="s.composing = true"
          @compositionend="s.composing = false"
          @keydown.enter="submit"
        />
        <footer class="at-veil-actions">
          <button v-if="ritual" class="at-d-btn" :disabled="!s.spreads.length" @click="submit($event, true)">
            先看牌阵
          </button>
          <button
            class="at-d-btn primary ready"
            :aria-busy="s.intakePending"
            :disabled="s.intakePending || !s.cards.length || (!ritual && !s.question.trim())"
            @click="submit"
          >
            {{ !ritual ? '求问' : s.intakePending ? '倾听中…' : s.question.trim() ? '请师立阵' : '只在心里默念' }}
            <Icon name="chevron" :size="16" />
          </button>
        </footer>
      </template>
    </div>
  </section>
</template>
