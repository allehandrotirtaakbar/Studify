<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Bell, LogOut, Moon, Sun, User } from 'lucide-vue-next'
import AppShell from '../components/AppShell.vue'
import { apiRequest } from '../api/client'
import { useAuthStore, type AuthUser } from '../stores/auth'

const router = useRouter()
const auth = useAuthStore()

const remindDays = ref<number>(auth.user?.remindDays ?? 3)
const saving = ref(false)
const successMessage = ref<string | null>(null)
const errorMessage = ref<string | null>(null)

watch(
  () => auth.user?.remindDays,
  (val) => {
    if (typeof val === 'number') {
      remindDays.value = val
    }
  }
)

async function handleSavePreferences() {
  saving.value = true
  successMessage.value = null
  errorMessage.value = null

  const normalizedDays = Math.max(0, Math.min(30, Math.trunc(Number(remindDays.value) || 0)))
  remindDays.value = normalizedDays

  try {
    const res = await apiRequest<{ user: AuthUser }>('/api/me', {
      method: 'PATCH',
      token: auth.token ?? undefined,
      body: { remindDays: normalizedDays },
    })

    if (!res.ok) {
      errorMessage.value = res.errorMessage ?? 'Gagal menyimpan preferensi pengingat'
      return
    }

    if (res.data?.user) {
      auth.user = res.data.user
    } else if (auth.user) {
      auth.user = { ...auth.user, remindDays: normalizedDays }
    }

    successMessage.value = 'Preferensi pengingat berhasil disimpan.'
  } catch {
    errorMessage.value = 'Tidak dapat terhubung ke server'
  } finally {
    saving.value = false
  }
}

function handleLogout() {
  auth.logout()
  router.push({ name: 'login' })
}

onMounted(async () => {
  if (!auth.user && auth.token) {
    await auth.fetchMe()
  }
  if (typeof auth.user?.remindDays === 'number') {
    remindDays.value = auth.user.remindDays
  }
})
</script>

