import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { useAuthStore } from '../stores/auth'

const PlaceholderView = {
  template: '<div class="p-6 text-sm opacity-75">Halaman sedang disiapkan...</div>',
}

const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'login',
    component: PlaceholderView,
    meta: { guestOnly: true },
  },
  {
    path: '/register',
    name: 'register',
    component: PlaceholderView,
    meta: { guestOnly: true },
  },
  {
    path: '/',
    name: 'home',
    component: PlaceholderView,
    meta: { requiresAuth: true },
  },
  {
    path: '/tasks',
    name: 'tasks',
    component: PlaceholderView,
    meta: { requiresAuth: true },
  },
  {
    path: '/courses',
    name: 'courses',
    component: PlaceholderView,
    meta: { requiresAuth: true },
  },
  {
    path: '/profile',
    name: 'profile',
    component: PlaceholderView,
    meta: { requiresAuth: true },
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: '/',
  },
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
})

router.beforeEach(async (to) => {
  const auth = useAuthStore()

  if (!auth.initialized && auth.token) {
    await auth.fetchMe()
  }

  if (to.meta.requiresAuth && !auth.isAuthenticated) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }

  if (to.meta.guestOnly && auth.isAuthenticated) {
    return { name: 'home' }
  }

  return true
})

export default router