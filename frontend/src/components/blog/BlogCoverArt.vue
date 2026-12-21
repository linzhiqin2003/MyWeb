<script setup>
import { computed } from 'vue'
import { pickArtworkVariant } from '../../utils/blogFormat'

const props = defineProps({
  post: { type: Object, required: true },
  isDark: { type: Boolean, default: false },
  variantOverride: { type: Number, default: null },
  /** 'card' (400x320) or 'wide' (840x320 cinematic article hero) */
  format: { type: String, default: 'card' },
  /** Enable subtle SVG line-draw entrance and whisper-slow ambient drift */
  animated: { type: Boolean, default: true },
})

const variant = computed(() => {
  if (typeof props.variantOverride === 'number') return props.variantOverride % 6
  return pickArtworkVariant(props.post, 6)
})

const isWide = computed(() => props.format === 'wide')
const vbW = computed(() => (isWide.value ? 840 : 400))
const vbH = 320

const uid = computed(
  () => `art-${props.post?.id ?? 'x'}-${variant.value}-${props.format}-${props.isDark ? 'd' : 'l'}`
)

const palette = computed(() =>
  props.isDark
    ? {
        bg0: '#101012',
        bg1: '#18181B',
        planeLight: '#27272A',
        planeMid: '#1C1C1F',
        planeDeep: '#09090B',
        lineStrong: '#E4E4E7',
        lineMid: '#71717A',
        lineSoft: '#3F3F46',
      }
    : {
        bg0: '#F4F4F5',
        bg1: '#E8E9EC',
        planeLight: '#FAFAFB',
        planeMid: '#DFDFE4',
        planeDeep: '#C2C4CB',
        lineStrong: '#18181B',
        lineMid: '#71717A',
        lineSoft: '#C6C8CE',
      }
)

// Optical interference wave paths (adapts smoothly to card 400px or wide 840px)
const wavePaths = computed(() => {
  const paths = []
  const count = isWide.value ? 30 : 24
  const w = vbW.value
  const cx1 = w * 0.32
  const cx2 = w * 0.68
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1)
    const yStart = 36 + t * 248
    const yEnd = 284 - t * 248
    const c1x = cx1 + Math.sin(t * Math.PI) * (isWide.value ? 64 : 32)
    const c1y = 148 + (t - 0.5) * 96
    const c2x = cx2 - Math.sin(t * Math.PI) * (isWide.value ? 64 : 32)
    const c2y = 172 - (t - 0.5) * 96
    const opacity = (0.16 + Math.sin(t * Math.PI) * 0.56).toFixed(2)
    paths.push({
      d: `M -12 ${yStart.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${w + 12} ${yEnd.toFixed(1)}`,
      opacity,
      delay: `${(i * 18).toFixed(0)}ms`,
    })
  }
  return paths
})

const arcRadii = [34, 58, 82, 108, 134, 162, 192, 224, 258]
const meridianLines = computed(() => (isWide.value ? [-7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7] : [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5]))
const parallelY = [174, 184, 198, 216, 240, 272, 314]
const horizonBands = [
  { y: 112, h: 1.2, o: 0.22 },
  { y: 132, h: 1.2, o: 0.34 },
  { y: 154, h: 1.4, o: 0.48 },
  { y: 178, h: 1.6, o: 0.64 },
  { y: 205, h: 1.8, o: 0.78 },
  { y: 235, h: 2.0, o: 0.9 },
]
</script>

