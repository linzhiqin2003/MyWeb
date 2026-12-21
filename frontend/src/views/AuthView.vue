<script setup>
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useAuthStore } from '../store/auth'
import { tarotExternalHref } from '../config/hosts'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
const tarotHref = tarotExternalHref()

// Form state
const mode = ref('login') // 'login' | 'register'
const email = ref('')
const password = ref('')
const nickname = ref('')
const showPassword = ref(false)
const error = ref('')
const loading = ref(false)
const success = ref(false)

// Interactive pixel character & OS window micro-states
const focusedField = ref('') // '' | 'nickname' | 'email' | 'password'
const hoveringAvatar = ref(false)
const windowShaking = ref(false)
const windowShaded = ref(false)
const windowReady = ref(false)
const bootFlash = ref(true)
const typingPulse = ref(false)
const selectedIcon = ref('')
let pulseTimer = null

const onFieldKeydown = () => {
  typingPulse.value = false
  clearTimeout(pulseTimer)
  requestAnimationFrame(() => {
    typingPulse.value = true
    pulseTimer = setTimeout(() => {
      typingPulse.value = false
    }, 110)
  })
}

// Draggable Classic OS window (desktop pointer drag on titlebar)
const dragOffset = ref({ x: 0, y: 0 })
const isDragging = ref(false)
let dragStart = { px: 0, py: 0, ox: 0, oy: 0 }

const onTitlebarPointerDown = (e) => {
  if (e.target.closest('button, a')) return
  if (window.innerWidth < 768) return
  isDragging.value = true
  dragStart = {
    px: e.clientX,
    py: e.clientY,
    ox: dragOffset.value.x,
    oy: dragOffset.value.y,
  }
  e.currentTarget.setPointerCapture?.(e.pointerId)
}

const onTitlebarPointerMove = (e) => {
  if (!isDragging.value) return
  const maxX = Math.max(80, Math.floor((window.innerWidth - 520) / 2))
  const maxY = Math.max(60, Math.floor((window.innerHeight - 440) / 2))
  const nx = Math.max(-maxX, Math.min(maxX, dragStart.ox + (e.clientX - dragStart.px)))
  const ny = Math.max(-maxY, Math.min(maxY, dragStart.oy + (e.clientY - dragStart.py)))
  dragOffset.value = { x: Math.round(nx), y: Math.round(ny) }
}

const onTitlebarPointerUp = () => {
  isDragging.value = false
}

const resetWindowPosition = () => {
  dragOffset.value = { x: 0, y: 0 }
}

const windowStyle = computed(() => {
  if (dragOffset.value.x === 0 && dragOffset.value.y === 0) return {}
  return {
    transform: `translate3d(${dragOffset.value.x}px, ${dragOffset.value.y}px, 0)`,
  }
})

// Reactive sprite portrait mood:
// - success   -> emote celebrate (arms up!)
// - error     -> emote surprised
// - password  -> rest sleep (eyes politely closed!)
// - loading   -> emote thinking
// - email/nick/hover -> core wave (welcoming)
// - idle      -> core idle + natural blink
const avatarMood = computed(() => {
  if (success.value) return 'celebrate'
  if (error.value) return 'surprised'
  if (focusedField.value === 'password' && !showPassword.value) return 'shy'
  if (loading.value) return 'thinking'
  if (hoveringAvatar.value || focusedField.value === 'email' || focusedField.value === 'nickname') {
    return 'wave'
  }
  return 'idle'
})

// Reactive crisp typewriter status line inside the OS dialog
const targetStatusText = computed(() => {
  if (success.value) return mode.value === 'login' ? '验证通过，正在进入…' : '创建成功，正在进入…'
  if (error.value) return error.value
  if (loading.value) return '正在核验通行凭据…'
  if (focusedField.value === 'password' && !showPassword.value) return '我闭上眼了，放心输入'
  if (focusedField.value === 'password' && showPassword.value) return '明文预览中，注意周围'
  if (focusedField.value === 'email') return '输入你的邮箱地址'
  if (focusedField.value === 'nickname') return '起个好听的称呼吧'
  return mode.value === 'login' ? '请输入通行凭据' : '填写信息注册新账号'
})

const typedStatus = ref('')
let typeTimer = null

const runStatusTypewriter = (text) => {
  clearTimeout(typeTimer)
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    typedStatus.value = text
    return
  }
  let idx = 0
  const step = () => {
    idx += 1
    typedStatus.value = text.slice(0, idx)
    if (idx < text.length) {
      typeTimer = setTimeout(step, 26)
    }
  }
  typedStatus.value = text.slice(0, 1)
  if (text.length > 1) {
    typeTimer = setTimeout(step, 26)
  }
}

watch(targetStatusText, (next) => runStatusTypewriter(next), { immediate: true })

const triggerErrorShake = () => {
  windowShaking.value = false
  requestAnimationFrame(() => {
    windowShaking.value = true
    setTimeout(() => {
      windowShaking.value = false
    }, 380)
  })
}

const switchMode = (nextMode) => {
  if (mode.value === nextMode) return
  mode.value = nextMode
  error.value = ''
  windowShaded.value = false
}

const handleSubmit = async () => {
  if (!email.value.trim() || !password.value) {
    error.value = mode.value === 'login' ? '请输入邮箱和密码' : '请填写所有必填项'
    triggerErrorShake()
    return
  }
  loading.value = true
  error.value = ''
  success.value = false
  try {
    if (mode.value === 'login') {
      await authStore.login(email.value.trim(), password.value)
    } else {
      await authStore.register(email.value.trim(), password.value, nickname.value.trim())
    }
    success.value = true
    const redirectPath = route.query.redirect || '/kitchen'
    setTimeout(() => router.push(redirectPath), 520)
  } catch (err) {
    const data = err.response?.data
    if (err.response?.status === 401) {
      error.value = '邮箱或密码错误'
    } else if (data) {
      const firstError = typeof data === 'string'
        ? data
        : data.detail || Object.values(data).flat()[0] || '操作失败'
      error.value = firstError
    } else {
      error.value = '网络错误，请稍后重试'
    }
    triggerErrorShake()
  } finally {
    loading.value = false
  }
}

