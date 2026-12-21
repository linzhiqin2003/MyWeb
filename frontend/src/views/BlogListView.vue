<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import axios from 'axios'
import API_BASE_URL from '../config/api'
import {
  formatBlogDate,
  getDisplaySummary,
  partitionBlogPosts,
  pickArtworkVariant,
} from '../utils/blogFormat'
import BlogCoverArt from '../components/blog/BlogCoverArt.vue'
import BlogSearchModal from '../components/blog/BlogSearchModal.vue'

const route = useRoute()
const router = useRouter()

const posts = ref([])
const categories = ref([])
const tags = ref([])
const loading = ref(true)
const loadError = ref('')

// Single-axis active filters: category slug, tag name, or year string
const selectedCategory = ref(typeof route.query.category === 'string' ? route.query.category : '')
const selectedTag = ref(typeof route.query.tag === 'string' ? route.query.tag : '')
const selectedYear = ref(typeof route.query.year === 'string' ? route.query.year : '')
const searchOpen = ref(false)

const visibleCategories = computed(() =>
  categories.value.filter((cat) => (cat.post_count ?? 0) > 0)
)

const visibleTags = computed(() =>
  tags.value.filter((tag) => (tag.post_count ?? 0) > 0)
)

const availableYears = computed(() => {
  const counts = new Map()
  for (const p of posts.value) {
    const raw = p.published_at || p.created_at
    if (!raw) continue
    const y = String(new Date(raw).getFullYear())
    if (!/^\d{4}$/.test(y)) continue
    counts.set(y, (counts.get(y) || 0) + 1)
  }
  return Array.from(counts.entries())
    .sort((a, b) => Number(b[0]) - Number(a[0]))
    .map(([year, count]) => ({ year, count }))
})

const hasActiveFilter = computed(
  () => Boolean(selectedCategory.value || selectedTag.value || selectedYear.value)
)

const filteredPosts = computed(() => {
  let list = posts.value
  if (selectedCategory.value) {
    list = list.filter((p) => p.category?.slug === selectedCategory.value)
  }
  if (selectedTag.value) {
    list = list.filter((p) => (p.tags || []).some((t) => t.name === selectedTag.value))
  }
  if (selectedYear.value) {
    list = list.filter((p) => {
      const raw = p.published_at || p.created_at
      return raw ? String(new Date(raw).getFullYear()) === selectedYear.value : false
    })
  }
  return list
})

const partitioned = computed(() => partitionBlogPosts(filteredPosts.value))
const galleryPosts = computed(() => partitioned.value.galleryPosts)
const listPosts = computed(() => partitioned.value.listPosts)

const mobileLeadPost = computed(() => galleryPosts.value[0] || null)
const mobileListPosts = computed(() => {
  if (!mobileLeadPost.value) return []
  return filteredPosts.value.filter((p) => p.id !== mobileLeadPost.value.id)
})

const galleryVariantMap = computed(() => {
  const used = new Set()
  const map = new Map()
  for (const post of galleryPosts.value) {
    let v = pickArtworkVariant(post, 6)
    let guard = 0
    while (used.has(v) && guard < 6) {
      v = (v + 1) % 6
      guard++
    }
    used.add(v)
    map.set(post.id, v)
  }
  return map
})

const currentCategoryObj = computed(() =>
  categories.value.find((c) => c.slug === selectedCategory.value) || null
)

const pageHeading = computed(() => {
  if (currentCategoryObj.value) return currentCategoryObj.value.name
  if (selectedTag.value) return `# ${selectedTag.value}`
  if (selectedYear.value) return selectedYear.value
  return 'Blog'
})