<template>
  <div
    class="blog-art-frame relative w-full h-full overflow-hidden select-none"
    :class="{ 'is-animated': animated }"
    :style="{ backgroundColor: palette.bg0 }"
  >
    <img
      v-if="post.cover_image"
      :src="post.cover_image"
      :alt="post.title"
      loading="lazy"
      class="blog-art-media w-full h-full object-cover"
    />

    <!-- Variant 0: Architectural Concrete Planes + Drafting Compass Arc -->
    <svg
      v-else-if="variant === 0"
      :viewBox="`0 0 ${vbW} ${vbH}`"
      preserveAspectRatio="xMidYMid slice"
      class="blog-art-media w-full h-full block"
      aria-hidden="true"
    >
      <defs>
        <linearGradient :id="`${uid}-bg`" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" :stop-color="palette.bg0" />
          <stop offset="100%" :stop-color="palette.bg1" />
        </linearGradient>
        <linearGradient :id="`${uid}-p1`" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" :stop-color="palette.planeLight" />
          <stop offset="100%" :stop-color="palette.planeMid" />
        </linearGradient>
        <linearGradient :id="`${uid}-p2`" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" :stop-color="palette.planeMid" />
          <stop offset="100%" :stop-color="palette.planeDeep" />
        </linearGradient>
      </defs>
      <rect :width="vbW" :height="vbH" :fill="`url(#${uid}-bg)`" />

      <!-- Quiet architectural drafting grid & datum lines -->
      <g class="art-fade-in" fill="none" :stroke="palette.lineSoft" stroke-width="0.75" opacity="0.7">
        <line :x1="vbW * 0.56" y1="0" :x2="vbW * 0.56" y2="320" stroke-dasharray="3 5" />
        <line x1="0" y1="154" :x2="vbW" y2="154" stroke-dasharray="3 5" />
      </g>

      <!-- Upper-right calm orbital drafting compass (gives balanced editorial gravity + living motion) -->
      <g :transform="`translate(${vbW * 0.72} 112)`">
        <circle cx="0" cy="0" r="68" :fill="palette.planeLight" opacity="0.52" />
        <g class="art-orbit-gentle" fill="none">
          <circle cx="0" cy="0" r="68" :stroke="palette.lineMid" stroke-width="0.75" opacity="0.32" />
          <circle cx="0" cy="0" r="102" :stroke="palette.lineMid" stroke-width="0.75" stroke-dasharray="5 6" opacity="0.28" />
          <circle cx="68" cy="0" r="2.6" :fill="palette.lineStrong" opacity="0.62" />
          <circle cx="-102" cy="0" r="2" :fill="palette.lineMid" opacity="0.5" />
        </g>
        <!-- Crisp architectural registration crosshair -->
        <g :stroke="palette.lineStrong" stroke-width="0.75" opacity="0.38">
          <line x1="-7" y1="0" x2="7" y2="0" />
          <line x1="0" y1="-7" x2="0" y2="7" />
        </g>
      </g>

      <!-- Sculptural folded architectural planes -->
      <g class="art-drift-slow">
        <polygon :points="`0,36 ${vbW * 0.56},154 ${vbW * 0.56},320 0,320`" :fill="`url(#${uid}-p1)`" />
        <polygon :points="`0,36 ${vbW * 0.56},154 0,214`" :fill="palette.planeLight" opacity="0.72" />
        <polygon :points="`0,214 ${vbW * 0.56},154 ${vbW * 0.56},176 0,256`" :fill="palette.planeDeep" opacity="0.58" />
        <polygon :points="`${vbW * 0.39},320 ${vbW * 0.82},164 ${vbW},206 ${vbW},320`" :fill="`url(#${uid}-p2)`" />
        <polygon :points="`${vbW * 0.39},320 ${vbW * 0.82},164 ${vbW * 0.82},320`" :fill="palette.planeLight" opacity="0.88" />
      </g>

      <!-- Crisp one-shot drafting hairlines -->
      <g fill="none">
        <line class="art-draw-line" x1="0" y1="36" :x2="vbW * 0.56" y2="154" :stroke="palette.lineStrong" stroke-width="0.95" opacity="0.38" pathLength="1" />
        <line class="art-draw-line" style="--draw-delay: 160ms" :x1="vbW * 0.56" y1="154" :x2="vbW * 0.56" y2="320" :stroke="palette.lineMid" stroke-width="0.8" opacity="0.48" pathLength="1" />
        <line class="art-draw-line" style="--draw-delay: 260ms" :x1="vbW * 0.39" y1="320" :x2="vbW * 0.82" y2="164" :stroke="palette.lineStrong" stroke-width="0.95" opacity="0.4" pathLength="1" />
        <line class="art-draw-line" style="--draw-delay: 340ms" :x1="vbW * 0.82" y1="164" :x2="vbW * 0.82" y2="320" :stroke="palette.lineMid" stroke-width="0.8" opacity="0.5" pathLength="1" />
        <circle :cx="vbW * 0.56" cy="154" r="2.2" :fill="palette.lineStrong" opacity="0.46" />
        <circle :cx="vbW * 0.82" cy="164" r="2.2" :fill="palette.lineStrong" opacity="0.46" />
      </g>
    </svg>

    <!-- Variant 1: Nested Isometric Wireframe Cube -->
    <svg
      v-else-if="variant === 1"
      :viewBox="`0 0 ${vbW} ${vbH}`"
      preserveAspectRatio="xMidYMid slice"
      class="blog-art-media w-full h-full block"
      aria-hidden="true"
    >
      <defs>
        <linearGradient :id="`${uid}-bg`" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" :stop-color="palette.bg0" />
          <stop offset="100%" :stop-color="palette.bg1" />
        </linearGradient>
      </defs>
      <rect :width="vbW" :height="vbH" :fill="`url(#${uid}-bg)`" />
      <line v-if="isWide" class="art-draw-line" x1="0" y1="160" :x2="vbW" y2="160" :stroke="palette.lineSoft" stroke-width="0.75" opacity="0.55" pathLength="1" />
      <g :transform="`translate(${vbW / 2} 160)`">
        <g class="art-float-subtle">
          <polygon points="0,-54 48,-27 0,0 -48,-27" :fill="palette.planeLight" opacity="0.78" />
          <polygon points="-48,-27 0,0 0,54 -48,27" :fill="palette.planeMid" opacity="0.82" />
          <polygon points="48,-27 0,0 0,54 48,27" :fill="palette.planeDeep" opacity="0.42" />
          <g fill="none" :stroke="palette.lineStrong" stroke-width="0.9" opacity="0.65">
            <polygon class="art-draw-line" points="0,-54 48,-27 0,0 -48,-27" pathLength="1" />
            <polyline class="art-draw-line" style="--draw-delay: 160ms" points="-48,-27 -48,27 0,54 48,27 48,-27" pathLength="1" />
            <line class="art-draw-line" style="--draw-delay: 240ms" x1="0" y1="0" x2="0" y2="54" pathLength="1" />
          </g>
        </g>
        <g fill="none" :stroke="palette.lineStrong" stroke-width="1" opacity="0.78">
          <polygon class="art-draw-line" style="--draw-delay: 80ms" points="0,-108 96,-54 0,0 -96,-54" pathLength="1" />
          <polyline class="art-draw-line" style="--draw-delay: 200ms" points="-96,-54 -96,54 0,108 96,54 96,-54" pathLength="1" />
          <line class="art-draw-line" style="--draw-delay: 280ms" x1="0" y1="0" x2="0" y2="108" pathLength="1" />
        </g>
        <g fill="none" :stroke="palette.lineMid" stroke-width="0.8" opacity="0.34">
          <line x1="0" y1="-108" x2="0" y2="0" />
          <line x1="-96" y1="54" x2="0" y2="0" />
          <line x1="96" y1="54" x2="0" y2="0" />
        </g>
      </g>
    </svg>

    <!-- Variant 2: Optical Interference Wave -->
    <svg
      v-else-if="variant === 2"
      :viewBox="`0 0 ${vbW} ${vbH}`"
      preserveAspectRatio="xMidYMid slice"
      class="blog-art-media w-full h-full block"
      aria-hidden="true"
    >
      <defs>
        <linearGradient :id="`${uid}-bg`" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" :stop-color="palette.bg0" />
          <stop offset="100%" :stop-color="palette.bg1" />
        </linearGradient>
      </defs>
      <rect :width="vbW" :height="vbH" :fill="`url(#${uid}-bg)`" />
      <g class="art-wave-group" fill="none" :stroke="palette.lineStrong" stroke-width="0.88">
        <path
          v-for="(w, idx) in wavePaths"
          :key="idx"
          class="art-draw-line"
          :style="{ '--draw-delay': w.delay }"
          :d="w.d"
          :opacity="w.opacity"
          pathLength="1"
        />
      </g>
    </svg>

    <!-- Variant 3: Concentric Orbital Arcs -->
    <svg
      v-else-if="variant === 3"
      :viewBox="`0 0 ${vbW} ${vbH}`"
      preserveAspectRatio="xMidYMid slice"
      class="blog-art-media w-full h-full block"
      aria-hidden="true"
    >
      <rect :width="vbW" :height="vbH" :fill="palette.bg0" />
      <circle :cx="vbW * 0.68" cy="226" r="144" :fill="palette.planeLight" opacity="0.76" />
      <g :transform="`translate(${vbW * 0.68} 226)`">
        <g class="art-orbit-slow" fill="none" :stroke="palette.lineStrong">
          <circle
            v-for="(r, idx) in arcRadii"
            :key="r"
            cx="0"
            cy="0"
            :r="r"
            :stroke-width="idx === 4 ? 1.15 : 0.75"
            :stroke-dasharray="idx % 3 === 1 ? '6 6' : undefined"
            :opacity="(0.14 + (idx % 3) * 0.14).toFixed(2)"
          />
          <circle cx="134" cy="0" r="3" :fill="palette.lineStrong" stroke="none" opacity="0.72" />
        </g>
      </g>
      <line class="art-draw-line" x1="0" y1="226" :x2="vbW" y2="226" :stroke="palette.lineMid" stroke-width="0.75" opacity="0.45" pathLength="1" />
    </svg>

    <!-- Variant 4: Architectural Horizon Grid -->
    <svg
      v-else-if="variant === 4"
      :viewBox="`0 0 ${vbW} ${vbH}`"
      preserveAspectRatio="xMidYMid slice"
      class="blog-art-media w-full h-full block"
      aria-hidden="true"
    >
      <defs>
        <linearGradient :id="`${uid}-sky`" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" :stop-color="palette.planeLight" />
          <stop offset="52%" :stop-color="palette.bg0" />
          <stop offset="100%" :stop-color="palette.bg1" />
        </linearGradient>
      </defs>
      <rect :width="vbW" :height="vbH" :fill="`url(#${uid}-sky)`" />
      <circle class="art-float-subtle" :cx="vbW / 2" cy="112" r="46" :fill="palette.planeMid" opacity="0.62" />
      <line class="art-draw-line" x1="0" y1="162" :x2="vbW" y2="162" :stroke="palette.lineStrong" stroke-width="1" opacity="0.55" pathLength="1" />
      <g fill="none" :stroke="palette.lineStrong" stroke-width="0.75">
        <line
          v-for="m in meridianLines"
          :key="`m-${m}`"
          :x1="vbW / 2 + m * (isWide ? 36 : 22)"
          y1="162"
          :x2="vbW / 2 + m * (isWide ? 148 : 118)"
          y2="320"
          opacity="0.26"
        />
        <line
          v-for="(py, idx) in parallelY"
          :key="`p-${py}`"
          class="art-draw-line"
          :style="{ '--draw-delay': `${idx * 65}ms` }"
          x1="0"
          :y1="py"
          :x2="vbW"
          :y2="py"
          :opacity="(0.15 + idx * 0.06).toFixed(2)"
          pathLength="1"
        />
      </g>
    </svg>

    <!-- Variant 5: Minimalist Monolith & Horizon Ribs -->
    <svg
      v-else
      :viewBox="`0 0 ${vbW} ${vbH}`"
      preserveAspectRatio="xMidYMid slice"
      class="blog-art-media w-full h-full block"
      aria-hidden="true"
    >
      <rect :width="vbW" :height="vbH" :fill="palette.bg0" />
      <g :transform="isWide ? 'translate(160 0)' : ''">
        <rect x="64" y="46" width="128" height="228" :fill="palette.planeLight" />
        <rect x="192" y="46" width="38" height="228" :fill="palette.planeMid" opacity="0.85" />
        <rect class="art-draw-line" x="64" y="46" width="166" height="228" fill="none" :stroke="palette.lineStrong" stroke-width="0.9" opacity="0.35" pathLength="1" />
        <g>
          <line
            v-for="(band, idx) in horizonBands"
            :key="idx"
            class="art-draw-line"
            :style="{ '--draw-delay': `${120 + idx * 70}ms` }"
            x1="148"
            :y1="band.y"
            :x2="isWide ? 480 : 344"
            :y2="band.y"
            :stroke="palette.lineStrong"
            :stroke-width="band.h"
            :opacity="band.o"
            pathLength="1"
          />
        </g>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.blog-art-media {
  transition: transform 560ms cubic-bezier(0.22, 1, 0.36, 1);
  will-change: transform;
}