// Live retro menu bar clock (ticking colon)
const hours = ref('00')
const minutes = ref('00')
const colonVisible = ref(true)
const updateClock = () => {
  const now = new Date()
  hours.value = String(now.getHours()).padStart(2, '0')
  minutes.value = String(now.getMinutes()).padStart(2, '0')
}
let clockTimer = null
let colonTimer = null

// Google Sign-In (light outline theme matching Classic Pixel OS)
const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || ''
const googleHostRef = ref(null)
let googleResizeObserver = null
let googleResizeTimer = null
let lastGoogleWidth = 0

const renderGoogleButton = () => {
  if (!window.google?.accounts?.id || !googleHostRef.value) return
  const rawW = Math.floor(googleHostRef.value.clientWidth || 0)
  if (!rawW) return
  const targetWidth = Math.max(200, Math.min(400, rawW))
  if (targetWidth === lastGoogleWidth && googleHostRef.value.childElementCount > 0) return
  lastGoogleWidth = targetWidth
  googleHostRef.value.innerHTML = ''
  window.google.accounts.id.renderButton(googleHostRef.value, {
    theme: 'outline',
    size: 'large',
    width: targetWidth,
    shape: 'rectangular',
    text: 'continue_with',
    locale: 'zh_CN',
  })
}

const initGoogleSignIn = () => {
  if (!googleClientId) return
  const initAndRender = () => {
    if (!window.google) return
    window.google.accounts.id.initialize({
      client_id: googleClientId,
      callback: handleGoogleCallback,
    })
    nextTick(renderGoogleButton)
    if (typeof ResizeObserver !== 'undefined' && googleHostRef.value && !googleResizeObserver) {
      googleResizeObserver = new ResizeObserver(() => {
        clearTimeout(googleResizeTimer)
        googleResizeTimer = setTimeout(renderGoogleButton, 120)
      })
      googleResizeObserver.observe(googleHostRef.value)
    }
  }
  if (window.google?.accounts?.id) {
    initAndRender()
    return
  }
  const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]')
  if (existing) {
    existing.addEventListener('load', initAndRender, { once: true })
    return
  }
  const script = document.createElement('script')
  script.src = 'https://accounts.google.com/gsi/client'
  script.async = true
  script.defer = true
  script.onload = initAndRender
  document.head.appendChild(script)
}

const handleGoogleCallback = async (response) => {
  loading.value = true
  error.value = ''
  try {
    await authStore.googleLogin(response.credential)
    success.value = true
    const redirectPath = route.query.redirect || '/kitchen'
    setTimeout(() => router.push(redirectPath), 520)
  } catch (err) {
    error.value = err.response?.data?.detail || 'Google 登录失败'
    triggerErrorShake()
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  document.body.style.backgroundColor = '#e4e3dd'
  updateClock()
  clockTimer = setInterval(updateClock, 20_000)
  colonTimer = setInterval(() => {
    colonVisible.value = !colonVisible.value
  }, 1000)
  initGoogleSignIn()
  requestAnimationFrame(() => {
    windowReady.value = true
    setTimeout(() => {
      bootFlash.value = false
    }, 240)
  })
})

onUnmounted(() => {
  clearInterval(clockTimer)
  clearInterval(colonTimer)
  clearTimeout(typeTimer)
  clearTimeout(pulseTimer)
  clearTimeout(googleResizeTimer)
  googleResizeObserver?.disconnect()
})
</script>

