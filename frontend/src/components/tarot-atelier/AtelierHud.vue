<script setup>
import { inject, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import Icon from './AtelierIcons.vue'
import { destinations } from '../../composables/useTarotAtelier.js'
import { isTarotHost, MAIN_ORIGIN } from '../../config/hosts.js'
const s = inject('atelier')
const router = useRouter()
const toggle = ref(null), drawer = ref(null)
function onBrandClick() {
  if (s.station !== 'overview') return s.go('overview')
  if (isTarotHost()) window.location.assign(MAIN_ORIGIN)
  else router.push('/')
}
watch(() => s.menu, open => {
  const target = open ? drawer.value?.querySelector('.chosen, button') : toggle.value
  target?.focus({ preventScroll: true })
}, { flush: 'post' })
</script>

<template>
  <header class="at-top">
    <button class="at-brand" aria-label="ARCANA 返回首页或观星阁" @click="onBrandClick">
      ARCANA<span class="at-rule"><Icon name="star" :size="16" /></span>
    </button>
    <div class="at-toolbar">
      <button class="at-round" :aria-label="s.muted ? '开启声音' : '静音'" @click="s.audio">
        <Icon :name="s.muted ? 'volume-off' : 'volume-on'" />
      </button>
      <button class="at-round at-room" aria-label="返回观星阁全景" @click="s.go('overview')"><Icon name="compass" /></button>
      <button ref="toggle" class="at-round" :aria-expanded="s.menu" aria-label="切换地点" @click="s.menu = !s.menu"><Icon :name="s.menu ? 'close' : 'menu'" /></button>
    </div>
  </header>

  <Transition name="at-fade">
    <div v-if="s.ready && s.station === 'overview'" class="at-overview">
      <div class="at-caption" aria-live="polite">
        <span class="at-rule"><Icon name="star" :size="18" /></span>
        <button @click="s.go(s.hover && s.hover !== 'master' ? s.hover : 'ritual')">{{ s.activeTitle }}</button>
        <p>{{ s.whisper }}</p>
      </div>
      <nav aria-label="观星阁">
        <button v-for="[id, title, icon] of destinations" :key="id" :class="{ chosen: s.hover === id }" @click="s.go(id)">
          <Icon :name="icon" :size="21" /><span>{{ title }}</span>
        </button>
      </nav>
    </div>
  </Transition>
  <template v-if="s.ready && s.station !== 'overview' && !s.inVeil && s.phase !== 'shuffle' && s.phase !== 'invoke'">
    <div v-if="!s.expanded" class="at-whisper" :class="{ important: s.notice || s.busy || s.revealCue }" role="status">{{ s.whisper }}</div>
    <div v-if="s.station === 'ritual' && ['pick','reveal'].includes(s.phase)" :key="s.phase" class="at-progress" :class="{ picking: s.phase === 'pick' }" aria-live="polite">
      <button v-if="s.phase === 'pick'" class="at-pick-next" @click="s.pickNext">
        <span>{{ s.prompt }}</span>
        <span class="at-touch-prompt">轻触选牌 · {{ s.drawn.length + 1 }} / {{ s.spread.card_count }}</span>
      </button>
      <p v-else>{{ s.prompt }}</p>
      <div class="at-track" v-if="s.spread.card_count > 1">
        <i v-for="n in s.spread.card_count" :key="n" :class="{ lit: n <= (s.phase === 'reveal' ? s.revealed : s.drawn.length) }" />
      </div>
    </div>
  </template>
  <div v-if="s.menu" class="at-scrim" @click.self="s.menu = false">
    <nav ref="drawer" class="at-panel at-menu" aria-label="切换地点">
      <button @click="s.go('overview')"><Icon name="compass" />林间观星阁</button>
      <button v-for="[id, title, icon] of destinations" :key="id" :class="{ chosen: s.station === id }" @click="s.go(id)">
        <Icon :name="icon" />{{ title }}<Icon name="chevron" :size="16" />
      </button>
    </nav>
  </div>
</template>
