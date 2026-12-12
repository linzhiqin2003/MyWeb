<script setup>
import { shuffleLine } from '../../three/atelier/shuffleScript.js'

defineProps({ spread: Object, beat: String })
defineEmits(['skip'])
</script>

<template>
  <section class="at-shuffle" aria-label="洗牌">
    <div aria-live="polite">
      <Transition name="at-line" appear>
        <p :key="beat">{{ shuffleLine(spread, beat) }}</p>
      </Transition>
    </div>
    <button @click="$emit('skip')">略过 ›</button>
  </section>
</template>