const fetchInitialData = async () => {
  loading.value = true
  loadError.value = ''
  try {
    const [postsRes, catsRes, tagsRes] = await Promise.all([
      axios.get(`${API_BASE_URL}/api/blog/posts/`),
      axios.get(`${API_BASE_URL}/api/blog/categories/`),
      axios.get(`${API_BASE_URL}/api/blog/tags/`),
    ])
    posts.value = Array.isArray(postsRes.data) ? postsRes.data : []
    categories.value = Array.isArray(catsRes.data) ? catsRes.data : []
    tags.value = Array.isArray(tagsRes.data) ? tagsRes.data : []
    if (
      selectedCategory.value &&
      !categories.value.some((c) => c.slug === selectedCategory.value)
    ) {
      selectedCategory.value = ''
    }
  } catch (err) {
    console.error('Failed to load blog data', err)
    loadError.value = '文章列表加载失败，请稍后重试。'
  } finally {
    loading.value = false
  }
}

const clearFilters = () => {
  selectedCategory.value = ''
  selectedTag.value = ''
  selectedYear.value = ''
  if (Object.keys(route.query).length > 0) {
    router.replace({ path: '/blog' })
  }
}

const selectCategory = (slug) => {
  if (selectedCategory.value === slug) {
    clearFilters()
    return
  }
  selectedCategory.value = slug
  selectedTag.value = ''
  selectedYear.value = ''
  router.replace({ path: '/blog', query: { category: slug } })
}

const selectTag = (tagName) => {
  if (selectedTag.value === tagName) {
    clearFilters()
    return
  }
  selectedCategory.value = ''
  selectedTag.value = tagName
  selectedYear.value = ''
  router.replace({ path: '/blog', query: { tag: tagName } })
}

const selectYear = (year) => {
  if (selectedYear.value === year) {
    clearFilters()
    return
  }
  selectedCategory.value = ''
  selectedTag.value = ''
  selectedYear.value = year
  router.replace({ path: '/blog', query: { year } })
}

const onGlobalKeydown = (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    searchOpen.value = !searchOpen.value
  }
}

watch(
  () => [route.query.category, route.query.tag, route.query.year],
  ([cat, tag, year]) => {
    selectedCategory.value = typeof cat === 'string' ? cat : ''
    selectedTag.value = typeof tag === 'string' ? tag : ''
    selectedYear.value = typeof year === 'string' ? year : ''
  }
)