<template>
  <div class="os-desktop" @click="selectedIcon = ''">
    <!-- Classic Top Pixel Menu Bar -->
    <header class="os-menubar">
      <div class="os-menubar__left">
        <router-link to="/" class="os-brand" title="返回首页">
          <span class="os-brand__badge" aria-hidden="true">LZQ</span>
          <span class="os-brand__host">LZQ.ORG</span>
        </router-link>

        <nav class="os-menubar__nav" aria-label="站点导航">
          <router-link to="/" class="os-menubar__item">首页</router-link>
          <router-link to="/blog" class="os-menubar__item">博客</router-link>
          <router-link to="/kitchen" class="os-menubar__item">厨房</router-link>
          <router-link to="/questiongen" class="os-menubar__item">题库</router-link>
          <a v-if="tarotHref" :href="tarotHref" class="os-menubar__item">塔罗</a>
          <router-link v-else to="/tarot" class="os-menubar__item">塔罗</router-link>
        </nav>
      </div>

      <div class="os-menubar__right">
        <router-link to="/" class="os-mobile-back">
          <svg width="12" height="12" viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true">
            <path d="M7 2H6V3H5V4H4V5H3V7H4V8H5V9H6V10H7V8H6V7H10V5H6V4H7Z" fill="currentColor" />
          </svg>
          <span>首页</span>
        </router-link>

        <div class="os-clock" aria-label="本地时间">
          <span>{{ hours }}</span><span class="os-clock__colon" :class="{ 'is-dim': !colonVisible }">:</span><span>{{ minutes }}</span>
        </div>
      </div>
    </header>

    <!-- Desktop Workspace -->
    <main class="os-stage">
      <!-- Right-side Classic Pixel Desktop Icons (desktop >= 960px) -->
      <aside class="os-icons" aria-label="桌面快捷入口">
        <router-link
          to="/blog"
          class="os-icon"
          :class="{ 'is-selected': selectedIcon === 'blog' }"
          style="--icon-delay: 60ms"
          @click.stop="selectedIcon = 'blog'"
        >
          <svg class="os-icon__glyph" viewBox="0 0 24 24" shape-rendering="crispEdges" aria-hidden="true">
            <rect x="4" y="2" width="12" height="20" fill="#ffffff" />
            <rect x="16" y="6" width="4" height="16" fill="#ffffff" />
            <rect x="15" y="3" width="4" height="4" fill="#d8d7d1" />
            <path d="M4 2H16V3H17V4H18V5H19V6H20V22H4V2ZM5 3V21H19V7H15V3H5ZM16 4V6H18V5H17V4H16Z" fill="#161616" />
            <rect x="7" y="9" width="9" height="1.5" fill="#161616" />
            <rect x="7" y="12.5" width="9" height="1.5" fill="#161616" />
            <rect x="7" y="16" width="6" height="1.5" fill="#161616" />
          </svg>
          <span class="os-icon__label">blog</span>
        </router-link>

        <router-link
          to="/kitchen"
          class="os-icon"
          :class="{ 'is-selected': selectedIcon === 'kitchen' }"
          style="--icon-delay: 120ms"
          @click.stop="selectedIcon = 'kitchen'"
        >
          <svg class="os-icon__glyph" viewBox="0 0 24 24" shape-rendering="crispEdges" aria-hidden="true">
            <!-- Pot lid handle -->
            <rect x="10" y="5" width="4" height="2" fill="#e5a93b" />
            <rect x="9" y="4" width="6" height="1" fill="#161616" />
            <!-- Lid -->
            <rect x="5" y="7" width="14" height="3" fill="#f3c969" />
            <!-- Pot body -->
            <rect x="5" y="11" width="14" height="8" fill="#ffffff" />
            <rect x="6" y="16" width="12" height="2" fill="#e5e4de" />
            <!-- Outline & handles -->
            <path d="M9 4H15V6H19V7H20V10H22V12H20V19H19V20H5V19H4V12H2V10H4V7H5V6H9V4ZM10 5V6H14V5H10ZM5 7V9H19V7H5ZM5 11V19H19V11H5Z" fill="#161616" />
          </svg>
          <span class="os-icon__label">kitchen</span>
        </router-link>

        <a
          v-if="tarotHref"
          :href="tarotHref"
          class="os-icon"
          :class="{ 'is-selected': selectedIcon === 'tarot' }"
          style="--icon-delay: 180ms"
          @click.stop="selectedIcon = 'tarot'"
        >
          <svg class="os-icon__glyph" viewBox="0 0 24 24" shape-rendering="crispEdges" aria-hidden="true">
            <rect x="3" y="4" width="11" height="16" fill="#eceae2" stroke="#161616" stroke-width="1.5" />
            <rect x="9" y="3" width="12" height="17" fill="#ffffff" stroke="#161616" stroke-width="1.5" />
            <rect x="11" y="5" width="8" height="13" fill="#2c3e55" />
            <path d="M15 7H16V10H18V11H16V14H15V11H13V10H15V7Z" fill="#f3c969" />
          </svg>
          <span class="os-icon__label">tarot</span>
        </a>
        <router-link
          v-else
          to="/tarot"
          class="os-icon"
          :class="{ 'is-selected': selectedIcon === 'tarot' }"
          style="--icon-delay: 180ms"
          @click.stop="selectedIcon = 'tarot'"
        >
          <svg class="os-icon__glyph" viewBox="0 0 24 24" shape-rendering="crispEdges" aria-hidden="true">
            <rect x="3" y="4" width="11" height="16" fill="#eceae2" stroke="#161616" stroke-width="1.5" />
            <rect x="9" y="3" width="12" height="17" fill="#ffffff" stroke="#161616" stroke-width="1.5" />
            <rect x="11" y="5" width="8" height="13" fill="#2c3e55" />
            <path d="M15 7H16V10H18V11H16V14H15V11H13V10H15V7Z" fill="#f3c969" />
          </svg>
          <span class="os-icon__label">tarot</span>
        </router-link>
      </aside>

      <!-- Classic Mac Stepped Boot Wireframe Trace -->
      <div v-if="bootFlash" class="os-boot-trace" aria-hidden="true" />

      <!-- Centered Classic Pixel OS Dialog Window -->
      <section
        class="os-window"
        :class="{
          'is-ready': windowReady,
          'is-dragging': isDragging,
          'is-shaking': windowShaking,
          'is-shaded': windowShaded,
          'is-success': success,
        }"
        :style="windowStyle"
        aria-label="身份验证窗口"
        @click.stop
      >
        <!-- Classic Pinstriped Titlebar (drag handle on desktop, double-click resets) -->
        <div
          class="os-titlebar"
          @pointerdown="onTitlebarPointerDown"
          @pointermove="onTitlebarPointerMove"
          @pointerup="onTitlebarPointerUp"
          @pointercancel="onTitlebarPointerUp"
          @dblclick="resetWindowPosition"
        >
          <router-link to="/" class="os-win-btn" title="关闭并返回首页" aria-label="返回首页">
            <svg width="8" height="8" viewBox="0 0 8 8" shape-rendering="crispEdges" aria-hidden="true">
              <path d="M1 1H2V2H3V3H5V2H6V1H7V2H6V3H5V5H6V6H7V7H6V6H5V5H3V6H2V7H1V6H2V5H3V3H2V2H1Z" fill="currentColor" />
            </svg>
          </router-link>

          <div class="os-titlebar__stripes" aria-hidden="true" />

          <span class="os-titlebar__title">
            <span class="hidden sm:inline">LOGIN — LZQ.ORG</span>
            <span class="sm:hidden">LOGIN</span>
          </span>

          <div class="os-titlebar__stripes" aria-hidden="true" />

          <button
            type="button"
            class="os-win-btn"
            :title="windowShaded ? '展开窗口' : '收起窗口'"
            :aria-label="windowShaded ? '展开窗口' : '收起窗口'"
            :aria-expanded="!windowShaded"
            @click="windowShaded = !windowShaded"
          >
            <svg width="8" height="8" viewBox="0 0 8 8" shape-rendering="crispEdges" aria-hidden="true">
              <rect v-if="!windowShaded" x="1" y="3.5" width="6" height="1.5" fill="currentColor" />
              <path v-else d="M1 1H7V7H1V1ZM2.5 2.5V5.5H5.5V2.5H2.5Z" fill="currentColor" />
            </svg>
          </button>
        </div>

        <!-- Collapsible Window Body (WindowShade transition) -->
        <div class="os-window__body-wrap" :class="{ 'is-shaded': windowShaded }">
          <div class="os-window__body">
            <!-- Portrait + Dynamic Typewriter Status Header -->
            <div class="os-identity">
              <div
                class="os-avatar-frame"
                :class="[`mood-${avatarMood}`, { 'is-typing': typingPulse }]"
                @mouseenter="hoveringAvatar = true"
                @mouseleave="hoveringAvatar = false"
              >
                <div class="os-avatar-sprite" :class="`sprite-${avatarMood}`" aria-hidden="true" />

                <!-- Pixel celebration sparkles on login success -->
                <div v-if="avatarMood === 'celebrate'" class="os-sparkles" aria-hidden="true">
                  <span /><span /><span /><span />
                </div>

                <!-- Subtle pixel status tag inside portrait frame -->
                <span v-if="avatarMood === 'shy'" class="os-avatar-tag" aria-hidden="true">•••</span>
                <span v-else-if="avatarMood === 'celebrate'" class="os-avatar-tag is-ok" aria-hidden="true">OK</span>
                <span v-else-if="avatarMood === 'surprised'" class="os-avatar-tag is-err" aria-hidden="true">!</span>
              </div>

              <div class="os-identity__copy">
                <h1 class="os-identity__title">
                  {{ mode === 'login' ? '身份验证' : '新建通行证' }}
                </h1>
                <p
                  class="os-identity__status"
                  :class="{ 'is-err': !!error, 'is-ok': success }"
                  role="status"
                  aria-live="polite"
                >
                  <span>{{ typedStatus }}</span><span class="os-caret" aria-hidden="true" />
                </p>
              </div>
            </div>

            <!-- Classic Folder Tabs -->
            <div class="os-tabs" role="tablist" aria-label="认证方式">
              <button
                type="button"
                role="tab"
                :aria-selected="mode === 'login'"
                class="os-tab"
                :class="{ 'is-active': mode === 'login' }"
                @click="switchMode('login')"
              >
                登录
              </button>
              <button
                type="button"
                role="tab"
                :aria-selected="mode === 'register'"
                class="os-tab"
                :class="{ 'is-active': mode === 'register' }"
                @click="switchMode('register')"
              >
                注册
              </button>
              <div class="os-tabs__rail" aria-hidden="true" />
            </div>

            <!-- Form Body -->
            <form class="os-form" @submit.prevent="handleSubmit" novalidate>
              <!-- Smoothly expanding Nickname field for register mode -->
              <div class="os-collapse" :class="{ 'is-open': mode === 'register' }">
                <div class="os-collapse__inner">
                  <div class="os-field os-field--spaced">
                    <label for="auth-nickname" class="os-label">昵称</label>
                    <input
                      id="auth-nickname"
                      v-model="nickname"
                      type="text"
                      placeholder="你的昵称（选填）"
                      class="os-input"
                      :disabled="loading || mode !== 'register'"
                      :tabindex="mode === 'register' ? 0 : -1"
                      @focus="focusedField = 'nickname'"
                      @blur="focusedField = ''"
                      @input="onFieldKeydown"
                    />
                  </div>
                </div>
              </div>

              <div class="os-field">
                <label for="auth-email" class="os-label">邮箱</label>
                <input
                  id="auth-email"
                  v-model="email"
                  type="email"
                  placeholder="you@example.com"
                  class="os-input"
                  autocomplete="email"
                  :disabled="loading"
                  @focus="focusedField = 'email'"
                  @blur="focusedField = ''"
                  @input="onFieldKeydown"
                />
              </div>

              <div class="os-field">
                <label for="auth-password" class="os-label">密码</label>
                <div class="os-input-wrap">
                  <input
                    id="auth-password"
                    v-model="password"
                    :type="showPassword ? 'text' : 'password'"
                    :placeholder="mode === 'register' ? '至少 6 位' : '请输入密码'"
                    class="os-input os-input--password"
                    :autocomplete="mode === 'register' ? 'new-password' : 'current-password'"
                    :disabled="loading"
                    @focus="focusedField = 'password'"
                    @blur="focusedField = ''"
                    @input="onFieldKeydown"
                    @keyup.enter="handleSubmit"
                  />
                  <button
                    type="button"
                    class="os-eye-btn"
                    :aria-label="showPassword ? '隐藏密码' : '显示密码'"
                    :title="showPassword ? '隐藏密码' : '显示密码'"
                    @mousedown.prevent
                    @click="showPassword = !showPassword"
                  >
                    <svg v-if="showPassword" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true">
                      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                    <svg v-else width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true">
                      <path d="M10.7 5.1A9.8 9.8 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.3 4.3" />
                      <path d="M6.6 6.6A16.5 16.5 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6" />
                      <line x1="2" y1="2" x2="22" y2="22" />
                    </svg>
                  </button>
                </div>
              </div>

              <!-- Primary Mechanical Pixel Submit Button -->
              <div class="os-actions">
                <button type="submit" :disabled="loading || success" class="os-btn-primary">
                  <span v-if="loading" class="os-pixel-loader" aria-hidden="true">
                    <i /><i /><i />
                  </span>
                  <span>
                    {{
                      success
                        ? '已验证 ✓'
                        : loading
                          ? '验证中…'
                          : mode === 'login'
                            ? '登录'
                            : '注册'
                    }}
                  </span>
                  <svg
                    v-if="!loading && !success"
                    class="os-btn-arrow"
                    width="14"
                    height="14"
                    viewBox="0 0 14 14"
                    shape-rendering="crispEdges"
                    aria-hidden="true"
                  >
                    <path d="M2 6H9V4H10V5H11V6H12V8H11V9H10V10H9V8H2V6Z" fill="currentColor" />
                  </svg>
                </button>

                <!-- Optional Google OAuth (clean light outline inside pixel frame) -->
                <div v-if="googleClientId" class="os-google-slot">
                  <div ref="googleHostRef" id="google-signin-btn" class="os-google-host" />
                </div>
              </div>
            </form>
          </div>
        </div>
      </section>
    </main>
  </div>
