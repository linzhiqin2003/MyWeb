<script setup>
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import axios from 'axios'
import { marked } from 'marked'
import hljs from 'highlight.js'
import API_BASE_URL from '../config/api'
import {
  formatBlogDate,
  getDisplaySummary,
  stripLeadingTitle,
} from '../utils/blogFormat'
import BlogCoverArt from '../components/blog/BlogCoverArt.vue'
import BlogSearchModal from '../components/blog/BlogSearchModal.vue'

const route = useRoute()
const router = useRouter()

const post = ref(null)
const allPosts = ref([])
const loading = ref(true)
const error = ref('')
const searchOpen = ref(false)
const scrolledPastTitle = ref(false)
const readProgress = ref(0)
const linkCopied = ref(false)

const titleEl = ref(null)
const proseEl = ref(null)
const tocItems = ref([])
const activeHeadingId = ref('')

marked.setOptions({
  breaks: true,
  gfm: true,
})

const allowedTags = [
  'a', 'b', 'i', 'strong', 'em', 'u', 'strike', 's', 'del', 'ins', 'mark',
  'small', 'big', 'sup', 'sub', 'br', 'hr', 'p', 'div', 'span', 'ul', 'ol', 'li',
  'table', 'thead', 'tbody', 'tr', 'th', 'td', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'blockquote', 'pre', 'code', 'img', 'video', 'audio', 'source', 'iframe', 'figure',
  'figcaption', 'details', 'summary', 'abbr', 'cite', 'q', 'dfn', 'kbd', 'samp', 'var',
]

const decodeHtmlEntities = (text) => {
  if (typeof document === 'undefined') return text
  const el = document.createElement('textarea')
  el.innerHTML = text
  return el.value
}

const highlightCode = (code, lang) => {
  if (lang && hljs.getLanguage(lang)) {
    try {
      return hljs.highlight(code, { language: lang }).value
    } catch {
      return hljs.highlightAuto(code).value
    }
  }
  return hljs.highlightAuto(code).value
}