onMounted(() => {
  document.body.style.backgroundColor = '#ffffff'
  fetchInitialData()
  window.addEventListener('keydown', onGlobalKeydown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', onGlobalKeydown)
})
</script>

<template>
  <div class="blog-shell min-h-screen bg-white text-[#0A0A0A]">
    <!-- Mobile & Tablet Sticky Header (< 1024px) -->
    <header class="lg:hidden sticky top-0 z-40 border-b border-[#EBEBEB] bg-white/95 backdrop-blur-md">
      <div class="flex items-center justify-between h-14 px-4 sm:px-6">
        <div class="flex items-center gap-2.5 min-w-0">
          <router-link
            to="/"
            class="text-[17px] font-semibold tracking-[-0.03em] transition-opacity hover:opacity-70"
          >
            LZQ
          </router-link>
          <span class="text-[15px] text-[#D4D4D8] select-none" aria-hidden="true">/</span>
          <button
            type="button"
            class="text-[16px] font-medium tracking-[-0.02em] transition-opacity hover:opacity-70"
            @click="clearFilters"
          >
            Blog
          </button>
        </div>

        <div class="flex items-center gap-2">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-[#E2E2E6] bg-[#FAFAFB] text-[13px] text-[#3F3F46] hover:border-[#BDBDC4] hover:text-[#0A0A0A] transition-colors"
            aria-label="搜索文章"
            @click="searchOpen = true"
          >
            <svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <span>搜索</span>
          </button>

          <a
            href="https://github.com/linzhiqin2003"
            target="_blank"
            rel="noopener noreferrer"
            class="w-9 h-9 flex items-center justify-center rounded-lg text-[#52525B] hover:text-[#0A0A0A] hover:bg-black/[0.04] transition-colors"
            aria-label="GitHub"
            title="GitHub"
          >
            <svg class="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
            </svg>
          </a>
        </div>
      </div>

      <!-- Mobile Horizontal Category Tab Bar (shown only when categories exist) -->
      <nav
        v-if="visibleCategories.length > 0"
        class="blog-mobile-tabs flex items-center gap-5 px-4 sm:px-6 overflow-x-auto"
        aria-label="博客分类"
      >
        <button
          type="button"
          class="blog-mobile-tab relative shrink-0 py-2.5 text-[13.5px] transition-colors whitespace-nowrap"
          :class="!hasActiveFilter ? 'text-[#0A0A0A] font-medium' : 'text-[#6E6E73] hover:text-[#0A0A0A]'"
          :aria-current="!hasActiveFilter ? 'page' : undefined"
          @click="clearFilters"
        >
          全部文章
          <span v-if="!hasActiveFilter" class="absolute left-0 right-0 bottom-0 h-[1.5px] bg-[#0A0A0A]" />
        </button>

        <button
          v-for="cat in visibleCategories"
          :key="cat.id"
          type="button"
          class="blog-mobile-tab relative shrink-0 py-2.5 text-[13.5px] transition-colors whitespace-nowrap"
          :class="selectedCategory === cat.slug ? 'text-[#0A0A0A] font-medium' : 'text-[#6E6E73] hover:text-[#0A0A0A]'"
          :aria-current="selectedCategory === cat.slug ? 'page' : undefined"
          @click="selectCategory(cat.slug)"
        >
          {{ cat.name }}
          <span v-if="selectedCategory === cat.slug" class="absolute left-0 right-0 bottom-0 h-[1.5px] bg-[#0A0A0A]" />
        </button>
      </nav>
    </header>

    <!-- Desktop Two-Zone OpenAI Editorial Layout -->
    <div class="flex min-h-screen">
      <!-- Fixed Narrow Left Rail (>= 1024px) -->
      <aside class="hidden lg:block w-[236px] shrink-0 self-stretch border-r border-[#ECECEE] bg-white">
        <div class="sticky top-0 h-screen flex flex-col justify-between px-7 py-9 overflow-y-auto blog-rail-scroll">
          <div>
            <!-- Brand Wordmark + Quiet Editorial Descriptor -->
            <router-link
              to="/"
              class="inline-block text-[22px] font-semibold tracking-[-0.035em] leading-none transition-opacity hover:opacity-70"
            >
              LZQ
            </router-link>
            <p class="mt-2.5 text-[12.5px] leading-relaxed text-[#71717A]">
              随笔、思考与技术笔记
            </p>

            <!-- Primary Index Navigation -->
            <nav class="mt-9 flex flex-col gap-2.5" aria-label="博客目录">
              <button
                type="button"
                class="flex items-baseline justify-between gap-3 text-left text-[14px] leading-snug py-0.5 transition-colors"
                :class="!hasActiveFilter ? 'text-[#0A0A0A] font-semibold' : 'text-[#6E6E73] hover:text-[#0A0A0A]'"
                @click="clearFilters"
              >
                <span>全部文章</span>
                <span class="font-mono text-[11.5px] tabular-nums text-[#A1A1AA]">
                  {{ posts.length }}
                </span>
              </button>

              <button
                v-for="cat in visibleCategories"
                :key="cat.id"
                type="button"
                class="flex items-baseline justify-between gap-3 text-left text-[14px] leading-snug py-0.5 transition-colors"
                :title="cat.name"
                :class="selectedCategory === cat.slug ? 'text-[#0A0A0A] font-semibold' : 'text-[#6E6E73] hover:text-[#0A0A0A]'"
                @click="selectCategory(cat.slug)"
              >
                <span class="truncate">{{ cat.name }}</span>
                <span class="font-mono text-[11.5px] tabular-nums text-[#A1A1AA] shrink-0">
                  {{ cat.post_count }}
                </span>
              </button>
            </nav>

            <!-- Quiet Tag Filter List (appears automatically once tags exist) -->
            <div v-if="visibleTags.length > 0" class="mt-8 pt-6 border-t border-[#F0F0F2]">
              <div class="flex flex-wrap gap-x-3.5 gap-y-2">
                <button
                  v-for="tag in visibleTags"
                  :key="tag.id"
                  type="button"
                  class="text-[12.5px] transition-colors"
                  :class="selectedTag === tag.name ? 'text-[#0A0A0A] font-semibold underline underline-offset-4' : 'text-[#71717A] hover:text-[#0A0A0A]'"
                  @click="selectTag(tag.name)"
                >
                  #{{ tag.name }}
                </button>
              </div>
            </div>

            <!-- Quiet Year Archive (appears once posts span entries) -->
            <div v-if="availableYears.length > 0" class="mt-7 pt-6 border-t border-[#F0F0F2]">
              <div class="flex flex-col gap-2">
                <button
                  v-for="item in availableYears"
                  :key="item.year"
                  type="button"
                  class="flex items-baseline justify-between text-[13px] font-mono tabular-nums transition-colors"
                  :class="selectedYear === item.year ? 'text-[#0A0A0A] font-semibold' : 'text-[#71717A] hover:text-[#0A0A0A]'"
                  @click="selectYear(item.year)"
                >
                  <span>{{ item.year }}</span>
                  <span class="text-[11.5px] text-[#A1A1AA]">{{ item.count }}</span>
                </button>
              </div>
            </div>
          </div>

          <!-- Bottom Navigation + Official GitHub Logo -->
          <div class="pt-6 border-t border-[#F0F0F2] flex flex-col gap-3 text-[13.5px]">
            <router-link
              to="/"
              class="inline-flex items-center gap-2 text-[#6E6E73] hover:text-[#0A0A0A] transition-colors"
            >
              <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m12 19-7-7 7-7" />
                <path d="M19 12H5" />
              </svg>
              <span>返回主页</span>
            </router-link>

            <a
              href="https://github.com/linzhiqin2003"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex items-center gap-2 text-[#6E6E73] hover:text-[#0A0A0A] transition-colors"
            >
              <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
              </svg>
              <span>GitHub</span>
            </a>
          </div>
        </div>
      </aside>

      <!-- Main Gallery Stage -->
      <main class="flex-1 min-w-0 flex flex-col justify-between">
        <div class="w-full max-w-[1140px] px-4 sm:px-6 lg:px-14 pt-7 sm:pt-10 lg:pt-12 pb-20">
          <!-- Display Page Title + Clear Search Trigger -->
          <div class="mb-7 sm:mb-9 lg:mb-10 flex items-center justify-between gap-4">
            <div class="flex items-baseline gap-4 min-w-0">
              <h1 class="text-[32px] sm:text-[42px] lg:text-[48px] font-semibold tracking-[-0.035em] leading-[1.08] text-balance truncate">
                {{ pageHeading }}
              </h1>
              <button
                v-if="hasActiveFilter"
                type="button"
                class="text-[13px] shrink-0 text-[#6E6E73] hover:text-[#0A0A0A] transition-colors"
                @click="clearFilters"
              >
                查看全部
              </button>
            </div>

            <!-- Unmistakable Desktop Search Trigger -->
            <button
              type="button"
              class="hidden lg:inline-flex items-center justify-between gap-6 h-10 w-[240px] px-3.5 rounded-lg border border-[#E2E2E6] bg-[#FAFAFB] text-[13.5px] text-[#52525B] hover:border-[#BDBDC4] hover:text-[#0A0A0A] shrink-0 transition-colors"
              aria-label="搜索文章"
              @click="searchOpen = true"
            >
              <span class="inline-flex items-center gap-2">
                <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
                <span>搜索文章…</span>
              </span>
              <kbd class="font-mono text-[11px] px-1.5 py-0.5 rounded border border-[#E2E2E6] bg-white text-[#71717A] leading-none">
                ⌘K
              </kbd>
            </button>
          </div>

          <!-- Cold Initial Loading Skeleton -->
          <div v-if="loading" aria-busy="true" aria-label="加载中">
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-7 gap-y-10">
              <div v-for="n in 3" :key="n">
                <div class="aspect-[4/3] w-full animate-pulse bg-[#F2F2F4]" />
                <div class="mt-4 h-5 w-4/5 rounded animate-pulse bg-[#EFEFF1]" />
                <div class="mt-2.5 h-3.5 w-1/2 rounded animate-pulse bg-[#F4F4F6]" />
              </div>
            </div>
          </div>

          <!-- Error State -->
          <div v-else-if="loadError" class="py-20 border-t border-[#E5E5E5]">
            <p class="text-[15px] text-[#6E6E73]">{{ loadError }}</p>
            <button
              type="button"
              class="mt-4 text-[14px] font-medium underline underline-offset-4 transition-opacity hover:opacity-70"
              @click="fetchInitialData"
            >
              重新加载
            </button>
          </div>

          <!-- Editorial Empty State (calm monochrome animated drafting emblem) -->
          <div v-else-if="filteredPosts.length === 0" class="border-t border-[#E5E5E5] py-16 sm:py-20">
            <div class="grid grid-cols-1 md:grid-cols-12 gap-8 md:gap-10 items-center">
              <div class="md:col-span-5">
                <div class="aspect-[4/3] w-full bg-[#F5F5F7] overflow-hidden border border-[#ECECEE]">
                  <svg viewBox="0 0 400 300" class="w-full h-full block empty-svg-art" aria-hidden="true">
                    <rect width="400" height="300" fill="#F5F5F7" />
                    <circle class="empty-sun" cx="288" cy="96" r="40" fill="#E6E7EB" />
                    <line class="empty-line" x1="0" y1="186" x2="400" y2="186" stroke="#18181B" stroke-width="1" opacity="0.45" pathLength="1" />
                    <g fill="none" stroke="#18181B" stroke-width="0.75" opacity="0.22">
                      <line x1="200" y1="186" x2="40" y2="300" />
                      <line x1="200" y1="186" x2="120" y2="300" />
                      <line x1="200" y1="186" x2="200" y2="300" />
                      <line x1="200" y1="186" x2="280" y2="300" />
                      <line x1="200" y1="186" x2="360" y2="300" />
                      <line x1="0" y1="212" x2="400" y2="212" />
                      <line x1="0" y1="246" x2="400" y2="246" />
                    </g>
                    <!-- Minimal editorial folio sheet -->
                    <rect x="64" y="66" width="136" height="168" fill="#FFFFFF" stroke="#18181B" stroke-width="1" opacity="0.92" />
                    <line class="empty-line" style="--d: 120ms" x1="88" y1="104" x2="164" y2="104" stroke="#18181B" stroke-width="1.5" opacity="0.75" pathLength="1" />
                    <line class="empty-line" style="--d: 240ms" x1="88" y1="126" x2="176" y2="126" stroke="#A1A1AA" stroke-width="1" pathLength="1" />
                    <line class="empty-line" style="--d: 340ms" x1="88" y1="142" x2="158" y2="142" stroke="#A1A1AA" stroke-width="1" pathLength="1" />
                    <line class="empty-line" style="--d: 440ms" x1="88" y1="158" x2="170" y2="158" stroke="#A1A1AA" stroke-width="1" pathLength="1" />
                  </svg>
                </div>
              </div>
              <div class="md:col-span-7 max-w-[440px]">
                <h2 class="text-[22px] sm:text-[26px] font-semibold tracking-[-0.025em] leading-snug text-[#0A0A0A]">
                  {{ hasActiveFilter ? '当前筛选下暂无文章' : '第一篇正在路上' }}
                </h2>
                <p class="mt-3 text-[15px] leading-[1.75] text-[#6E6E73]">
                  {{
                    hasActiveFilter
                      ? '换个分类或标签看看，或者回到全部文章列表。'
                      : '这里会慢慢收集零散的个人哲思、阅读笔记与技术总结。'
                  }}
                </p>
                <div class="mt-6 flex flex-wrap items-center gap-5 text-[13.5px]">
                  <button
                    v-if="hasActiveFilter"
                    type="button"
                    class="font-medium text-[#0A0A0A] underline underline-offset-4 hover:opacity-65 transition-opacity"
                    @click="clearFilters"
                  >
                    返回全部文章
                  </button>
                  <router-link
                    v-else
                    to="/"
                    class="inline-flex items-center gap-1.5 font-medium text-[#0A0A0A] underline underline-offset-4 hover:opacity-65 transition-opacity"
                  >
                    <span>先逛逛主页</span>
                  </router-link>
                </div>
              </div>
            </div>
          </div>

          <!-- Gallery + Newsroom List Content -->
          <div v-else>
            <!-- Mobile Layout (< 640px) -->
            <div class="sm:hidden">
              <router-link
                v-if="mobileLeadPost"
                :to="`/blog/${mobileLeadPost.slug}`"
                class="blog-gallery-card block group"
              >
                <div class="aspect-[4/3] w-full overflow-hidden">
                  <BlogCoverArt
                    :post="mobileLeadPost"
                    :isDark="false"
                    :variantOverride="galleryVariantMap.get(mobileLeadPost.id)"
                  />
                </div>
                <h2 class="mt-4 text-[20px] font-semibold tracking-[-0.02em] leading-[1.32] group-hover:opacity-70 transition-opacity">
                  {{ mobileLeadPost.title }}
                </h2>
                <p
                  v-if="getDisplaySummary(mobileLeadPost)"
                  class="mt-2 text-[14px] leading-relaxed text-[#52525B] line-clamp-2"
                >
                  {{ getDisplaySummary(mobileLeadPost) }}
                </p>
                <div class="mt-2.5 flex items-center gap-3 text-[12.5px] text-[#6E6E73]">
                  <span v-if="mobileLeadPost.category?.name" class="truncate">
                    {{ mobileLeadPost.category.name }}
                  </span>
                  <span class="font-mono tabular-nums shrink-0">
                    {{ formatBlogDate(mobileLeadPost.published_at || mobileLeadPost.created_at) }}
                  </span>
                  <span v-if="mobileLeadPost.reading_time" class="font-mono tabular-nums shrink-0">
                    {{ mobileLeadPost.reading_time }} min
                  </span>
                </div>
              </router-link>

              <div v-if="mobileListPosts.length > 0" class="mt-8 border-t border-[#E5E5E5]">
                <router-link
                  v-for="post in mobileListPosts"
                  :key="post.id"
                  :to="`/blog/${post.slug}`"
                  class="block py-4 border-b border-[#E5E5E5] transition-opacity active:opacity-60"
                >
                  <h3 class="text-[16px] font-medium tracking-[-0.015em] leading-[1.4]">
                    {{ post.title }}
                  </h3>
                  <div class="mt-1.5 flex items-center gap-3 text-[12.5px] text-[#6E6E73]">
                    <span v-if="post.category?.name" class="truncate">
                      {{ post.category.name }}
                    </span>
                    <span class="font-mono tabular-nums shrink-0">
                      {{ formatBlogDate(post.published_at || post.created_at) }}
                    </span>
                    <span v-if="post.reading_time" class="font-mono tabular-nums shrink-0">
                      {{ post.reading_time }} min
                    </span>
                  </div>
                </router-link>
              </div>
            </div>

            <!-- Tablet & Desktop Layout (>= 640px) -->
            <div class="hidden sm:block">
              <!-- Single-Article Editorial Lead Split (when exactly 1 article exists: full-width magazine poise) -->
              <section v-if="galleryPosts.length === 1 && listPosts.length === 0" aria-label="精选文章" class="border-t border-[#E5E5E5] pt-10">
                <router-link
                  :to="`/blog/${galleryPosts[0].slug}`"
                  class="blog-gallery-card group grid grid-cols-12 gap-8 lg:gap-11 items-center"
                >
                  <div class="col-span-12 md:col-span-7 aspect-[16/10] w-full overflow-hidden border border-[#ECECEE]">
                    <BlogCoverArt
                      :post="galleryPosts[0]"
                      :isDark="false"
                      format="wide"
                      :variantOverride="galleryVariantMap.get(galleryPosts[0].id)"
                    />
                  </div>
                  <div class="col-span-12 md:col-span-5">
                    <div class="flex items-center gap-3 text-[12.5px] text-[#6E6E73]">
                      <span v-if="galleryPosts[0].category?.name">{{ galleryPosts[0].category.name }}</span>
                      <span class="font-mono tabular-nums">
                        {{ formatBlogDate(galleryPosts[0].published_at || galleryPosts[0].created_at) }}
                      </span>
                      <span v-if="galleryPosts[0].reading_time" class="font-mono tabular-nums text-[#8E8E93]">
                        {{ galleryPosts[0].reading_time }} min
                      </span>
                    </div>
                    <h2 class="mt-3 text-[24px] lg:text-[30px] font-semibold tracking-[-0.03em] leading-[1.24] text-[#0A0A0A] group-hover:opacity-65 transition-opacity">
                      {{ galleryPosts[0].title }}
                    </h2>
                    <p
                      v-if="getDisplaySummary(galleryPosts[0])"
                      class="mt-3.5 text-[15px] leading-[1.7] text-[#52525B]"
                    >
                      {{ getDisplaySummary(galleryPosts[0]) }}
                    </p>
                    <div v-if="galleryPosts[0].tags?.length" class="mt-4 flex flex-wrap gap-3 text-[12.5px] text-[#71717A]">
                      <span v-for="t in galleryPosts[0].tags" :key="t.id">#{{ t.name }}</span>
                    </div>
                    <div class="mt-6 inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[#0A0A0A]">
                      <span>阅读全文</span>
                      <span class="transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true">→</span>
                    </div>
                  </div>
                </router-link>
              </section>

              <!-- Multi-Article Featured Gallery Grid (2 or 3 columns) -->
              <section v-else aria-label="精选文章">
                <div
                  class="grid gap-x-7 gap-y-10"
                  :class="galleryPosts.length === 2 ? 'grid-cols-2' : 'grid-cols-2 lg:grid-cols-3'"
                >
                  <router-link
                    v-for="(post, idx) in galleryPosts"
                    :key="post.id"
                    :to="`/blog/${post.slug}`"
                    class="blog-gallery-card group block"
                    :class="galleryPosts.length === 3 && idx === 0 ? 'sm:col-span-2 lg:col-span-1' : ''"
                  >
                    <div
                      class="w-full overflow-hidden"
                      :class="galleryPosts.length === 3 && idx === 0 ? 'sm:aspect-[16/9] lg:aspect-[1.08/1]' : 'aspect-[1.08/1]'"
                    >
                      <BlogCoverArt
                        :post="post"
                        :isDark="false"
                        :variantOverride="galleryVariantMap.get(post.id)"
                      />
                    </div>
                    <h2 class="mt-4 text-[17px] font-semibold tracking-[-0.02em] leading-[1.36] line-clamp-2 transition-opacity duration-200 group-hover:opacity-65">
                      {{ post.title }}
                    </h2>
                    <p
                      v-if="getDisplaySummary(post)"
                      class="mt-1.5 text-[13.5px] leading-[1.58] text-[#52525B] line-clamp-2"
                    >
                      {{ getDisplaySummary(post) }}
                    </p>
                    <div class="mt-2.5 flex items-center gap-3 text-[12.5px] text-[#6E6E73]">
                      <span v-if="post.category?.name" class="truncate">
                        {{ post.category.name }}
                      </span>
                      <span class="font-mono tabular-nums shrink-0">
                        {{ formatBlogDate(post.published_at || post.created_at) }}
                      </span>
                      <span v-if="post.reading_time" class="font-mono tabular-nums shrink-0 text-[#8E8E93]">
                        {{ post.reading_time }} min
                      </span>
                    </div>
                  </router-link>
                </div>
              </section>

              <!-- Newsroom Hairline List -->
              <section v-if="listPosts.length > 0" class="mt-14 lg:mt-16" aria-label="最新文章">
                <h2 class="text-[20px] font-semibold tracking-[-0.025em] mb-4">
                  最新文章
                </h2>
                <div class="border-t border-[#E5E5E5]">
                  <router-link
                    v-for="post in listPosts"
                    :key="post.id"
                    :to="`/blog/${post.slug}`"
                    class="group flex items-baseline justify-between gap-6 py-4 border-b border-[#E5E5E5] hover:border-[#BDBDC2] transition-colors"
                  >
                    <div class="min-w-0 flex-1">
                      <h3 class="text-[15.5px] font-medium tracking-[-0.015em] leading-snug truncate transition-opacity duration-200 group-hover:opacity-60">
                        {{ post.title }}
                      </h3>
                      <p
                        v-if="getDisplaySummary(post)"
                        class="mt-1 text-[13px] text-[#71717A] truncate"
                      >
                        {{ getDisplaySummary(post) }}
                      </p>
                    </div>
                    <div class="flex items-center gap-5 shrink-0 text-[13px] text-[#6E6E73]">
                      <span v-if="post.category?.name" class="hidden md:inline">
                        {{ post.category.name }}
                      </span>
                      <span v-if="post.reading_time" class="hidden sm:inline font-mono tabular-nums text-[#8E8E93]">
                        {{ post.reading_time }} min
                      </span>
                      <span class="font-mono tabular-nums">
                        {{ formatBlogDate(post.published_at || post.created_at) }}
                      </span>
                    </div>
                  </router-link>
                </div>
              </section>
            </div>
          </div>
        </div>

        <!-- Ultra-Quiet Footer (GitHub logo on mobile; copyright on desktop without duplicate links) -->
        <footer class="w-full max-w-[1140px] px-4 sm:px-6 lg:px-14 pb-10">
          <div class="pt-6 border-t border-[#ECECEE] flex items-center justify-between text-[12.5px] text-[#8E8E93]">
            <span>© 2026 LZQ</span>
            <div class="flex items-center gap-4 lg:hidden">
              <router-link to="/" class="hover:text-[#0A0A0A] transition-colors">
                主页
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
      </main>
    </div>

    <!-- Full-Text Command-K Search Modal -->
    <BlogSearchModal
      :open="searchOpen"
      :posts="posts"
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

.blog-mobile-tabs {
  overflow-y: hidden;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.blog-mobile-tabs::-webkit-scrollbar {
  display: none;
}

.blog-rail-scroll {
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.blog-rail-scroll::-webkit-scrollbar {
  display: none;
}

.blog-shell button:focus-visible,
.blog-shell a:focus-visible {
  outline: 1.5px solid currentColor;
  outline-offset: 2px;
  border-radius: 4px;
}

.line-clamp-2 {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.empty-line {
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  animation: emptyDraw 900ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  animation-delay: var(--d, 0ms);
}

.empty-sun {
  animation: emptyFloat 8s ease-in-out infinite;
  will-change: transform;
}

@keyframes emptyDraw {
  to {
    stroke-dashoffset: 0;
  }
}

@keyframes emptyFloat {
  0%, 100% {
    transform: translate3d(0, 0, 0);
  }
  50% {
    transform: translate3d(0, -4px, 0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .empty-line,
  .empty-sun {
    animation: none !important;
    stroke-dasharray: none !important;
    stroke-dashoffset: 0 !important;
  }
}
</style>