</template>

<style scoped>
/* ────────── Classic Pixel OS Palette & Typography ────────── */
.os-desktop {
  --bg: #e4e3dd;
  --dot: rgba(22, 22, 22, 0.085);
  --surface: #ffffff;
  --surface-dim: #e8e7e2;
  --ink: #161616;
  --ink-soft: #545450;
  --muted: #787872;
  --err: #b42318;
  --ok: #146c43;
  --mono: 'Geist Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
  --sans: 'Geist', 'Inter', 'Noto Sans SC', -apple-system, BlinkMacSystemFont, sans-serif;

  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  font-family: var(--sans);
  color: var(--ink);
  background-color: var(--bg);
  background-image:
    radial-gradient(var(--dot) 1px, transparent 1px),
    radial-gradient(var(--dot) 1px, transparent 1px);
  background-size: 6px 6px;
  background-position: 0 0, 3px 3px;
  overflow-x: hidden;
  -webkit-font-smoothing: antialiased;
}

.os-desktop ::selection {
  background: var(--ink);
  color: #ffffff;
}

/* ────────── Top Pixel Menu Bar ────────── */
.os-menubar {
  position: sticky;
  top: 0;
  z-index: 30;
  height: 34px;
  padding: 0 14px;
  background: var(--surface);
  border-bottom: 2px solid var(--ink);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  user-select: none;
}

