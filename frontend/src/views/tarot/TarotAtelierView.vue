<script setup>
import { ref } from 'vue'
import { useTarotAtelier } from '../../composables/useTarotAtelier.js'
import AtelierHud from '../../components/tarot-atelier/AtelierHud.vue'
import RitualOverlay from '../../components/tarot-atelier/RitualOverlay.vue'
import DailyOverlay from '../../components/tarot-atelier/DailyOverlay.vue'
import YesNoOverlay from '../../components/tarot-atelier/YesNoOverlay.vue'
import CodexOverlay from '../../components/tarot-atelier/CodexOverlay.vue'
import JournalOverlay from '../../components/tarot-atelier/JournalOverlay.vue'
import OracleFolio from '../../components/tarot-atelier/OracleFolio.vue'
import WebglFallback from '../../components/tarot-atelier/WebglFallback.vue'
import '../../components/tarot-atelier/atelier.css'

const props = defineProps({ initialStation: { type: String, default: 'overview' } })
const overlays = { ritual: RitualOverlay, daily: DailyOverlay, yesno: YesNoOverlay, codex: CodexOverlay, journal: JournalOverlay }
const root = ref(null), canvas = ref(null)
const s = useTarotAtelier(props, root, canvas)
</script>

<template>
  <main ref="root" class="at-stage" :data-ready="s.ready" :data-stage="s.stage" :data-station="s.station"
    :data-phase="s.phase" :data-expanded="s.expanded" :data-full-scroll="s.fullScroll"
    :data-drawn="s.drawn.length" :data-revealed="s.revealed" :data-bgm-state="s.bgmState"
    :data-shuffle-beat="s.phase === 'shuffle' ? s.cue : ''"
    data-quality="high" data-draw-calls="0" data-triangles="0" data-fps="0" data-loaded-assets="0">
    <canvas ref="canvas" v-show="!s.fallback" aria-label="林间观星阁三维牌桌" />
    <WebglFallback v-if="s.fallback || (s.station === 'journal' && s.journalUnavailable)" />
    <div class="at-vignette" />
    <div v-if="!s.ready" class="at-loading" role="status">正在点亮观星阁…</div>
    <template v-else>
      <component :is="overlays[s.station]" v-if="overlays[s.station]" />
      <OracleFolio />
    </template>
    <AtelierHud />
  </main>
</template>
