<script setup>
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import axios from 'axios'
import API_BASE_URL from '../../config/api'
import { formatBlogDate, getDisplaySummary } from '../../utils/blogFormat'

const props = defineProps({
  open: { type: Boolean, default: false },
  posts: { type: Array, default: () => [] },
})

const emit = defineEmits(['close'])

const router = useRouter()
const query = ref('')
const activeIndex = ref(0)
const inputRef = ref(null)

const remoteResults = ref([])
const remoteTerms = ref([])
const remoteTotal = ref(0)
const searching = ref(false)
const searchError = ref('')

let debounceTimer = null
let abortCtrl = null

const isQueryActive = computed(() => query.value.trim().length > 0)

const displayedResults = computed(() => {
  if (!isQueryActive.value) {
    return props.posts.slice(0, 6).map((p) => ({
      ...p,
      snippet: getDisplaySummary(p),
      matched_in: [],
    }))
  }
  return remoteResults.value
})

const escapeRegExp = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Split plain text into safe highlight segments without using v-html.
 */
const highlightSegments = (text, terms) => {
  const source = String(text || '')
  if (!source || !terms || terms.length === 0) {
    return [{ text: source, hit: false }]
  }
  const cleanTerms = terms.filter(Boolean).sort((a, b) => b.length - a.length)
  if (cleanTerms.length === 0) return [{ text: source, hit: false }]

  const regex = new RegExp(`(${cleanTerms.map(escapeRegExp).join('|')})`, 'gi')
  const parts = source.split(regex)
  const lowerSet = new Set(cleanTerms.map((t) => t.toLowerCase()))
  return parts
    .filter((p) => p.length > 0)
    .map((part) => ({
      text: part,
      hit: lowerSet.has(part.toLowerCase()),
    }))
}

const MATCH_LABELS = {
  title: '标题',
  category: '分类',
  tag: '标签',
  summary: '摘要',
  content: '正文',
}

const formatMatchedLabels = (matchedIn) => {
  if (!Array.isArray(matchedIn) || matchedIn.length === 0) return ''
  return matchedIn
    .slice(0, 2)
    .map((key) => MATCH_LABELS[key])
    .filter(Boolean)
    .join(' · ')
}

const runRemoteSearch = async (rawQuery) => {
  const q = rawQuery.trim()
  if (!q) {
    remoteResults.value = []
    remoteTerms.value = []
    remoteTotal.value = 0
    searching.value = false
    searchError.value = ''
    return
  }

  abortCtrl?.abort()
  abortCtrl = new AbortController()
  searching.value = true
  searchError.value = ''

  try {
    const res = await axios.get(`${API_BASE_URL}/api/blog/posts/search/`, {
      params: { q, limit: 12 },
      signal: abortCtrl.signal,
    })
    remoteResults.value = Array.isArray(res.data?.results) ? res.data.results : []
    remoteTerms.value = Array.isArray(res.data?.terms) ? res.data.terms : []
    remoteTotal.value = Number(res.data?.total || 0)
  } catch (err) {
    if (axios.isCancel?.(err) || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
      return
    }
    console.error('Blog search failed', err)
    searchError.value = '搜索暂时不可用，请稍后重试。'
  } finally {
    searching.value = false
  }
}

watch(query, (val) => {
  clearTimeout(debounceTimer)
  const trimmed = val.trim()
  if (!trimmed) {
    abortCtrl?.abort()
    remoteResults.value = []
    remoteTerms.value = []
    remoteTotal.value = 0
    searching.value = false
    searchError.value = ''
    return
  }
  debounceTimer = setTimeout(() => runRemoteSearch(trimmed), 170)
})

watch(
  () => props.open,
  async (val) => {
    if (val) {
      query.value = ''
      activeIndex.value = 0
      remoteResults.value = []
      remoteTerms.value = []
      remoteTotal.value = 0
      searchError.value = ''
      await nextTick()
      inputRef.value?.focus()
    } else {
      clearTimeout(debounceTimer)
      abortCtrl?.abort()
    }
  }
)

watch(displayedResults, () => {
  activeIndex.value = 0
})

const selectPost = (post) => {
  if (!post?.slug) return
  emit('close')
  router.push(`/blog/${post.slug}`)
}

const onKeydown = (e) => {
  if (!props.open) return
  if (e.key === 'Escape') {
    e.preventDefault()
    emit('close')
  } else if (e.key === 'ArrowDown') {
    e.preventDefault()
    if (displayedResults.value.length) {
      activeIndex.value = (activeIndex.value + 1) % displayedResults.value.length
    }
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    if (displayedResults.value.length) {
      activeIndex.value = (activeIndex.value - 1 + displayedResults.value.length) % displayedResults.value.length
    }
  } else if (e.key === 'Enter') {
    if (displayedResults.value[activeIndex.value]) {
      e.preventDefault()
      selectPost(displayedResults.value[activeIndex.value])
    }
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  clearTimeout(debounceTimer)
  abortCtrl?.abort()
})
</script>

