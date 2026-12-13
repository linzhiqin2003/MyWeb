<script setup>
import { inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Icon from './AtelierIcons.vue'
import InvocationCinema from './InvocationCinema.vue'
import ShuffleCinema from './ShuffleCinema.vue'
import QuestionBar from './QuestionBar.vue'

const s = inject('atelier')
const title = ref(null)
const index = ref(null)
const shortNames = { three_card: '时间之河', situation_action_outcome: '处境行动', celtic_cross: '凯尔特' }
function outside(event) {
  if (s.indexOpen && !index.value?.contains(event.target) && !title.value?.contains(event.target))
    s.indexOpen = false
}
watch(
  () => s.indexOpen,
  (open) => {
    if (open) index.value?.querySelector('[aria-current=true]')?.focus({ preventScroll: true })
    else if (document.activeElement === document.body) title.value?.focus({ preventScroll: true })
  },
  { flush: 'post' },
)
onMounted(() => document.addEventListener('pointerdown', outside, true))
onBeforeUnmount(() => document.removeEventListener('pointerdown', outside, true))
</script>

<template>
  <QuestionBar v-if="s.inVeil" ritual>
    <div class="at-switcher">
      <button aria-label="上一副牌阵" @click="s.cycleSpread(-1)"><Icon name="chevron" :size="20" /></button>
      <button
        ref="title"
        class="at-formation"
        :aria-expanded="s.indexOpen"
        aria-controls="at-spread-index"
        @click="s.indexOpen = !s.indexOpen"
      >
        {{ s.spread.name_cn }} <span>· {{ s.spread.card_count }} 张</span>
      </button>
      <button aria-label="下一副牌阵" @click="s.cycleSpread(1)"><Icon name="chevron" :size="20" /></button>
    </div>
    <footer class="at-veil-actions">
      <button class="at-d-btn" @click="s.editQuestion">
        <span class="at-long">{{ s.question.trim() ? '修改问题' : '写下问题' }}</span>
        <span class="at-short">{{ s.question.trim() ? '改问' : '写问题' }}</span>
      </button>
      <label v-if="s.spread.allow_reversed !== false">
        <input type="checkbox" v-model="s.allow" /><span><span class="at-long">允许</span>逆位</span>
      </label>
      <button v-if="!s.question.trim() && !s.silent" class="at-d-btn primary ready" @click="s.contemplate">
        默念一问
      </button>
      <button v-else class="at-d-btn primary ready" @click="s.shuffle">
        <Icon name="star" :size="15" />启烛起阵
      </button>
    </footer>
    <nav v-if="s.indexOpen" ref="index" id="at-spread-index" class="at-spread-index" aria-label="牌阵索引">
      <button
        v-for="item in s.spreads"
        :key="item.name"
        :aria-current="s.spread === item"
        :aria-label="item.name_cn + ' · ' + item.card_count + ' 张'"
        @click="s.choose(item)"
      >
        {{ shortNames[item.name] || item.name_cn }} <small>{{ item.card_count }} 张</small>
      </button>
    </nav>
  </QuestionBar>
  <ShuffleCinema v-else-if="s.phase === 'shuffle'" :beat="s.cue" :spread="s.spread" @skip="s.skipShuffle" />
  <InvocationCinema v-else-if="s.phase === 'invoke'" />
  <div v-else-if="!s.expanded" class="at-actions" :class="{ 'at-picking': s.phase === 'pick' }">
    <button v-if="s.drawn.length && !s.drawn.some((item) => item.queued || item.revealed)" @click="s.undo()">
      撤销上张
    </button>
    <button v-if="s.phase === 'reveal'" :disabled="s.drawn.every((item) => item.queued)" @click="s.revealAll">
      <Icon name="eye" :size="19" />全部翻开
    </button>
    <template v-if="s.phase === 'reading'">
      <button v-if="s.result" @click="s.reopenStory"><Icon name="book" :size="19" />继续解读情节</button>
      <button v-else disabled>聆听神谕…</button>
      <button v-if="s.result" @click="s.restart">再问一次</button>
    </template>
  </div>
</template>
