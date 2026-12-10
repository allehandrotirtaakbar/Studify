import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { apiRequest, type ApiUser } from '../api/client'

export type AuthUser = ApiUser

const TOKEN_KEY = 'studify_token'
const THEME_KEY = 'studify_theme'

function getInitialTheme(): 'light' | 'dark' {
  const saved = localStorage.getItem(THEME_KEY)
  if (saved === 'dark' || saved === 'light') return saved
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light'
}

export const useAuthStore = defineStore('auth', () => {
  const token = ref<string | null>(localStorage.getItem(TOKEN_KEY))
  const user = ref<AuthUser | null>(null)
  const loading = ref(false)
  const initialized = ref(false)
  const theme = ref<'light' | 'dark'>(getInitialTheme())

  const isAuthenticated = computed(() => Boolean(token.value))

  function applyTheme(nextTheme: 'light' | 'dark') {
    theme.value = nextTheme
    localStorage.setItem(THEME_KEY, nextTheme)
    document.documentElement.classList.toggle('dark', nextTheme === 'dark')
  }

  function toggleTheme() {
    applyTheme(theme.value === 'dark' ? 'light' : 'dark')
  }

  function setToken(nextToken: string | null) {
    token.value = nextToken
    if (nextToken) {
      localStorage.setItem(TOKEN_KEY, nextToken)
    } else {
      localStorage.removeItem(TOKEN_KEY)
      user.value = null
    }
  }

  async function fetchMe() {
    if (!token.value) {
      user.value = null
      initialized.value = true
      return
    }

    loading.value = true
    try {
      const res = await apiRequest<{ user: AuthUser }>('/api/me', {
        method: 'GET',
        token: token.value,
      })

      if (!res.ok) {
        if (res.status === 401) {
          setToken(null)
        }
        return
      }

      if (res.data?.user) {
        user.value = res.data.user
      }
    } finally {
      loading.value = false
      initialized.value = true
    }
  }

  async function login(email: string, password: string): Promise<{ ok: boolean; error?: string }> {
    loading.value = true
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: { email, password },
      })

      if (!res.ok || !res.data) {
        return { ok: false, error: res.errorMessage ?? 'Gagal masuk ke akun' }
      }

      setToken(res.data.token)
      user.value = res.data.user
      return { ok: true }
    } catch {
      return { ok: false, error: 'Tidak dapat terhubung ke server' }
    } finally {
      loading.value = false
    }
  }

  async function register(
    name: string,
    email: string,
    password: string
  ): Promise<{ ok: boolean; error?: string }> {
    loading.value = true
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/register', {
        method: 'POST',
        body: { name, email, password },
      })

      if (!res.ok || !res.data) {
        return { ok: false, error: res.errorMessage ?? 'Gagal mendaftarkan akun' }
      }

      setToken(res.data.token)
      user.value = res.data.user
      return { ok: true }
    } catch {
      return { ok: false, error: 'Tidak dapat terhubung ke server' }
    } finally {
      loading.value = false
    }
  }

  function logout() {
    setToken(null)
  }

  applyTheme(theme.value)

  return {
    token,
    user,
    loading,
    initialized,
    theme,
    isAuthenticated,
    applyTheme,
    toggleTheme,
    fetchMe,
    login,
    register,
    logout,
  }
})