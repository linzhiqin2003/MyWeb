<script setup>
import { inject, onBeforeUnmount, onMounted, ref } from 'vue'
import ReadingFolio from './ReadingFolio.vue'
import Icon from './AtelierIcons.vue'

const { reader } = inject('atelier')
const dialog = ref(null)
onMounted(() => dialog.value.showModal())
onBeforeUnmount(() => dialog.value.close())
</script>

<template>
  <dialog ref="dialog" class="journal-folio" aria-labelledby="journal-title"
    @cancel.prevent="reader.folio = false" @click.self="reader.folio = false">
    <article>
      <header>
        <h2 id="journal-title">{{ reader.current.spreadNameCn || '占卜手记' }}</h2>
        <button aria-label="合上长文" autofocus @click="reader.folio = false"><Icon name="close" /></button>
      </header>
      <div class="journal-scroll" tabindex="0">
        <time v-if="reader.current.createdAt">{{ new Date(reader.current.createdAt).toLocaleDateString('zh-CN', { dateStyle: 'long' }) }}</time>
        <ReadingFolio :reading="reader.current" />
        <p v-if="reader.current.folio && reader.current.advice && reader.current.advice !== reader.current.folio.closing_note">
          {{ reader.current.advice }}
        </p>
      </div>
    </article>
  </dialog>
</template>

<style scoped>
.journal-folio {
  --gold: #702e1d;
  --brass: #75401d;
  --sage: #624329;
  position: fixed;
  margin: auto;
  padding: 0;
  width: min(660px, 94vw);
  max-width: none;
  max-height: none;
  color: #382218;
  background: radial-gradient(ellipse at center, #fae9c9, #f3dfb9 68%, #dfbf89);
  box-shadow: 0 12px 60px #12090080;
  border: 1px solid #b39153;
  color-scheme: light;
}
.journal-folio::backdrop { background: #100c08a6 }
article {
  margin: 7px;
  height: min(84dvh, 900px);
  border: 1px solid #9c6f397d;
  display: flex;
  flex-direction: column;
  padding: 0 clamp(14px, 4vw, 46px);
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-block: 12px;
  border-bottom: 1px solid #9c6f3955;
}
header h2 {
  font-family: "Ma Shan Zheng", "Long Cang", "Kaiti SC", "STKaiti", "KaiTi", serif;
  font-weight: 400;
  font-size: clamp(24px, 2.4vw, 30px);
  letter-spacing: .08em;
}
header button { margin-right: -9px }
.journal-scroll {
  overflow: auto;
  overscroll-behavior: contain;
  padding: 18px 5px 32px;
  overflow-wrap: anywhere;
  line-height: 1.95;
  font-family: "Cormorant Garamond", "LXGW WenKai TC", "Kaiti SC", "STKaiti", "KaiTi", "Noto Serif SC", serif;
  scrollbar-color: #94693480 transparent;
}
.journal-scroll :deep(.at-prose) { padding: 0; font-size: clamp(16px, 1.5vw, 18px) }
.journal-scroll :deep(p) { margin: .8em 0; white-space: pre-line }
.journal-scroll time { font-size: 14px; color: var(--sage); margin-right: 16px }
.journal-scroll :deep(.at-card-note img) { box-shadow: 0 3px 8px #58370542 }
</style>