<template>
  <AppShell>
    <div class="space-y-6">
      <div>
        <h1 class="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
          Profil & Preferensi
        </h1>
        <p class="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Kelola informasi akun, batas hari pengingat tenggat tugas, tema tampilan, dan sesi masuk.
        </p>
      </div>

      <!-- Informasi Akun -->
      <section
        class="rounded-xl border border-stone-300/80 bg-white p-6 dark:border-zinc-800 dark:bg-[#181A1F]"
      >
        <div class="mb-4 flex items-center gap-2.5">
          <div
            class="flex h-9 w-9 items-center justify-center rounded-lg bg-[#1E4D3B]/10 text-[#1E4D3B] dark:bg-emerald-500/15 dark:text-emerald-400"
          >
            <User class="h-4 w-4" />
          </div>
          <div>
            <h2 class="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Informasi Akun
            </h2>
            <p class="text-xs text-zinc-500 dark:text-zinc-400">
              Detail profil yang terdaftar di Studify
            </p>
          </div>
        </div>

        <dl class="grid gap-4 sm:grid-cols-2">
          <div class="rounded-lg border border-stone-200/80 bg-[#FAF9F6] p-3.5 dark:border-zinc-800 dark:bg-zinc-900/70">
            <dt class="text-xs font-medium text-zinc-500 dark:text-zinc-400">Nama Lengkap</dt>
            <dd class="mt-1 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {{ auth.user?.name || '-' }}
            </dd>
          </div>

          <div class="rounded-lg border border-stone-200/80 bg-[#FAF9F6] p-3.5 dark:border-zinc-800 dark:bg-zinc-900/70">
            <dt class="text-xs font-medium text-zinc-500 dark:text-zinc-400">Email</dt>
            <dd class="mt-1 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {{ auth.user?.email || '-' }}
            </dd>
          </div>
        </dl>
      </section>

      <!-- Preferensi Pengingat (remindDays) -->
      <section
        class="rounded-xl border border-stone-300/80 bg-white p-6 dark:border-zinc-800 dark:bg-[#181A1F]"
      >
        <div class="mb-4 flex items-center gap-2.5">
          <div
            class="flex h-9 w-9 items-center justify-center rounded-lg bg-[#1E4D3B]/10 text-[#1E4D3B] dark:bg-emerald-500/15 dark:text-emerald-400"
          >
            <Bell class="h-4 w-4" />
          </div>
          <div>
            <h2 class="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Preferensi Pengingat
            </h2>
            <p class="text-xs text-zinc-500 dark:text-zinc-400">
              Atur berapa hari sebelum tenggat tugas dianggap mendekati jatuh tempo
            </p>
          </div>
        </div>

        <form class="space-y-4" @submit.prevent="handleSavePreferences">
          <div class="max-w-xs">
            <label
              for="remind-days"
              class="block text-sm font-medium text-zinc-800 dark:text-zinc-200"
            >
              Ingatkan sebelum tenggat (hari)
            </label>
            <input
              id="remind-days"
              v-model.number="remindDays"
              type="number"
              min="0"
              max="30"
              step="1"
              class="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none transition focus:border-[#1E4D3B] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-emerald-500"
            />
            <p class="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
              Nilai antara 0 sampai 30 hari (bawaan: 3 hari).
            </p>
          </div>

          <p
            v-if="successMessage"
            class="text-sm font-medium text-[#1E4D3B] dark:text-emerald-400"
          >
            {{ successMessage }}
          </p>
          <p
            v-if="errorMessage"
            class="text-sm font-medium text-[#B84A27] dark:text-amber-400"
          >
            {{ errorMessage }}
          </p>

          <button
            type="submit"
            :disabled="saving"
            class="inline-flex items-center justify-center rounded-lg bg-[#1E4D3B] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#173d2f] disabled:opacity-60 dark:bg-emerald-700 dark:hover:bg-emerald-600"
          >
            {{ saving ? 'Menyimpan...' : 'Simpan Preferensi' }}
          </button>
        </form>
      </section>

      <!-- Tema & Keluar -->
      <div class="grid gap-6 md:grid-cols-2">
        <section
          class="flex items-center justify-between gap-4 rounded-xl border border-stone-300/80 bg-white p-6 dark:border-zinc-800 dark:bg-[#181A1F]"
        >
          <div>
            <h2 class="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Tema Tampilan
            </h2>
            <p class="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Aktif: {{ auth.theme === 'dark' ? 'Mode Gelap' : 'Mode Terang' }}
            </p>
          </div>

          <button
            type="button"
            class="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-[#FAF9F6] px-3.5 py-2 text-sm font-medium text-zinc-800 transition hover:bg-stone-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            @click="auth.toggleTheme()"
          >
            <Sun v-if="auth.theme === 'dark'" class="h-4 w-4" />
            <Moon v-else class="h-4 w-4" />
            <span>{{ auth.theme === 'dark' ? 'Mode Terang' : 'Mode Gelap' }}</span>
          </button>
        </section>

        <section
          class="flex items-center justify-between gap-4 rounded-xl border border-stone-300/80 bg-white p-6 dark:border-zinc-800 dark:bg-[#181A1F]"
        >
          <div>
            <h2 class="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Keluar dari Akun
            </h2>
            <p class="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Akhiri sesi masuk di browser ini
            </p>
          </div>

          <button
            type="button"
            class="inline-flex items-center gap-2 rounded-lg border border-[#B84A27]/30 bg-[#B84A27]/10 px-3.5 py-2 text-sm font-medium text-[#B84A27] transition hover:bg-[#B84A27]/15 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-400 dark:hover:bg-amber-500/20"
            @click="handleLogout"
          >
            <LogOut class="h-4 w-4" />
            <span>Keluar</span>
          </button>
        </section>
      </div>
    </div>
  </AppShell>
</template>