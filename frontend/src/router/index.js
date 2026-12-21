import { createRouter, createWebHistory } from 'vue-router'
import { isTarotHost } from '../config/hosts'

// 使用懒加载（动态导入）减小首屏加载体积
// 首页直接加载，其他页面按需加载
import HomeView from '../views/HomeView.vue'

// 懒加载其他视图
const RecipeBookView = () => import('../views/RecipeBookView.vue')
const ChefDashboard = () => import('../views/ChefDashboard.vue')
const AdminLandingView = () => import('../views/AdminLandingView.vue')
const MyOrdersView = () => import('../views/MyOrdersView.vue')
const RecipeManagerView = () => import('../views/RecipeManagerView.vue')
const RecipeEditorView = () => import('../views/RecipeEditorView.vue')
const ChefLoginView = () => import('../views/ChefLoginView.vue')
const InventoryView = () => import('../views/InventoryView.vue')
const BlogListView = () => import('../views/BlogListView.vue')
const BlogPostView = () => import('../views/BlogPostView.vue')
const BlogEditorView = () => import('../views/BlogEditorView.vue')
const BlogManagerView = () => import('../views/BlogManagerView.vue')
const AuthView = () => import('../views/AuthView.vue')
const QuestionGenView = () => import('../views/QuestionGenView.vue')
const PortfolioHomeView = () => import('../views/PortfolioHomeView.vue')
const TarotAtelierView = () => import('../views/tarot/TarotAtelierView.vue')

// 默认站点标题
const TAROT_HOST = isTarotHost()
const DEFAULT_TITLE = TAROT_HOST ? '林间观星阁 | ARCANA' : 'LZQ的个人空间'

const TAROT_STATIONS = [
  ['overview', '林间观星阁'],
  ['ritual', '牌阵仪式'],
  ['daily', '今日神谕'],
  ['yesno', '是非一问'],
  ['codex', '星图典藏'],
  ['journal', '占卜手记'],
]

const tarotHostRoutes = [
  ...TAROT_STATIONS.map(([initialStation, title]) => ({
    path: initialStation === 'overview' ? '/' : '/' + initialStation,
    name: initialStation === 'overview' ? 'tarot' : 'tarot-' + initialStation,
    component: TarotAtelierView,
    props: { initialStation },
    meta: { public: true, title: title + ' | ARCANA' },
  })),
  { path: '/tarot', redirect: '/' },
  { path: '/tarot/:station(ritual|daily|yesno|codex|journal)', redirect: to => '/' + to.params.station },
  { path: '/:pathMatch(.*)*', redirect: '/' },
]