const buildCodeBlockHtml = (highlighted, lang = '') => {
  const safeLang = (lang || '').replace(/[^a-zA-Z0-9_+#.-]/g, '')
  return `<div class="code-shell"><div class="code-toolbar"><span class="code-lang">${safeLang}</span><button type="button" class="code-copy-btn" data-copy-code>复制</button></div><pre class="code-block"><code class="hljs${safeLang ? ` language-${safeLang}` : ''}">${highlighted}</code></pre></div>`
}

const parseMarkdown = (markdown, title) => {
  if (!markdown) return ''

  const body = stripLeadingTitle(markdown, title)

  const processed = body.replace(
    /<([a-zA-Z][a-zA-Z0-9]*)(?:\s[^>]*)?>(?![\s\S]*?<\/\1>)/g,
    (match, tagName) => {
      if (allowedTags.includes(tagName.toLowerCase())) return match
      return match.replace(/</g, '&lt;').replace(/>/g, '&gt;')
    }
  )

  let html = marked.parse(processed)

  html = html.replace(/<h1([^>]*)>/g, '<h1$1 class="md-h1">')
  html = html.replace(/<h2([^>]*)>/g, '<h2$1 class="md-h2">')
  html = html.replace(/<h3([^>]*)>/g, '<h3$1 class="md-h3">')
  html = html.replace(/<h4([^>]*)>/g, '<h4$1 class="md-h4">')
  html = html.replace(/<h5([^>]*)>/g, '<h5$1 class="md-h5">')
  html = html.replace(/<h6([^>]*)>/g, '<h6$1 class="md-h6">')
  html = html.replace(/<p>/g, '<p class="md-p">')
  html = html.replace(/<ul>/g, '<ul class="md-ul">')
  html = html.replace(/<ol>/g, '<ol class="md-ol">')
  html = html.replace(/<li>/g, '<li class="md-li">')
  html = html.replace(/<blockquote>/g, '<blockquote class="md-quote">')
  html = html.replace(/<a /g, '<a class="md-link" target="_blank" rel="noopener noreferrer" ')
  html = html.replace(/<img /g, '<img class="md-img" loading="lazy" ')
  html = html.replace(/<hr>/g, '<hr class="md-hr">')
  html = html.replace(/<table>/g, '<div class="md-table-wrapper"><table class="md-table">')
  html = html.replace(/<\/table>/g, '</table></div>')

  html = html.replace(/<pre><code class="language-([\w+#.-]+)">([\s\S]*?)<\/code><\/pre>/g, (_, lang, code) => {
    const decoded = decodeHtmlEntities(code)
    return buildCodeBlockHtml(highlightCode(decoded, lang), lang)
  })

  html = html.replace(/<pre><code>([\s\S]*?)<\/code><\/pre>/g, (_, code) => {
    const decoded = decodeHtmlEntities(code)
    return buildCodeBlockHtml(highlightCode(decoded, ''), '')
  })

  html = html.replace(/<code>/g, '<code class="inline-code">')

  return html
}

const displaySummary = computed(() => {
  if (!post.value) return ''
  const cleaned = getDisplaySummary(post.value)
  if (!cleaned) return ''
  const headSlice = (post.value.content || '').slice(0, 600)
  if (headSlice.includes(`## ${cleaned}`)) return ''
  return cleaned
})

const wordCount = computed(() => {
  const raw = (post.value?.content || '').replace(/```[\s\S]*?```/g, ' ').replace(/[#>*`_\-[\]()]/g, '')
  const cjk = (raw.match(/[\u4e00-\u9fff]/g) || []).length
  const words = (raw.replace(/[\u4e00-\u9fff]/g, ' ').match(/[A-Za-z0-9_]+/g) || []).length
  return cjk + words
})

const parsedContent = computed(() => parseMarkdown(post.value?.content, post.value?.title))

const recommendations = computed(() => {
  if (!post.value || allPosts.value.length === 0) return []
  const others = allPosts.value.filter((p) => p.id !== post.value.id)
  if (!others.length) return []
  const catSlug = post.value.category?.slug
  const sameCat = catSlug ? others.filter((p) => p.category?.slug === catSlug) : []
  const pool = sameCat.length > 0 ? sameCat : others
  return pool.slice(0, 3)
})

const extractHeadings = () => {
  const root = proseEl.value
  if (!root) {
    tocItems.value = []
    return
  }
  const nodes = Array.from(root.querySelectorAll('h2, h3'))
  const items = []
  nodes.forEach((node, idx) => {
    const text = (node.textContent || '').trim()
    if (!text) return
    const id = `sec-${idx + 1}`
    node.id = id
    items.push({
      id,
      text,
      level: node.tagName === 'H3' ? 3 : 2,
    })
  })
  tocItems.value = items
  activeHeadingId.value = items[0]?.id || ''
}

const scrollToHeading = (id) => {
  const target = document.getElementById(id)
  if (!target) return
  const y = target.getBoundingClientRect().top + window.scrollY - 76
  window.scrollTo({ top: y, behavior: 'smooth' })
  activeHeadingId.value = id
}

const copyPageLink = async () => {
  try {
    await navigator.clipboard.writeText(window.location.href)
    linkCopied.value = true
    setTimeout(() => {
      linkCopied.value = false
    }, 1800)
  } catch {
    /* ignore */
  }
}

const fetchPost = async () => {
  loading.value = true
  error.value = ''
  try {
    const slug = route.params.slug
    const res = await axios.get(`${API_BASE_URL}/api/blog/posts/by-slug/${encodeURIComponent(slug)}/`)
    post.value = res.data
    if (post.value?.title) {
      document.title = `${post.value.title} | LZQ`
    }
  } catch (err) {
    console.error('Failed to fetch post', err)
    post.value = null
    tocItems.value = []
    error.value = err.response?.status === 404 ? '找不到这篇文章。' : '文章加载失败，请稍后重试。'
  } finally {
    loading.value = false
  }
  if (post.value) {
    await nextTick()
    extractHeadings()
    updateScrollState()
  }
}

const scrollToTop = () => {
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

const fetchAllPosts = async () => {
  if (allPosts.value.length > 0) return
  try {
    const res = await axios.get(`${API_BASE_URL}/api/blog/posts/`)
    allPosts.value = Array.isArray(res.data) ? res.data : []
  } catch {
    /* ignore */
  }
}

const onProseClick = async (e) => {
  const btn = e.target?.closest?.('[data-copy-code]')
  if (!btn) return
  const shell = btn.closest('.code-shell')
  const codeText = shell?.querySelector('code')?.textContent || ''
  if (!codeText) return
  try {
    await navigator.clipboard.writeText(codeText)
    btn.textContent = '已复制'
    setTimeout(() => {
      btn.textContent = '复制'
    }, 1600)
  } catch {
    btn.textContent = '复制失败'
    setTimeout(() => {
      btn.textContent = '复制'
    }, 1600)
  }
}

// SVG progress ring geometry (r=7, circumference ≈ 43.98)
const RING_CIRC = 2 * Math.PI * 7
const ringOffset = computed(() => (RING_CIRC * (1 - readProgress.value)).toFixed(2))
const readPercent = computed(() => Math.round(readProgress.value * 100))

let scrollRaf = 0
const updateScrollState = () => {
  scrollRaf = 0
  const scrollTop = window.scrollY || 0
  const docHeight = document.documentElement.scrollHeight - window.innerHeight
  readProgress.value = docHeight > 0 ? Math.min(1, Math.max(0, scrollTop / docHeight)) : 0

  // Show sticky header title strictly after the real <h1> scrolls past the top bar
  if (titleEl.value) {
    scrolledPastTitle.value = titleEl.value.getBoundingClientRect().bottom < 56
  } else {
    scrolledPastTitle.value = false
  }

  // Update active TOC heading
  if (tocItems.value.length > 0) {
    let current = tocItems.value[0].id
    for (const item of tocItems.value) {
      const el = document.getElementById(item.id)
      if (el && el.getBoundingClientRect().top <= 116) {
        current = item.id
      }
    }
    activeHeadingId.value = current
  }
}

const onScroll = () => {
  if (scrollRaf) return
  scrollRaf = requestAnimationFrame(updateScrollState)
}

const onGlobalKeydown = (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    searchOpen.value = !searchOpen.value
  }
}

const goToList = () => router.push('/blog')

onMounted(async () => {
  document.body.style.backgroundColor = '#ffffff'
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('keydown', onGlobalKeydown)
  await fetchPost()
  fetchAllPosts()
  updateScrollState()
})

onUnmounted(() => {
  window.removeEventListener('scroll', onScroll)
  window.removeEventListener('keydown', onGlobalKeydown)
  if (scrollRaf) cancelAnimationFrame(scrollRaf)
})

watch(
  () => route.params.slug,
  async () => {
    window.scrollTo({ top: 0, behavior: 'instant' })
    scrolledPastTitle.value = false
    readProgress.value = 0
    await fetchPost()
    updateScrollState()
  }
)
</script>

<template>
  <div class="blog-shell min-h-screen flex flex-col bg-white text-[#0A0A0A]">
    <!-- Slim Minimal Sticky Top Bar -->
    <header class="sticky top-0 z-40 border-b border-[#ECECEE] bg-white/95 backdrop-blur-md">
      <div class="max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-10 h-14 flex items-center justify-between gap-4">
        <div class="flex items-center gap-3 min-w-0 shrink-0">
          <router-link
            to="/blog"
            class="inline-flex items-center gap-1.5 text-[14px] text-[#52525B] hover:text-[#0A0A0A] transition-colors"
          >
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m12 19-7-7 7-7" />
              <path d="M19 12H5" />
            </svg>
            <span>Blog</span>
          </router-link>
        </div>

        <!-- Compact title revealed strictly after main H1 scrolls out of view -->
        <div
          v-if="post"
          class="hidden sm:block min-w-0 flex-1 text-center text-[13.5px] font-medium truncate text-[#18181B] transition-opacity duration-200 pointer-events-none"
          :class="scrolledPastTitle ? 'opacity-90' : 'opacity-0'"
        >
          {{ post.title }}
        </div>

        <div class="flex items-center gap-2 shrink-0">
          <button
            type="button"
            class="inline-flex items-center gap-2 h-9 px-2.5 rounded-lg border border-[#E2E2E6] bg-[#FAFAFB] text-[12.5px] text-[#52525B] hover:border-[#BDBDC4] hover:text-[#0A0A0A] transition-colors"
            aria-label="搜索文章"
            @click="searchOpen = true"
          >
            <svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <span>搜索</span>
            <kbd class="hidden sm:inline font-mono text-[10.5px] text-[#8E8E93]">⌘K</kbd>
          </button>
        </div>
      </div>

      <!-- Subtle GPU-composited reading progress hairline -->
      <div
        v-if="post && !loading"
        class="h-[1.5px] w-full origin-left pointer-events-none bg-[#0A0A0A]/75"
        :style="{ transform: `scaleX(${readProgress})` }"
      />
    </header>

    <!-- Main Reading Surface -->
    <main class="flex-1">
      <div v-if="loading" class="max-w-[740px] mx-auto px-5 pt-20 pb-24" aria-busy="true">
        <div class="h-3.5 w-44 mx-auto rounded animate-pulse bg-[#EFEFF1]" />
        <div class="mt-6 h-10 w-5/6 mx-auto rounded animate-pulse bg-[#EAEAEF]" />
        <div class="mt-10 aspect-[2.4/1] w-full animate-pulse bg-[#F4F4F6]" />
        <div class="mt-12 space-y-4">
          <div v-for="n in 6" :key="n" class="h-4 rounded animate-pulse bg-[#F3F3F5]" :class="n % 3 === 0 ? 'w-3/4' : 'w-full'" />
        </div>
      </div>

      <div v-else-if="error" class="max-w-[680px] mx-auto px-5 py-28 text-center">
        <h1 class="text-[22px] font-semibold tracking-[-0.02em]">{{ error }}</h1>
        <button
          type="button"
          class="mt-6 inline-flex items-center gap-1.5 text-[14px] underline underline-offset-4 transition-opacity hover:opacity-70"
          @click="goToList"
        >
          返回全部文章
        </button>
      </div>

      <article v-else-if="post" class="pb-20">
        <!-- OpenAI/Anthropic Centered Editorial Header -->
        <header class="max-w-[780px] mx-auto px-5 pt-12 sm:pt-16 pb-8 sm:pb-10 text-center">
          <div class="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[13px] text-[#6E6E73]">
            <time class="tabular-nums">
              {{ formatBlogDate(post.published_at || post.created_at, 'long') }}
            </time>
            <span aria-hidden="true">·</span>
            <span class="tabular-nums">{{ post.reading_time }} 分钟阅读</span>
            <template v-if="post.category?.name">
              <span class="hidden sm:inline" aria-hidden="true">·</span>
              <router-link
                :to="{ path: '/blog', query: { category: post.category.slug } }"
                class="w-full sm:w-auto text-[#27272A] hover:text-black transition-colors"
              >
                {{ post.category.name }}
              </router-link>
            </template>
          </div>

          <h1
            ref="titleEl"
            class="mt-4 text-[28px] sm:text-[40px] md:text-[44px] font-semibold tracking-[-0.032em] leading-[1.18] text-balance"
          >
            {{ post.title }}
          </h1>

          <p
            v-if="displaySummary"
            class="mt-4 text-[16px] sm:text-[17px] leading-[1.68] max-w-[600px] mx-auto text-[#52525B]"
          >
            {{ displaySummary }}
          </p>

          <!-- Mobile-only tags (desktop shows tags cleanly in the left editorial rail) -->
          <div
            v-if="post.tags?.length"
            class="mt-4 flex lg:hidden flex-wrap items-center justify-center gap-x-3.5 gap-y-1 text-[12.5px] text-[#71717A]"
          >
            <router-link
              v-for="tag in post.tags"
              :key="tag.id"
              :to="{ path: '/blog', query: { tag: tag.name } }"
              class="hover:text-[#0A0A0A] transition-colors"
            >
              #{{ tag.name }}
            </router-link>
          </div>
        </header>

        <!-- Wide Editorial Visual Plate (cover_image OR living monochrome architectural SVG) -->
        <div class="max-w-[920px] mx-auto px-5 mb-10 sm:mb-14">
          <div class="aspect-[16/9] sm:aspect-[2.55/1] w-full overflow-hidden border border-[#ECECEE]">
            <BlogCoverArt :post="post" :isDark="false" format="wide" :animated="true" />
          </div>
        </div>

        <!-- 3-Column Balanced Editorial Reading Shell on Desktop (Left Meta Rail | 680px Prose | Right Live TOC) -->
        <div class="max-w-[1180px] mx-auto px-5 lg:px-10">
          <div class="grid grid-cols-1 lg:grid-cols-[180px_minmax(0,680px)] xl:grid-cols-[180px_minmax(0,680px)_180px] justify-center gap-y-10 lg:gap-x-10 xl:gap-x-12 items-start">
            <!-- Left Sticky Editorial Meta & Reading Rail (desktop >= 1024px) -->
            <aside class="hidden lg:block sticky top-24 text-[12.5px] text-[#6E6E73]">
              <div class="pt-4 border-t border-[#E5E5E5] space-y-5">
                <!-- Reading Progress Ring + Word Count -->
                <div class="flex items-center gap-2.5 text-[#18181B]">
                  <svg class="w-4 h-4 -rotate-90 shrink-0" viewBox="0 0 18 18" aria-hidden="true">
                    <circle cx="9" cy="9" r="7" fill="none" stroke="#E5E5E5" stroke-width="1.5" />
                    <circle
                      cx="9"
                      cy="9"
                      r="7"
                      fill="none"
                      stroke="#0A0A0A"
                      stroke-width="1.5"
                      stroke-linecap="round"
                      :stroke-dasharray="RING_CIRC.toFixed(2)"
                      :stroke-dashoffset="ringOffset"
                    />
                  </svg>
                  <span class="font-mono tabular-nums text-[12px]">
                    {{ readPercent }}% · {{ wordCount }} 字
                  </span>
                </div>

                <!-- Date & Category -->
                <div class="space-y-1.5">
                  <div class="font-mono tabular-nums text-[#71717A]">
                    {{ formatBlogDate(post.published_at || post.created_at) }}
                  </div>
                  <div v-if="post.category?.name">
                    <router-link
                      :to="{ path: '/blog', query: { category: post.category.slug } }"
                      class="text-[#27272A] hover:text-black transition-colors"
                    >
                      {{ post.category.name }}
                    </router-link>
                  </div>
                </div>

                <!-- Tags -->
                <div v-if="post.tags?.length" class="flex flex-wrap gap-x-2.5 gap-y-1.5">
                  <router-link
                    v-for="tag in post.tags"
                    :key="tag.id"
                    :to="{ path: '/blog', query: { tag: tag.name } }"
                    class="text-[#71717A] hover:text-[#0A0A0A] transition-colors"
                  >
                    #{{ tag.name }}
                  </router-link>
                </div>

                <!-- Copy Link & Scroll Top Actions -->
                <div class="pt-4 border-t border-[#F0F0F2] flex flex-col items-start gap-2.5">
                  <button
                    type="button"
                    class="inline-flex items-center gap-2 text-[#52525B] hover:text-[#0A0A0A] transition-colors"
                    @click="copyPageLink"
                  >
                    <svg v-if="linkCopied" class="w-3.5 h-3.5 text-[#0A0A0A]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                    <svg v-else class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                    </svg>
                    <span>{{ linkCopied ? '已复制链接' : '复制链接' }}</span>
                  </button>

                  <button
                    type="button"
                    class="inline-flex items-center gap-2 text-[#71717A] hover:text-[#0A0A0A] transition-all duration-200"
                    :class="scrolledPastTitle ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-1 pointer-events-none'"
                    :tabindex="scrolledPastTitle ? 0 : -1"
                    @click="scrollToTop"
                  >
                    <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="m18 15-6-6-6 6" />
                    </svg>
                    <span>回到顶部</span>
                  </button>
                </div>
              </div>
            </aside>

            <!-- Center Calm Reading Column -->
            <div class="min-w-0 w-full">
              <div
                ref="proseEl"
                class="prose-canvas"
                v-html="parsedContent"
                @click="onProseClick"
              />

              <!-- Minimal Geometric Editorial Colophon -->
              <div class="mt-14 flex items-center justify-center gap-4 text-[#D4D4D8]" aria-hidden="true">
                <span class="h-px w-12 bg-[#ECECEE]" />
                <svg class="w-3.5 h-3.5 text-[#A1A1AA]" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2">
                  <rect x="8" y="2" width="8.5" height="8.5" transform="rotate(45 8 2)" />
                  <circle cx="8" cy="8" r="1.15" fill="currentColor" stroke="none" />
                </svg>
                <span class="h-px w-12 bg-[#ECECEE]" />
              </div>

              <!-- More Reading -->
              <section
                v-if="recommendations.length > 0"
                class="mt-12 pt-10 border-t border-[#E5E5E5]"
                aria-label="继续阅读"
              >
                <h2 class="text-[17px] font-semibold tracking-[-0.02em] mb-4">继续阅读</h2>
                <div class="border-t border-[#E5E5E5]">
                  <router-link
                    v-for="rec in recommendations"
                    :key="rec.id"
                    :to="`/blog/${rec.slug}`"
                    class="group flex items-baseline justify-between gap-4 py-3.5 border-b border-[#E5E5E5] hover:border-[#BDBDC2] transition-colors"
                  >
                    <span class="text-[15px] font-medium truncate transition-opacity group-hover:opacity-65">
                      {{ rec.title }}
                    </span>
                    <span class="text-[12.5px] font-mono tabular-nums text-[#6E6E73] shrink-0">
                      {{ formatBlogDate(rec.published_at || rec.created_at) }}
                    </span>
                  </router-link>
                </div>
              </section>
            </div>

            <!-- Right Sticky Interactive Table of Contents (xl >= 1280px, only when headings exist) -->
            <aside class="hidden xl:block sticky top-24">
              <nav v-if="tocItems.length > 0" class="pt-4 border-t border-[#E5E5E5]" aria-label="文章目录">
                <div class="text-[11.5px] font-mono tracking-wider text-[#8E8E93] mb-3">
                  目录
                </div>
                <ul class="border-l border-[#ECECEE] space-y-2">
                  <li v-for="item in tocItems" :key="item.id">
                    <button
                      type="button"
                      class="w-full text-left -ml-px border-l-[1.5px] py-0.5 text-[12.5px] leading-snug transition-colors"
                      :class="[
                        item.level === 3 ? 'pl-5' : 'pl-3',
                        activeHeadingId === item.id
                          ? 'border-[#0A0A0A] text-[#0A0A0A] font-medium'
                          : 'border-transparent text-[#71717A] hover:text-[#18181B]',
                      ]"
                      @click="scrollToHeading(item.id)"
                    >
                      {{ item.text }}
                    </button>
                  </li>
                </ul>
              </nav>
            </aside>
          </div>
        </div>
      </article>
    </main>

    <!-- Quiet Minimal Footer with Official GitHub Logo -->
    <footer class="max-w-[1180px] w-full mx-auto px-4 sm:px-6 lg:px-10 pb-10">
      <div class="pt-6 border-t border-[#ECECEE] flex items-center justify-between text-[12.5px] text-[#8E8E93]">
        <span>© 2026 LZQ</span>
        <div class="flex items-center gap-5">
          <router-link to="/blog" class="hover:text-[#0A0A0A] transition-colors">
            全部文章
          </router-link>
          <a
            href="https://github.com/linzhiqin2003"
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex items-center gap-1.5 hover:text-[#0A0A0A] transition-colors"
          >
            <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
            </svg>
            <span>GitHub</span>
          </a>
        </div>
      </div>
    </footer>

    <BlogSearchModal
      :open="searchOpen"
      :posts="allPosts"
      @close="searchOpen = false"
    />
  </div>
</template>

<style scoped>
.blog-shell {
  font-family: 'Geist', 'Inter', 'Noto Sans SC', -apple-system, BlinkMacSystemFont, sans-serif;
  -webkit-font-smoothing: antialiased;
}

.blog-shell ::selection {
  background-color: #0a0a0a;
  color: #ffffff;
}

.blog-shell button:focus-visible,
.blog-shell a:focus-visible {
  outline: 1.5px solid currentColor;
  outline-offset: 2px;
  border-radius: 4px;
}

/* ====== Editorial Prose Canvas (Gallery White) ====== */
.prose-canvas {
  font-size: 16.5px;
  line-height: 1.82;
  letter-spacing: -0.004em;
  color: #1c1c1e;
  overflow-wrap: break-word;
}

.prose-canvas :deep(.md-h1) {
  font-size: 1.75rem;
  font-weight: 600;
  letter-spacing: -0.028em;
  line-height: 1.25;
  color: #0a0a0a;
  margin: 2.4em 0 0.85em;
}

.prose-canvas :deep(.md-h2) {
  font-size: 1.42rem;
  font-weight: 600;
  letter-spacing: -0.025em;
  line-height: 1.3;
  color: #0a0a0a;
  margin: 2.25em 0 0.75em;
  scroll-margin-top: 84px;
}

.prose-canvas :deep(.md-h3) {
  font-size: 1.16rem;
  font-weight: 600;
  letter-spacing: -0.018em;
  line-height: 1.38;
  color: #0a0a0a;
  margin: 1.8em 0 0.6em;
  scroll-margin-top: 84px;
}

.prose-canvas :deep(.md-h4),
.prose-canvas :deep(.md-h5),
.prose-canvas :deep(.md-h6),
.prose-canvas :deep(strong) {
  color: #0a0a0a;
  font-weight: 600;
}

.prose-canvas :deep(.md-h4),
.prose-canvas :deep(.md-h5),
.prose-canvas :deep(.md-h6) {
  font-size: 1rem;
  margin: 1.4em 0 0.5em;
}

.prose-canvas :deep(> :first-child) {
  margin-top: 0;
}

.prose-canvas :deep(.md-p) {
  margin: 1.15em 0;
}

.prose-canvas :deep(.md-link) {
  color: #0a0a0a;
  text-decoration: underline;
  text-underline-offset: 3px;
  text-decoration-thickness: 1px;
  text-decoration-color: #a1a1aa;
  transition: opacity 160ms ease;
}

.prose-canvas :deep(.md-link:hover) {
  opacity: 0.62;
}

.prose-canvas :deep(.md-ul),
.prose-canvas :deep(.md-ol) {
  margin: 1.1em 0;
  padding-left: 1.45rem;
}

.prose-canvas :deep(.md-ul) {
  list-style-type: disc;
}

.prose-canvas :deep(.md-ol) {
  list-style-type: decimal;
}

.prose-canvas :deep(.md-li) {
  margin: 0.45em 0;
}

.prose-canvas :deep(.md-quote) {
  border-left: 2px solid #d4d4d8;
  color: #52525b;
  padding: 0.25rem 0 0.25rem 1.25rem;
  margin: 1.6em 0;
}

.prose-canvas :deep(.md-quote p) {
  margin: 0.45em 0;
}

.prose-canvas :deep(.md-hr) {
  border: none;
  border-top: 1px solid #e5e5e5;
  margin: 2.5rem 0;
}

.prose-canvas :deep(.md-img) {
  max-width: 100%;
  border-radius: 0.5rem;
  margin: 1.75rem auto;
  display: block;
}

.prose-canvas :deep(.inline-code) {
  font-family: 'Geist Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.87em;
  padding: 0.14rem 0.38rem;
  border-radius: 0.25rem;
  background: #f2f2f4;
  color: #18181b;
}

.prose-canvas :deep(.code-shell) {
  margin: 1.65rem 0;
  border-radius: 0.625rem;
  border: 1px solid #e6e6ea;
  background: #f6f6f8;
  overflow: hidden;
}

.prose-canvas :deep(.code-toolbar) {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.5rem 0.875rem;
  border-bottom: 1px solid #e9e9ed;
  color: #6e6e73;
  font-size: 12px;
}

.prose-canvas :deep(.code-lang) {
  font-family: 'Geist Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
  text-transform: lowercase;
  letter-spacing: 0.02em;
}

.prose-canvas :deep(.code-copy-btn) {
  font-size: 12px;
  padding: 0.18rem 0.55rem;
  border-radius: 0.3rem;
  border: 1px solid #dfdfe4;
  background: #ffffff;
  color: #3f3f46;
  cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease;
}

.prose-canvas :deep(.code-copy-btn:hover) {
  background: #f0f0f3;
  color: #0a0a0a;
}

.prose-canvas :deep(.code-block) {
  margin: 0;
  padding: 1rem 1.15rem;
  overflow-x: auto;
  scrollbar-width: thin;
  scrollbar-color: rgba(128, 128, 128, 0.22) transparent;
}

.prose-canvas :deep(.code-block::-webkit-scrollbar) {
  height: 5px;
}
.prose-canvas :deep(.code-block::-webkit-scrollbar-track) {
  background: transparent;
}
.prose-canvas :deep(.code-block::-webkit-scrollbar-thumb) {
  background: rgba(128, 128, 128, 0.2);
  border-radius: 999px;
}

.prose-canvas :deep(.code-block code) {
  font-family: 'Geist Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.86rem;
  line-height: 1.68;
  color: #18181b;
  white-space: pre;
  display: block;
}

.prose-canvas :deep(.hljs-comment),
.prose-canvas :deep(.hljs-quote) {
  color: #71717a;
  font-style: italic;
}
.prose-canvas :deep(.hljs-keyword),
.prose-canvas :deep(.hljs-selector-tag),
.prose-canvas :deep(.hljs-type) {
  color: #7c3aed;
}
.prose-canvas :deep(.hljs-string),
.prose-canvas :deep(.hljs-addition) {
  color: #0f766e;
}
.prose-canvas :deep(.hljs-number),
.prose-canvas :deep(.hljs-literal) {
  color: #b45309;
}
.prose-canvas :deep(.hljs-function),
.prose-canvas :deep(.hljs-title) {
  color: #1d4ed8;
}
.prose-canvas :deep(.hljs-built_in),
.prose-canvas :deep(.hljs-attr) {
  color: #0369a1;
}
.prose-canvas :deep(.hljs-deletion) {
  color: #be123c;
}

.prose-canvas :deep(.md-table-wrapper) {
  overflow-x: auto;
  margin: 1.75rem 0;
}

.prose-canvas :deep(.md-table) {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.92rem;
}

.prose-canvas :deep(.md-table th),
.prose-canvas :deep(.md-table td) {
  padding: 0.7rem 0.85rem;
  border-bottom: 1px solid #e5e5e5;
  text-align: left;
}

.prose-canvas :deep(.md-table th) {
  font-weight: 600;
  color: #0a0a0a;
  border-bottom-color: #d4d4d8;
}

@media (max-width: 640px) {
  .prose-canvas {
    font-size: 15.5px;
    line-height: 1.78;
  }
}
</style>