<template>
  <Teleport to="body">
    <Transition name="blog-modal">
      <div
        v-if="open"
        class="fixed inset-0 z-[100] flex items-start justify-center px-4 pt-[11vh] sm:pt-[14vh] bg-black/25"
        style="backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);"
        role="dialog"
        aria-modal="true"
        aria-label="搜索文章"
        @click.self="emit('close')"
      >
        <div
          class="blog-modal-panel w-full max-w-[600px] rounded-xl overflow-hidden border border-[#E2E2E6] bg-white text-[#0A0A0A] shadow-2xl"
        >
          <!-- Input row -->
          <div class="flex items-center gap-3 px-4 h-14 border-b border-[#ECECEE]">
            <svg
              class="w-4 h-4 shrink-0 text-[#71717A]"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              ref="inputRef"
              v-model="query"
              type="text"
              placeholder="搜索标题、正文、分类或标签（支持多关键词）…"
              class="w-full py-3.5 bg-transparent text-[15px] text-[#0A0A0A] placeholder-[#9A9AA0] focus:outline-none"
            />
            <span
              v-if="searching"
              class="text-[12px] text-[#8E8E93] shrink-0 whitespace-nowrap"
            >
              搜索中…
            </span>
            <button
              v-if="query"
              type="button"
              class="text-xs px-1.5 py-0.5 rounded shrink-0 whitespace-nowrap text-[#6E6E73] hover:text-[#0A0A0A] transition-colors"
              @click="query = ''; inputRef?.focus()"
            >
              清除
            </button>
            <button
              type="button"
              class="text-[11px] font-mono px-1.5 py-0.5 rounded border border-[#E5E5E5] text-[#8E8E93] hover:text-[#0A0A0A] shrink-0 transition-colors"
              @click="emit('close')"
            >
              ESC
            </button>
          </div>

          <!-- Status line when searching -->
          <div
            v-if="isQueryActive && !searchError"
            class="px-4 py-2 border-b border-[#F2F2F4] flex items-center justify-between text-[12px] text-[#8E8E93] bg-[#FAFAFB]"
          >
            <span>
              {{ searching && displayedResults.length === 0 ? '正在全文检索…' : `找到 ${remoteTotal} 篇相关文章` }}
            </span>
            <span class="font-mono text-[11px]">↑↓ 选择 · Enter 打开</span>
          </div>

          <!-- Results list -->
          <div class="max-h-[58vh] overflow-y-auto blog-thin-scroll py-1.5">
            <div v-if="searchError" class="px-5 py-12 text-center">
              <p class="text-sm text-[#6E6E73]">{{ searchError }}</p>
            </div>

            <div v-else-if="displayedResults.length === 0 && !searching" class="px-5 py-12 text-center">
              <p class="text-sm text-[#6E6E73]">
                {{ isQueryActive ? '没有找到匹配的文章，试试换个关键词' : '暂无文章' }}
              </p>
            </div>

            <button
              v-for="(post, idx) in displayedResults"
              :key="post.id"
              type="button"
              class="w-full text-left px-4 py-3.5 flex flex-col gap-1 transition-colors border-b border-[#F4F4F6] last:border-b-0"
              :class="idx === activeIndex ? 'bg-[#F5F5F7]' : 'bg-white'"
              @mouseenter="activeIndex = idx"
              @click="selectPost(post)"
            >
              <div class="flex items-baseline justify-between gap-4">
                <div class="text-[14.5px] font-medium text-[#0A0A0A] leading-snug truncate">
                  <template v-for="(seg, sIdx) in highlightSegments(post.title, remoteTerms)" :key="sIdx">
                    <mark v-if="seg.hit" class="blog-search-hit">{{ seg.text }}</mark>
                    <template v-else>{{ seg.text }}</template>
                  </template>
                </div>
                <span class="text-[12px] font-mono tabular-nums text-[#8E8E93] shrink-0">
                  {{ formatBlogDate(post.published_at || post.created_at) }}
                </span>
              </div>

              <p
                v-if="post.snippet"
                class="text-[12.5px] text-[#6E6E73] leading-relaxed line-clamp-2"
              >
                <template v-for="(seg, sIdx) in highlightSegments(post.snippet, remoteTerms)" :key="sIdx">
                  <mark v-if="seg.hit" class="blog-search-hit">{{ seg.text }}</mark>
                  <template v-else>{{ seg.text }}</template>
                </template>
              </p>

              <div class="flex items-center gap-2.5 text-[11.5px] text-[#8E8E93] mt-0.5">
                <span v-if="post.category?.name">{{ post.category.name }}</span>
                <span v-if="post.reading_time" class="font-mono tabular-nums">{{ post.reading_time }} min</span>
                <span v-if="formatMatchedLabels(post.matched_in)" class="text-[#52525B]">
                  命中 {{ formatMatchedLabels(post.matched_in) }}
                </span>
              </div>
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.blog-search-hit {
  background: #ececef;
  color: #0a0a0a;
  font-weight: 600;
  padding: 0 2px;
  border-radius: 2px;
}

.line-clamp-2 {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.blog-modal-enter-active,
.blog-modal-leave-active {
  transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1);
}
.blog-modal-enter-active .blog-modal-panel,
.blog-modal-leave-active .blog-modal-panel {
  transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease;
}
.blog-modal-enter-from,
.blog-modal-leave-to {
  opacity: 0;
}
.blog-modal-enter-from .blog-modal-panel,
.blog-modal-leave-to .blog-modal-panel {
  opacity: 0;
  transform: translateY(-6px) scale(0.985);
}

.blog-thin-scroll {
  scrollbar-width: thin;
  scrollbar-color: rgba(128, 128, 128, 0.22) transparent;
}
.blog-thin-scroll::-webkit-scrollbar {
  width: 5px;
}
.blog-thin-scroll::-webkit-scrollbar-track {
  background: transparent;
}
.blog-thin-scroll::-webkit-scrollbar-thumb {
  background: rgba(128, 128, 128, 0.2);
  border-radius: 999px;
}

@media (prefers-reduced-motion: reduce) {
  .blog-modal-enter-active,
  .blog-modal-leave-active,
  .blog-modal-enter-active .blog-modal-panel,
  .blog-modal-leave-active .blog-modal-panel {
    transition: none;
  }
}
</style>