.os-menubar__left {
  display: flex;
  align-items: center;
  gap: 18px;
  min-width: 0;
}

.os-brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  text-decoration: none;
  color: var(--ink);
  flex-shrink: 0;
}

.os-brand__badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 2px 5px;
  background: var(--ink);
  color: #ffffff;
  font-family: var(--mono);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
  line-height: 1.1;
}

.os-brand__host {
  font-family: var(--mono);
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.08em;
}

.os-menubar__nav {
  display: none;
  align-items: center;
  gap: 4px;
}

@media (min-width: 640px) {
  .os-menubar__nav {
    display: flex;
  }
}

.os-menubar__item {
  padding: 3px 9px;
  font-size: 13px;
  font-weight: 500;
  color: var(--ink);
  text-decoration: none;
  transition: background-color 80ms steps(1), color 80ms steps(1);
}

.os-menubar__item:hover,
.os-menubar__item:focus-visible {
  background: var(--ink);
  color: #ffffff;
  outline: none;
}

.os-menubar__right {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-shrink: 0;
}

.os-mobile-back {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 6px;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--ink);
  text-decoration: none;
}

.os-mobile-back:active {
  background: var(--ink);
  color: #ffffff;
}

@media (min-width: 640px) {
  .os-mobile-back {
    display: none;
  }
}

.os-clock {
  display: none;
  font-family: var(--mono);
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.06em;
  font-variant-numeric: tabular-nums;
}

@media (min-width: 640px) {
  .os-clock {
    display: inline-flex;
    align-items: center;
  }
}

.os-clock__colon {
  transition: opacity 120ms steps(1);
}

.os-clock__colon.is-dim {
  opacity: 0.28;
}

/* ────────── Stage & Desktop Pixel Icons ────────── */
.os-stage {
  position: relative;
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 28px 16px 36px;
}

.os-icons {
  display: none;
}

@media (min-width: 960px) {
  .os-icons {
    position: absolute;
    top: 28px;
    right: 28px;
    display: flex;
    flex-direction: column;
    gap: 22px;
    z-index: 5;
  }
}

.os-icon {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  width: 68px;
  text-decoration: none;
  color: var(--ink);
  opacity: 0;
  animation: iconPop 220ms steps(3) forwards;
  animation-delay: var(--icon-delay, 0ms);
}

