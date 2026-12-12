<script setup>
import { computed, inject, ref } from 'vue'
import Icon from './AtelierIcons.vue'

const s = inject('atelier')
const props = defineProps({ ritual: Boolean })
const selecting = computed(() => props.ritual && s.phase === 'select')
const input = ref(null)

function submit(event, browse = false) {
  if (event.isComposing || s.composing || event.keyCode === 229 || !s.cards.length) return
  input.value?.blur()
  if (props.ritual) s.submitQuestion(browse)
  else s.askYesNo()
}

</script>

<template>
  <section class="at-veil" :aria-label="selecting ? '立阵' : '倾听'">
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