@media (hover: hover) {
  :global(.blog-gallery-card:hover) .blog-art-media {
    transform: scale(1.024);
  }
}

/* Restrained one-shot architectural drafting reveal */
.is-animated .art-draw-line {
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  animation: artStrokeDraw 950ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  animation-delay: var(--draw-delay, 0ms);
}

@keyframes artStrokeDraw {
  from {
    stroke-dashoffset: 1;
  }
  to {
    stroke-dashoffset: 0;
  }
}

/* Whisper-slow ambient GPU motion (transform-only, zero repaint) */
.is-animated .art-float-subtle {
  animation: artFloat 9s ease-in-out infinite;
  will-change: transform;
}

@keyframes artFloat {
  0%, 100% {
    transform: translate3d(0, 0, 0);
  }
  50% {
    transform: translate3d(0, -5px, 0);
  }
}

.is-animated .art-drift-slow {
  animation: artDrift 18s ease-in-out infinite alternate;
  will-change: transform;
}

@keyframes artDrift {
  from {
    transform: translate3d(-4px, 0, 0);
  }
  to {
    transform: translate3d(4px, 0, 0);
  }
}

.is-animated .art-wave-group {
  transform-origin: center;
  animation: artWaveBreathe 14s ease-in-out infinite alternate;
  will-change: transform;
}

@keyframes artWaveBreathe {
  from {
    transform: scaleY(0.985);
  }
  to {
    transform: scaleY(1.018);
  }
}

.is-animated .art-fade-in {
  opacity: 0;
  animation: artFadeIn 700ms ease-out 180ms forwards;
}

@keyframes artFadeIn {
  to {
    opacity: 0.7;
  }
}

.is-animated .art-orbit-slow {
  animation: artOrbitSpin 96s linear infinite;
  will-change: transform;
}

.is-animated .art-orbit-gentle {
  animation: artOrbitSpin 64s linear infinite;
  will-change: transform;
}

@keyframes artOrbitSpin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .blog-art-media,
  .is-animated .art-draw-line,
  .is-animated .art-float-subtle,
  .is-animated .art-drift-slow,
  .is-animated .art-wave-group,
  .is-animated .art-orbit-slow,
  .is-animated .art-orbit-gentle,
  .is-animated .art-fade-in {
    animation: none !important;
    transition: none !important;
    stroke-dasharray: none !important;
    stroke-dashoffset: 0 !important;
  }
  .is-animated .art-fade-in {
    opacity: 0.7 !important;
  }
  :global(.blog-gallery-card:hover) .blog-art-media {
    transform: none;
  }
}
</style>
