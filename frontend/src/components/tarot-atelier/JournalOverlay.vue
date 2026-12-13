<script setup>
import { inject } from 'vue'
import JournalControls from './JournalControls.vue'
import JournalFolio from './JournalFolio.vue'

const { reader } = inject('atelier')
</script>

<template>
  <JournalControls />
  <JournalFolio v-if="reader.folio && reader.current" />
</template>
