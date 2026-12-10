<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { BookOpen, Moon, Sun } from 'lucide-vue-next'
import { useAuthStore } from '../stores/auth'

const router = useRouter()
const auth = useAuthStore()

const name = ref('')
const email = ref('')
const password = ref('')
const confirmPassword = ref('')
const errorMessage = ref<string | null>(null)

async function handleSubmit() {
  errorMessage.value = null

  if (!name.value.trim() || !email.value.trim() || !password.value) {
    errorMessage.value = 'Nama, email, dan kata sandi wajib diisi.'
    return
  }

  if (password.value.length < 8) {
    errorMessage.value = 'Kata sandi minimal 8 karakter.'
    return
  }

  if (password.value !== confirmPassword.value) {
    errorMessage.value = 'Konfirmasi kata sandi tidak cocok.'
    return
  }

  const result = await auth.register(name.value.trim(), email.value.trim(), password.value)
  if (!result.ok) {
    errorMessage.value = result.error ?? 'Gagal membuat akun.'
    return
  }

  await router.push({ name: 'home' })
}
</script>

<template>
  <div
    class="flex min-h-screen flex-col justify-between bg-[#ECEAE4] px-4 py-6 text-zinc-900 transition-colors dark:bg-[#121316] dark:text-zinc-100"
  >
    <!-- Header Kecil -->
    <div class="mx-auto flex w-full max-w-md items-center justify-between">
      <div class="flex items-center gap-2.5">
        <div
          class="flex h-9 w-9 items-center justify-center rounded-lg bg-[#1E4D3B] text-white dark:bg-emerald-700"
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
    </div>

    <!-- Kartu Register -->
    <div
      class="mx-auto my-8 w-full max-w-md rounded-xl border border-stone-300/90 bg-white p-6 shadow-xs sm:p-8 dark:border-zinc-800 dark:bg-[#181A1F]"
    >
      <div class="mb-6">
        <span
          class="inline-block rounded-md bg-[#B84A27]/10 px-2.5 py-1 text-xs font-semibold text-[#B84A27] dark:bg-amber-500/15 dark:text-amber-300"
        >
          Buat Akun Baru
        </span>
        <h1 class="mt-3 text-2xl font-bold tracking-tight">Mulai atur tugas kuliah</h1>
        <p class="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Buat akun Studify untuk mulai mencatat semester, mata kuliah, dan tenggat tugas.
        </p>
      </div>

      <div
        v-if="errorMessage"
        role="alert"
        class="mb-4 rounded-lg border border-[#B84A27]/30 bg-[#B84A27]/10 px-3.5 py-2.5 text-xs font-medium text-[#B84A27] dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
      >
        {{ errorMessage }}
      </div>

      <form class="space-y-4" @submit.prevent="handleSubmit">
        <div>
          <label
            for="register-name"
            class="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400"
          >
            Nama Lengkap
          </label>
          <input
            id="register-name"
            v-model="name"
            type="text"
            autocomplete="name"
            required
            placeholder="Contoh: Shinya Hiragi"
            class="w-full rounded-lg border border-stone-300 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-zinc-900 placeholder-zinc-400 outline-none transition focus:border-[#1E4D3B] focus:bg-white dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-emerald-500"
          />
        </div>

        <div>
          <label
            for="register-email"
            class="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400"
          >
            Email
          </label>
          <input
            id="register-email"
            v-model="email"
            type="email"
            autocomplete="email"
            required
            placeholder="nama@kampus.ac.id"
            class="w-full rounded-lg border border-stone-300 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-zinc-900 placeholder-zinc-400 outline-none transition focus:border-[#1E4D3B] focus:bg-white dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-emerald-500"
          />
        </div>

        <div>
          <label
            for="register-password"
            class="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400"
          >
            Kata Sandi
          </label>
          <input
            id="register-password"
            v-model="password"
            type="password"
            autocomplete="new-password"
            required
            placeholder="Minimal 8 karakter"
            class="w-full rounded-lg border border-stone-300 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-zinc-900 placeholder-zinc-400 outline-none transition focus:border-[#1E4D3B] focus:bg-white dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-emerald-500"
          />
        </div>

        <div>
          <label
            for="register-confirm-password"
            class="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400"
          >
            Konfirmasi Kata Sandi
          </label>
          <input
            id="register-confirm-password"
            v-model="confirmPassword"
            type="password"
            autocomplete="new-password"
            required
            placeholder="Ulangi kata sandi"
            class="w-full rounded-lg border border-stone-300 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-zinc-900 placeholder-zinc-400 outline-none transition focus:border-[#1E4D3B] focus:bg-white dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-emerald-500"
          />
        </div>

        <button
          type="submit"
          :disabled="auth.loading"
          class="w-full rounded-lg bg-[#1E4D3B] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#163B2D] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-emerald-700 dark:hover:bg-emerald-600"
        >
          {{ auth.loading ? 'Mendaftarkan...' : 'Daftar Akun' }}
        </button>
      </form>

      <p class="mt-6 text-center text-xs text-zinc-600 dark:text-zinc-400">
        Sudah punya akun?
        <RouterLink
          to="/login"
          class="font-semibold text-[#1E4D3B] underline underline-offset-2 hover:opacity-80 dark:text-emerald-400"
        >
          Masuk di sini
        </RouterLink>
      </p>
    </div>

    <div class="h-4" />
  </div>
</template>