const mainHostRoutes = [
    // ========================================
    // 公开页面
    // ========================================
    { path: '/', name: 'home', component: PortfolioHomeView, meta: { public: true, title: 'LZQ的个人空间' } },
    {
      path: '/login',
      name: 'login',
      component: AuthView,
      meta: { public: true, title: '登录 | LZQ Space' }
    },

    // ========================================
    // Kitchen 模块 - /kitchen 路径下
    // ========================================
    {
      path: '/kitchen',
      name: 'kitchen-home',
      component: HomeView,
      meta: { title: '私房菜谱 | LZQ' }
    },
    {
      path: '/kitchen/my-orders',
      name: 'my-orders',
      component: MyOrdersView,
      meta: { title: '我的订单 | 私房厨房' }
    },
    {
      path: '/kitchen/recipe/:id',
      name: 'recipe-book',
      component: RecipeBookView,
      meta: { title: '菜谱详情 | 私房厨房' }
    },

    // 厨师登录页面（需要 JWT 登录，但不需要厨师密码）
    {
      path: '/kitchen/chef/login',
      name: 'chef-login',
      component: ChefLoginView,
      meta: { title: '厨师登录' }
    },
    // 以下路由需要厨师密码验证
    {
      path: '/kitchen/chef',
      name: 'chef-landing',
      component: AdminLandingView,
      meta: { requiresAuth: true, authType: 'chef', title: '管理后台 | 私房厨房' }
    },
    {
      path: '/kitchen/chef/orders',
      name: 'chef-orders',
      component: ChefDashboard,
      meta: { requiresAuth: true, authType: 'chef', title: '订单管理 | 私房厨房' }
    },
    {
      path: '/kitchen/chef/recipes',
      name: 'chef-recipes',
      component: RecipeManagerView,
      meta: { requiresAuth: true, authType: 'chef', title: '菜谱管理 | 私房厨房' }
    },
    {
      path: '/kitchen/chef/recipes/new',
      name: 'chef-recipe-new',
      component: RecipeEditorView,
      meta: { requiresAuth: true, authType: 'chef', title: '新建菜谱 | 私房厨房' }
    },
    {
      path: '/kitchen/chef/recipes/:id/edit',
      name: 'chef-recipe-edit',
      component: RecipeEditorView,
      meta: { requiresAuth: true, authType: 'chef', title: '编辑菜谱 | 私房厨房' }
    },
    {
      path: '/kitchen/chef/inventory',
      name: 'chef-inventory',
      component: InventoryView,
      meta: { requiresAuth: true, authType: 'chef', title: '库存管理 | 私房厨房' }
    },
    {
      path: '/kitchen/chef/blog',
      redirect: '/blog/studio'
    },
    {
      path: '/kitchen/chef/blog/new',
      redirect: '/blog/studio/new'
    },
    {
      path: '/kitchen/chef/blog/:id/edit',
      redirect: to => `/blog/studio/${to.params.id}/edit`
    },
    // ========================================
    // Blog 模块 - /blog 路径下
    // ========================================
    {
      path: '/blog',
      name: 'blog',
      component: BlogListView,
      meta: { public: true, title: 'Blog | LZQ' }
    },
    {
      path: '/blog/studio',
      name: 'blog-studio',
      component: BlogManagerView,
      meta: { requiresAuth: true, title: '博客写作台 | LZQ' }
    },
    {
      path: '/blog/studio/new',
      name: 'blog-studio-new',
      component: BlogEditorView,
      meta: { requiresAuth: true, title: '新建文章 | LZQ Blog' }
    },
    {
      path: '/blog/studio/:id/edit',
      name: 'blog-studio-edit',
      component: BlogEditorView,
      meta: { requiresAuth: true, title: '编辑文章 | LZQ Blog' }
    },
    {
      path: '/blog/:slug',
      name: 'blog-post',
      component: BlogPostView,
      meta: { public: true, title: 'Blog | LZQ' }
    },

    // ========================================
    // QuestionGen 模块 - /questiongen 路径下
    // ========================================
    {
      path: '/questiongen',
      name: 'questiongen',
      component: QuestionGenView,
      meta: { title: 'AI 刷题 | LZQ' }
    },

    // ========================================
    // Tarot 模块 - /tarot 路径下（本地开发及直连兜底）
    // ========================================
    ...TAROT_STATIONS.map(([initialStation, title]) => ({
      path: initialStation === 'overview' ? '/tarot' : '/tarot/' + initialStation,
      name: initialStation === 'overview' ? 'tarot' : 'tarot-' + initialStation,
      component: TarotAtelierView,
      props: { initialStation },
      meta: { public: true, title: title + ' | ARCANA' },
    })),
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: TAROT_HOST ? tarotHostRoutes : mainHostRoutes,
})

// 路由守卫
let initPromise = null

router.beforeEach(async (to, from, next) => {
  // 动态设置页面标题
  document.title = to.meta.title || DEFAULT_TITLE

  const isPublic = to.meta.public === true
  if (isPublic && to.path !== '/login') {
    return next()
  }

  // Lazy-import auth store (Pinia must be installed by this point)
  const { useAuthStore } = await import('../store/auth')
  const authStore = useAuthStore()

  // Initialize auth state once
  if (!initPromise) {
    initPromise = authStore.init()
  }
  await initPromise

  // Public login route — redirect logged-in users away from /login
  if (isPublic) {
    if (to.path === '/login' && authStore.isLoggedIn) {
      return next(to.query.redirect ? String(to.query.redirect) : '/')
    }
    return next()
  }

  // All non-public routes require JWT login
  if (!authStore.isLoggedIn) {
    return next({ path: '/login', query: { redirect: to.fullPath } })
  }

  // Chef routes require second-level auth
  if (to.meta.authType === 'chef') {
    if (!authStore.checkChefAuth()) {
      return next({ path: '/kitchen/chef/login', query: { redirect: to.fullPath } })
    }
  }

  next()
})

// Recover cleanly if a browser holds a stale cached index.html whose hashed
// lazy chunk was replaced by a newer deploy (common on iOS Safari tabs).
router.onError((error, to) => {
  const msg = String(error?.message || error || '')
  if (!/Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(msg)) {
    return
  }
  const key = 'router_chunk_reload:' + (to?.fullPath || window.location.pathname)
  try {
    if (sessionStorage.getItem(key)) return
    sessionStorage.setItem(key, '1')
  } catch { /* private browsing */ }
  window.location.assign(to?.fullPath || window.location.href)
})

export default router