@keyframes iconPop {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.os-icon__glyph {
  width: 40px;
  height: 40px;
  image-rendering: pixelated;
  transition: transform 120ms steps(2);
}

.os-icon:hover .os-icon__glyph {
  transform: translateY(-2px);
}

.os-icon__label {
  padding: 1px 5px;
  font-family: var(--mono);
  font-size: 11.5px;
  line-height: 1.3;
  letter-spacing: 0.02em;
  transition: background-color 80ms steps(1), color 80ms steps(1);
}

.os-icon:hover .os-icon__label,
.os-icon.is-selected .os-icon__label,
.os-icon:focus-visible .os-icon__label {
  background: var(--ink);
  color: #ffffff;
}

.os-icon:focus-visible {
  outline: none;
}

/* Classic Mac stepped zoom wireframe trace on mount */
.os-boot-trace {
  position: absolute;
  width: min(460px, calc(100vw - 32px));
  height: 360px;
  border: 1.5px dashed var(--ink);
  pointer-events: none;
  z-index: 9;
  animation: osBootWireframe 210ms steps(4) forwards;
}

@keyframes osBootWireframe {
  0%   { opacity: 0.7; transform: scale(0.35); }
  50%  { opacity: 0.5; transform: scale(0.76); }
  90%  { opacity: 0.25; transform: scale(1.02); }
  100% { opacity: 0; transform: scale(1.04); }
}

.os-avatar-frame.is-typing .os-avatar-sprite {
  margin-top: -1px;
}

.os-sparkles {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.os-sparkles span {
  position: absolute;
  width: 4px;
  height: 4px;
  background: #e5a93b;
  animation: osSparkPop 520ms steps(2) infinite;
}

.os-sparkles span:nth-child(1) { left: 10px; top: 14px; animation-delay: 0ms; }
.os-sparkles span:nth-child(2) { right: 14px; top: 22px; background: #161616; animation-delay: 140ms; }
.os-sparkles span:nth-child(3) { left: 14px; bottom: 24px; background: #146c43; animation-delay: 260ms; }
.os-sparkles span:nth-child(4) { right: 10px; bottom: 18px; animation-delay: 360ms; }

@keyframes osSparkPop {
  0%, 100% { opacity: 0; transform: translateY(2px); }
  50%      { opacity: 1; transform: translateY(-2px); }
}

/* ────────── Classic OS Dialog Window ────────── */
.os-window {
  position: relative;
  z-index: 10;
  width: 100%;
  max-width: 460px;
  background: var(--surface);
  border: 2px solid var(--ink);
  box-shadow: 5px 5px 0 var(--ink);
  opacity: 0;
  transform: scale(0.95) translateY(6px);
  transition:
    opacity 200ms cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 120ms steps(2);
}

.os-window.is-ready {
  opacity: 1;
  transform: translate3d(0, 0, 0);
  animation: osWindowZoom 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

@keyframes osWindowZoom {
  0% {
    opacity: 0.3;
    transform: scale(0.92);
  }
  60% {
    opacity: 1;
    transform: scale(1.008);
  }
  100% {
    opacity: 1;
    transform: scale(1);
  }
}

.os-window.is-dragging {
  box-shadow: 8px 8px 0 rgba(22, 22, 22, 0.9);
  user-select: none;
}

.os-window.is-shaking {
  animation: osPixelShake 340ms steps(1) !important;
}

@keyframes osPixelShake {
  0%   { margin-left: 0; }
  16%  { margin-left: -6px; }
  32%  { margin-left: 6px; }
  48%  { margin-left: -4px; }
  64%  { margin-left: 4px; }
  80%  { margin-left: -2px; }
  100% { margin-left: 0; }
}

/* Titlebar with classic horizontal pinstripes */
.os-titlebar {
  height: 30px;
  padding: 0 7px;
  display: flex;
  align-items: center;
  gap: 8px;
  border-bottom: 2px solid var(--ink);
  background: var(--surface);
  user-select: none;
}

@media (min-width: 768px) {
  .os-titlebar {
    cursor: grab;
  }
  .os-window.is-dragging .os-titlebar {
    cursor: grabbing;
  }
}

.os-titlebar__stripes {
  flex: 1;
  height: 12px;
  background-image: repeating-linear-gradient(
    to bottom,
    var(--ink) 0px,
    var(--ink) 1px,
    transparent 1px,
    transparent 3px
  );
  opacity: 0.72;
}

.os-titlebar__title {
  padding: 0 6px;
  font-family: var(--mono);
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  white-space: nowrap;
  color: var(--ink);
}

.os-win-btn {
  width: 16px;
  height: 16px;
  padding: 0;
  border: 1.5px solid var(--ink);
  background: var(--surface);
  color: var(--ink);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  text-decoration: none;
  transition: background-color 60ms steps(1), color 60ms steps(1);
}

.os-win-btn:hover,
.os-win-btn:active {
  background: var(--ink);
  color: #ffffff;
}

.os-win-btn:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 1px;
}

/* WindowShade collapse transition */
.os-window__body-wrap {
  display: grid;
  grid-template-rows: 1fr;
  transition: grid-template-rows 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.os-window__body-wrap.is-shaded {
  grid-template-rows: 0fr;
}

.os-window__body {
  overflow: hidden;
  padding: 24px 28px 26px;
}

.os-window__body-wrap.is-shaded .os-window__body {
  padding-top: 0;
  padding-bottom: 0;
}

/* ────────── Identity Header + Reactive Pixel Portrait ────────── */
.os-identity {
  display: flex;
  align-items: center;
  gap: 20px;
  margin-bottom: 22px;
}

.os-avatar-frame {
  position: relative;
  width: 92px;
  height: 92px;
  flex-shrink: 0;
  border: 2px solid var(--ink);
  background-color: #efeee8;
  background-image: radial-gradient(rgba(22, 22, 22, 0.07) 1px, transparent 1px);
  background-size: 4px 4px;
  overflow: hidden;
  box-shadow: inset 2px 2px 0 rgba(22, 22, 22, 0.08);
  transition: background-color 140ms steps(2);
}

.os-avatar-frame.mood-celebrate {
  background-color: #eef5ec;
}

.os-avatar-frame.mood-surprised {
  background-color: #f9ecea;
}

/* Sprite portrait cropping (exact sprites.json frame proportions, upper bust view) */
.os-avatar-sprite {
  position: absolute;
  left: 50%;
  top: 6px;
  transform: translateX(-50%);
  background-repeat: no-repeat;
  image-rendering: pixelated;
  --h: 146px;
}

/* core.png: 3 frames, fw=137, fh=256 (0:idle, 1:blink, 2:wave) */
.sprite-idle {
  --fw: 137;
  --fh: 256;
  --n: 3;
  width: calc(var(--h) * var(--fw) / var(--fh));
  height: var(--h);
  background-image: url('../assets/sprites/core.png');
  background-size: calc(var(--h) * var(--fw) * var(--n) / var(--fh)) auto;
  animation: portraitBlink 4.6s steps(1) infinite, portraitBreathe 3.2s steps(2) infinite;
}

@keyframes portraitBlink {
  0%, 92%    { background-position: 0 0; }
  93%, 96.5% { background-position: calc(-1 * var(--h) * var(--fw) / var(--fh)) 0; }
  97%, 100%  { background-position: 0 0; }
}

@keyframes portraitBreathe {
  0%, 100% { transform: translateX(-50%) translateY(0); }
  50%      { transform: translateX(-50%) translateY(1px); }
}

.sprite-wave {
  --fw: 137;
  --fh: 256;
  --n: 3;
  width: calc(var(--h) * var(--fw) / var(--fh));
  height: var(--h);
  background-image: url('../assets/sprites/core.png');
  background-size: calc(var(--h) * var(--fw) * var(--n) / var(--fh)) auto;
  background-position: calc(-2 * var(--h) * var(--fw) / var(--fh)) 0;
  animation: portraitBounce 320ms steps(2) 1;
}

@keyframes portraitBounce {
  0%   { transform: translateX(-50%) translateY(3px); }
  50%  { transform: translateX(-50%) translateY(-2px); }
  100% { transform: translateX(-50%) translateY(0); }
}

/* rest.png: 3 frames, fw=142, fh=256 (2:sleep -> head down eyes closed!) */
.sprite-shy {
  --fw: 142;
  --fh: 256;
  --n: 3;
  --h: 152px;
  top: -12px;
  width: calc(var(--h) * var(--fw) / var(--fh));
  height: var(--h);
  background-image: url('../assets/sprites/rest.png');
  background-size: calc(var(--h) * var(--fw) * var(--n) / var(--fh)) auto;
  background-position: calc(-2 * var(--h) * var(--fw) / var(--fh)) 0;
  animation: portraitShyDrop 180ms steps(2) 1;
}

@keyframes portraitShyDrop {
  from { transform: translateX(-50%) translateY(-4px); }
  to   { transform: translateX(-50%) translateY(0); }
}

/* emote.png: 3 frames, fw=174, fh=256 (0:thinking, 1:surprised, 2:celebrate) */
.sprite-thinking {
  --fw: 174;
  --fh: 256;
  --n: 3;
  width: calc(var(--h) * var(--fw) / var(--fh));
  height: var(--h);
  background-image: url('../assets/sprites/emote.png');
  background-size: calc(var(--h) * var(--fw) * var(--n) / var(--fh)) auto;
  background-position: 0 0;
  animation: portraitBreathe 1.4s steps(2) infinite;
}

.sprite-surprised {
  --fw: 174;
  --fh: 256;
  --n: 3;
  width: calc(var(--h) * var(--fw) / var(--fh));
  height: var(--h);
  background-image: url('../assets/sprites/emote.png');
  background-size: calc(var(--h) * var(--fw) * var(--n) / var(--fh)) auto;
  background-position: calc(-1 * var(--h) * var(--fw) / var(--fh)) 0;
  animation: portraitBounce 220ms steps(2) 1;
}

.sprite-celebrate {
  --fw: 174;
  --fh: 256;
  --n: 3;
  --h: 138px;
  top: 4px;
  width: calc(var(--h) * var(--fw) / var(--fh));
  height: var(--h);
  background-image: url('../assets/sprites/emote.png');
  background-size: calc(var(--h) * var(--fw) * var(--n) / var(--fh)) auto;
  background-position: calc(-2 * var(--h) * var(--fw) / var(--fh)) 0;
  animation: portraitCelebrate 420ms steps(2) infinite;
}

@keyframes portraitCelebrate {
  0%, 100% { transform: translateX(-50%) translateY(0); }
  50%      { transform: translateX(-50%) translateY(-4px); }
}

.os-avatar-tag {
  position: absolute;
  right: 4px;
  top: 4px;
  padding: 1px 4px;
  background: var(--ink);
  color: #ffffff;
  font-family: var(--mono);
  font-size: 9px;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: 0.04em;
}

.os-avatar-tag.is-ok {
  background: var(--ok);
}

.os-avatar-tag.is-err {
  background: var(--err);
}

.os-identity__copy {
  min-width: 0;
  flex: 1;
}

.os-identity__title {
  margin: 0;
  font-size: 24px;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.2;
}

.os-identity__status {
  margin: 7px 0 0;
  font-size: 13.5px;
  line-height: 1.45;
  color: var(--ink-soft);
  min-height: 20px;
}

.os-identity__status.is-err {
  color: var(--err);
  font-weight: 500;
}

.os-identity__status.is-ok {
  color: var(--ok);
  font-weight: 500;
}

.os-caret {
  display: inline-block;
  width: 6px;
  height: 13px;
  margin-left: 3px;
  vertical-align: -2px;
  background: currentColor;
  animation: osCaretBlink 1s steps(1) infinite;
}

@keyframes osCaretBlink {
  0%, 50%   { opacity: 0.75; }
  51%, 100% { opacity: 0; }
}

/* ────────── Classic Notched Folder Tabs ────────── */
.os-tabs {
  display: flex;
  align-items: flex-end;
  margin-bottom: 20px;
}

.os-tab {
  position: relative;
  min-width: 92px;
  padding: 7px 18px 6px;
  font-size: 14px;
  font-weight: 600;
  color: var(--ink-soft);
  background: var(--surface-dim);
  border: 2px solid var(--ink);
  border-bottom: 2px solid var(--ink);
  border-top-left-radius: 5px;
  border-top-right-radius: 5px;
  cursor: pointer;
  margin-right: 4px;
  transition: background-color 80ms steps(1), color 80ms steps(1), transform 80ms steps(1);
}

.os-tab:hover:not(.is-active) {
  color: var(--ink);
  background: #f2f1ec;
}

.os-tab.is-active {
  background: var(--surface);
  color: var(--ink);
  border-bottom-color: var(--surface);
  z-index: 2;
  padding-top: 8px;
}

.os-tab:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 2px;
}

.os-tabs__rail {
  flex: 1;
  height: 2px;
  background: var(--ink);
  margin-left: -4px;
}

/* ────────── Form Fields ────────── */
.os-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.os-collapse {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  margin-bottom: -14px;
  transition: grid-template-rows 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease, margin-bottom 200ms ease;
}

.os-collapse.is-open {
  grid-template-rows: 1fr;
  opacity: 1;
  margin-bottom: 0;
}

.os-collapse__inner {
  overflow: hidden;
  padding: 2px;
  margin: -2px;
}

.os-field {
  display: grid;
  grid-template-columns: 52px 1fr;
  align-items: center;
  gap: 12px;
}

.os-label {
  font-size: 14px;
  font-weight: 600;
  color: var(--ink);
  user-select: none;
}

.os-input-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.os-input {
  width: 100%;
  height: 38px;
  padding: 0 11px;
  font-family: var(--mono);
  font-size: 13.5px;
  color: var(--ink);
  background: var(--surface);
  border: 2px solid var(--ink);
  border-radius: 0;
  outline: none;
  box-shadow: inset 2px 2px 0 rgba(22, 22, 22, 0.08);
  transition: box-shadow 100ms steps(2), background-color 100ms ease;
}

.os-input--password {
  padding-right: 38px;
}

.os-input::placeholder {
  color: #8c8c85;
  font-family: var(--sans);
}

.os-input:focus {
  background: #fffefb;
  box-shadow: inset 2px 2px 0 rgba(22, 22, 22, 0.14), 0 0 0 2px rgba(22, 22, 22, 0.18);
}

.os-input:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.os-eye-btn {
  position: absolute;
  right: 4px;
  width: 30px;
  height: 30px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  border: none;
  color: var(--ink-soft);
  cursor: pointer;
}

.os-eye-btn:hover {
  color: var(--ink);
}

/* ────────── Mechanical Pixel Actions ────────── */
.os-actions {
  display: flex;
  flex-direction: column;
  gap: 11px;
  margin-top: 8px;
}

.os-btn-primary {
  width: 100%;
  height: 44px;
  padding: 0 18px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: #ffffff;
  background: var(--ink);
  border: 2px solid var(--ink);
  box-shadow: 3px 3px 0 #9d9c95;
  cursor: pointer;
  transition: transform 70ms steps(1), box-shadow 70ms steps(1), background-color 90ms ease;
}

.os-btn-primary:hover:not(:disabled) {
  background: #272726;
}

.os-btn-primary:hover:not(:disabled) .os-btn-arrow {
  transform: translateX(3px);
}

.os-btn-primary:active:not(:disabled) {
  transform: translate(2px, 2px);
  box-shadow: 1px 1px 0 #9d9c95;
}

.os-btn-primary:disabled {
  opacity: 0.72;
  cursor: not-allowed;
}

.os-btn-primary:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 2px;
}

.os-btn-arrow {
  transition: transform 100ms steps(2);
}

/* 3-dot stepped pixel loader */
.os-pixel-loader {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

.os-pixel-loader i {
  display: block;
  width: 4px;
  height: 4px;
  background: currentColor;
  animation: osPixelLoad 600ms steps(1) infinite;
}

.os-pixel-loader i:nth-child(2) { animation-delay: 180ms; }
.os-pixel-loader i:nth-child(3) { animation-delay: 360ms; }

@keyframes osPixelLoad {
  0%, 49%   { opacity: 1; }
  50%, 100% { opacity: 0.2; }
}

.os-google-slot {
  width: 100%;
  border: 2px solid var(--ink);
  background: var(--surface);
  display: flex;
  justify-content: center;
  align-items: center;
  height: 42px;
  overflow: hidden;
  box-shadow: 3px 3px 0 #d0cfc8;
  transition: transform 70ms steps(1), box-shadow 70ms steps(1);
}

.os-google-slot:hover {
  background: #fafafa;
}

.os-google-slot:active {
  transform: translate(1px, 1px);
  box-shadow: 1px 1px 0 #d0cfc8;
}

.os-google-host {
  width: 100%;
  height: 40px;
  display: flex;
  justify-content: center;
  align-items: center;
  overflow: hidden;
}

.os-google-host :deep(iframe) {
  max-width: 100% !important;
  margin: -1px 0 !important;
}

/* ────────── Mobile Adaptation (320px / 390px) ────────── */
@media (max-width: 540px) {
  .os-stage {
    padding: 20px 14px 28px;
    align-items: flex-start;
  }

  .os-window {
    margin-top: 12px;
    box-shadow: 4px 4px 0 var(--ink);
  }

  .os-window__body {
    padding: 18px 16px 20px;
  }

  .os-identity {
    gap: 14px;
    margin-bottom: 18px;
  }

  .os-avatar-frame {
    width: 76px;
    height: 76px;
  }

  .os-avatar-sprite {
    --h: 122px;
    top: 4px;
  }

  .sprite-shy {
    --h: 126px;
    top: -10px;
  }

  .sprite-celebrate {
    --h: 116px;
  }

  .os-identity__title {
    font-size: 20px;
  }

  .os-identity__status {
    font-size: 12.5px;
  }

  .os-tab {
    min-width: 78px;
    padding: 6px 14px 5px;
    font-size: 13.5px;
  }
}

@media (max-width: 400px) {
  .os-field {
    grid-template-columns: 1fr;
    gap: 5px;
  }

  .os-label {
    font-size: 12.5px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .os-icon,
  .os-window.is-ready,
  .os-window.is-shaking,
  .os-avatar-sprite,
  .os-caret,
  .os-pixel-loader i {
    animation: none !important;
  }
  .os-icon {
    opacity: 1;
  }
  .os-window {
    opacity: 1;
    transform: none;
  }
}
</style>
