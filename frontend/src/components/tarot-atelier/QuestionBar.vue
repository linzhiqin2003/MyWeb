<script setup>
import { computed, inject, onBeforeUnmount, onMounted, ref } from 'vue'
import Icon from './AtelierIcons.vue'

const s = inject('atelier')
const props = defineProps({ ritual: Boolean })
const selecting = computed(() => props.ritual && s.phase === 'select')
const veil = ref(null)
const input = ref(null)
let observer

function submit(event, browse = false) {
  if (event.isComposing || s.composing || event.keyCode === 229 || !s.cards.length) return
  input.value?.blur()
  if (props.ritual) s.submitQuestion(browse)
  else s.askYesNo()
}

// iOS can pan the visual viewport as well as shrink it. Keep the canvas at
// layout size and move only the subtitle band above the keyboard.
function measure() {
  const el = veil.value
  if (!el) return
  const viewport = window.visualViewport
  const stage = el.parentElement.getBoundingClientRect()
  const inset = viewport ? Math.max(0, stage.bottom - viewport.offsetTop - viewport.height) : 0
  el.style.bottom = inset + 'px'
  el.classList.toggle('at-keyboard', !!viewport && stage.height - viewport.height > 80)
  s.setDialogueBounds(el.getBoundingClientRect())
}
onMounted(() => {
  observer = new ResizeObserver(measure)
  observer.observe(veil.value)
  observer.observe(veil.value.parentElement)
  window.visualViewport?.addEventListener('resize', measure)
  window.visualViewport?.addEventListener('scroll', measure)
  measure()
})
onBeforeUnmount(() => {
  observer?.disconnect()
  window.visualViewport?.removeEventListener('resize', measure)
  window.visualViewport?.removeEventListener('scroll', measure)
  s.setDialogueBounds(null)
})
</script>

<template>
  <section ref="veil" class="at-veil" :aria-label="selecting ? '立阵' : '倾听'">
    <div class="at-veil-inner">
      <header class="at-listen">
        <span class="at-dialogue-speaker"><Icon name="star" :size="14" /><strong>塔罗师 LZQ</strong></span>
        <span class="at-dialogue-sep" aria-hidden="true" />
        <p role="status"><span v-for="(line, i) in s.whisper.match(/[^。]+。?/g)" :key="i">{{ line }}</span></p>
      </header>
      <slot v-if="selecting" />
      <template v-else>
        <input ref="input" v-model="s.question" class="at-inquiry" maxlength="320" aria-label="你的问题"
          :placeholder="ritual ? '写下此刻最挂心的事…' : '写下一个可以用是或否回答的问题'" enterkeyhint="done"
          @compositionstart="s.composing = true" @compositionend="s.composing = false" @keydown.enter="submit">
        <footer class="at-veil-actions">
          <button v-if="ritual" class="at-d-btn" :disabled="!s.spreads.length" @click="submit($event, true)">先看牌阵</button>
          <button class="at-d-btn primary ready" :disabled="!s.cards.length || (!ritual && !s.question.trim())" @click="submit">
            {{ ritual ? '请师立阵' : '求问' }} <Icon name="chevron" :size="16" />
          </button>
        </footer>
      </template>
    </div>
  </section>
</template>
