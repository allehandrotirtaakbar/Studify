<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  BookOpen,
  CheckSquare,
  Home,
  LogOut,
  Moon,
  Sun,
  User,
} from 'lucide-vue-next'
import { useAuthStore } from '../stores/auth'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const navItems = [
  { name: 'home', label: 'Beranda', to: '/', icon: Home },
  { name: 'tasks', label: 'Tugas', to: '/tasks', icon: CheckSquare },
  { name: 'courses', label: 'Mata Kuliah', to: '/courses', icon: BookOpen },
  { name: 'profile', label: 'Profil', to: '/profile', icon: User },
]

const activeRouteName = computed(() => String(route.name ?? ''))

function isActive(name: string) {
  return activeRouteName.value === name
}

function handleLogout() {
  auth.logout()
  router.push({ name: 'login' })
}
</script>

<template>
  <div class="min-h-screen bg-[#ECEAE4] text-zinc-900 transition-colors dark:bg-[#121316] dark:text-zinc-100">
    <div class="mx-auto flex min-h-screen max-w-7xl">
      <!-- Sidebar Desktop -->
      <aside
        class="hidden w-64 shrink-0 flex-col justify-between border-r border-stone-300/80 bg-[#F5F3EE] p-5 md:flex dark:border-zinc-800 dark:bg-[#17191E]"
      >
        <div>
          <!-- Brand Header -->
          <div class="flex items-center justify-between gap-2 pb-6">
            <div class="flex items-center gap-2.5">
              <div
                class="flex h-9 w-9 items-center justify-center rounded-lg border border-[#1E4D3B]/25 bg-[#1E4D3B] text-white dark:border-emerald-500/30 dark:bg-emerald-700"
              >
                <BookOpen class="h-4 w-4" />
              </div>
              <div>
                <p class="text-base font-bold tracking-tight">Studify</p>
                <p class="text-[11px] text-zinc-500 dark:text-zinc-400">Buku Catatan Tugas</p>
              </div>
            </div>

            <button
              type="button"
              :aria-label="auth.theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'"
              class="rounded-lg border border-stone-300 bg-white p-2 text-zinc-700 transition hover:bg-stone-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              @click="auth.toggleTheme()"
            >
              <Sun v-if="auth.theme === 'dark'" class="h-4 w-4" />
              <Moon v-else class="h-4 w-4" />
            </button>
          </div>

          <!-- Navigasi Utama -->
          <nav class="space-y-1.5" aria-label="Navigasi utama">
            <RouterLink
              v-for="item in navItems"
              :key="item.name"
              :to="item.to"
              class="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition"
              :class="
                isActive(item.name)
                  ? 'border border-[#1E4D3B]/20 bg-[#1E4D3B] text-white shadow-xs dark:border-emerald-500/30 dark:bg-emerald-700'
                  : 'text-zinc-700 hover:bg-stone-200/70 dark:text-zinc-300 dark:hover:bg-zinc-800/70'
              "
            >
              <component :is="item.icon" class="h-4 w-4 shrink-0" />
              <span>{{ item.label }}</span>
            </RouterLink>
          </nav>
        </div>

        <!-- Info User & Keluar -->
        <div class="border-t border-stone-300/80 pt-4 dark:border-zinc-800">
          <div class="mb-3 rounded-lg border border-stone-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
            <p class="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {{ auth.user?.name || 'Mahasiswa' }}
            </p>
            <p class="truncate text-xs text-zinc-500 dark:text-zinc-400">
              {{ auth.user?.email || '' }}
            </p>
          </div>

          <button
            type="button"
            class="flex w-full items-center justify-center gap-2 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-[#B84A27] transition hover:bg-[#B84A27]/10 dark:border-zinc-700 dark:bg-zinc-900 dark:text-amber-400 dark:hover:bg-amber-500/10"
            @click="handleLogout"
          >
            <LogOut class="h-3.5 w-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      <!-- Area Konten Utama -->
      <div class="flex min-w-0 flex-1 flex-col pb-20 md:pb-8">
        <!-- Topbar Mobile -->
        <header
          class="sticky top-0 z-20 flex items-center justify-between border-b border-stone-300/80 bg-[#F5F3EE]/95 px-4 py-3 backdrop-blur md:hidden dark:border-zinc-800 dark:bg-[#17191E]/95"
        >
          <div class="flex items-center gap-2">
            <div
              class="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1E4D3B] text-white dark:bg-emerald-700"
            >
              <BookOpen class="h-4 w-4" />
            </div>
            <span class="text-base font-bold tracking-tight">Studify</span>
          </div>

          <button
            type="button"
            :aria-label="auth.theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'"
            class="rounded-lg border border-stone-300 bg-white p-2 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
            @click="auth.toggleTheme()"
          >
            <Sun v-if="auth.theme === 'dark'" class="h-4 w-4" />
            <Moon v-else class="h-4 w-4" />
          </button>
        </header>

        <main class="mx-auto w-full max-w-5xl flex-1 px-4 py-5 sm:px-6 md:py-7">
          <slot />
        </main>
      </div>
    </div>

    <!-- Bottom Navigation Mobile -->
    <nav
      aria-label="Navigasi bawah"
      class="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-stone-300/80 bg-[#F5F3EE]/95 backdrop-blur md:hidden dark:border-zinc-800 dark:bg-[#17191E]/95"
    >
      <RouterLink
        v-for="item in navItems"
        :key="item.name"
        :to="item.to"
        class="flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium transition"
        :class="
          isActive(item.name)
            ? 'text-[#1E4D3B] font-semibold dark:text-emerald-400'
            : 'text-zinc-500 dark:text-zinc-400'
        "
      >
        <component :is="item.icon" class="h-4 w-4" />
        <span>{{ item.label }}</span>
      </RouterLink>
    </nav>
  </div>
</template>