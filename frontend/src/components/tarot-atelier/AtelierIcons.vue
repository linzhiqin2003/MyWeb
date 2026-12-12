<script setup>
defineProps({ name: { type: String, required: true }, size: { type: Number, default: 22 } })
const paths = {
  compass: 'M12 2 21 7v10l-9 5-9-5V7z M12 2v10l9 5M3 17l9-5 M7 14.7V10l5-2.8 5 2.8v4.7',
  cards: 'M9 3h11v17H9z M6 5 2 7l4 14 3-1 M14.5 7l2.5 4.5-2.5 4.5-2.5-4.5z',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0 M12 1v4m0 14v4M1 12h4m14 0h4M4.2 4.2 7 7m10 10 2.8 2.8m0-15.6L17 7M7 17l-2.8 2.8',
  scale: 'M12 2v18M7 21h10M3 6h18M5 6l-4 9h8zM19 6l-4 9h8zM1 15q4 5 8 0m6 0q4 5 8 0',
  book: 'M12 6Q7 3 2 4v14q5-1 10 2 5-3 10-2V4q-5-1-10 2v14 M6 8l2 .5m8 0 2-.5',
  archive: 'M3 3h18v18H3zM3 12h18M12 3v18M6.5 7h2m7 0h2m-11 9h2m7 0h2',
  'volume-on': 'M2 9h4l6-5v16l-6-5H2z M16 7q5 5 0 10M19 3q8 9 0 18',
  'volume-off': 'M2 9h4l6-5v16l-6-5H2z M16 9l6 6m0-6-6 6',
  eye: 'M1 12q11-16 22 0-11 16-22 0M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  close: 'M5 5l14 14M19 5 5 19', download: 'M12 2v14l-5-5m5 5 5-5M3 16v5h18v-5',
  rotate: 'M20 10a8 8 0 1 0-1 7m1-13v6h-6', chevron: 'M9 5l7 7-7 7',
  'arrow-left': 'M21 12H3m7-7-7 7 7 7', menu: 'M4 6h16M4 12h16M4 18h16',
  star: 'm12 1 1.3 9.7L23 12l-9.7 1.3L12 23l-1.3-9.7L1 12l9.7-1.3zM5 5l5 5m4 4 5 5M5 19l5-5m4-4 5-5',
}
</script>

<template>
  <svg :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path :d="paths[name]" />
  </svg>
</template>
