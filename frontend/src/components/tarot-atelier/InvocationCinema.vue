<script setup>
import { inject } from 'vue'
const s = inject('atelier')
</script>

<template>
  <!-- Measure the actual future subtitle band before the camera moves into it. -->
  <div class="at-dialogue at-reading-probe" data-beat="opening" aria-hidden="true" />
  <section class="at-shuffle at-invoke" aria-label="星象启示">
    <div aria-live="polite">
      <Transition name="at-line" mode="out-in" appear><p :key="s.invocation">{{ s.invocation }}</p></Transition>
    </div>
    <button v-if="s.canSkip" @click="s.skipInvocation">略过 ›</button>
  </section>
</template>

<style scoped>
.at-reading-probe { visibility: hidden; pointer-events: none }
.at-invoke button { min-width: 64px; min-height: 44px }
.at-invoke p { text-align: center; text-wrap: balance }
@media (prefers-reduced-motion: reduce) {
  .at-stage .at-invoke p { animation: dissolve .35s ease-out both !important }
  @keyframes dissolve { from { opacity: 0 } to { opacity: 1 } }
}
</style>
