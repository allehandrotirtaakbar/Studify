
<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppShell from '../components/AppShell.vue'
import { useAuthStore } from '../stores/auth'
import { apiRequest } from '../api/client'

interface TaskDetail {
  id: string
  courseId: string
  courseName: string | null
  courseColor: string | null
  title: string
  description: string | null
  dueAt: string
  priority: 'low' | 'medium' | 'high'
  status: 'todo' | 'done'
  completedAt: string | null
  repeatRule: 'none' | 'weekly'
  createdAt: string
  updatedAt: string
}

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const task = ref<TaskDetail | null>(null)
const loading = ref(true)
const busy = ref(false)
const errorMessage = ref('')
const successMessage = ref('')
const now = ref(Date.now())

let timer: ReturnType<typeof setInterval> | undefined
let requestId = 0

const taskId = computed(() => String(route.params.id ?? ''))

const taskEndpoint = computed(
  () => `/api/tasks/${encodeURIComponent(taskId.value)}`
)

const priorityLabel = computed(() => {
  if (task.value?.priority === 'high') return 'Tinggi'
  if (task.value?.priority === 'low') return 'Rendah'
  return 'Sedang'
})

const remainingMs = computed(() => {
  if (!task.value) return 0
  return new Date(task.value.dueAt).getTime() - now.value
})

const taskStatus = computed(() => {
  if (task.value?.status === 'done') return 'Selesai'
  if (remainingMs.value < 0) return 'Terlambat'
  if (remainingMs.value <= 3 * 24 * 60 * 60 * 1000) {
    return 'Mendekati Tenggat'
  }
  return 'Belum Selesai'
})

const statusClass = computed(() => {
  switch (taskStatus.value) {
    case 'Selesai':
      return 'bg-stone-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300'
    case 'Terlambat':
      return 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300'
    case 'Mendekati Tenggat':
      return 'bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300'
    default:
      return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
  }
})

const remainingTime = computed(() => {
  if (task.value?.status === 'done') {
    return 'Tugas telah diselesaikan'
  }

  const diff = remainingMs.value
  const minutes = Math.floor(Math.abs(diff) / 60_000)
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const mins = minutes % 60

  const duration = days > 0
    ? `${days} hari ${hours} jam`
    : hours > 0
      ? `${hours} jam ${mins} menit`
      : mins > 0
        ? `${mins} menit`
        : 'kurang dari 1 menit'

  return diff < 0
    ? `Terlambat ${duration}`
    : `Tersisa ${duration}`
})

function formatDate(value: string | null): string {
  if (!value) return '-'

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return '-'

  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  }).format(date) + ' WIB'
}

async function loadTask() {
  const currentRequest = ++requestId

  loading.value = true
  errorMessage.value = ''
  successMessage.value = ''
  task.value = null

  try {
    if (!auth.token) {
      errorMessage.value = 'Sesi login tidak tersedia.'
      return
    }

    const res = await apiRequest<{ task: TaskDetail }>(
      taskEndpoint.value,
      {
        method: 'GET',
        token: auth.token,
      }
    )

    if (currentRequest !== requestId) return

    if (!res.ok || !res.data?.task) {
      errorMessage.value =
        res.errorMessage ?? 'Gagal memuat detail tugas.'
      return
    }

    task.value = res.data.task
    now.value = Date.now()
  } catch {
    if (currentRequest === requestId) {
      errorMessage.value = 'Tidak dapat terhubung ke server.'
    }
  } finally {
    if (currentRequest === requestId) {
      loading.value = false
    }
  }
}

async function handleToggle() {
  if (!auth.token || !task.value || busy.value) return

  const id = taskId.value

  busy.value = true
  errorMessage.value = ''
  successMessage.value = ''

  try {
    const res = await apiRequest<{ task: TaskDetail }>(
      `${taskEndpoint.value}/toggle`,
      {
        method: 'POST',
        token: auth.token,
      }
    )

    if (taskId.value !== id) return

    if (!res.ok || !res.data?.task) {
      errorMessage.value =
        res.errorMessage ?? 'Gagal mengubah status tugas.'
      return
    }

    task.value = res.data.task

    successMessage.value =
      task.value.status === 'done'
        ? 'Tugas berhasil ditandai selesai.'
        : 'Tugas dikembalikan ke status belum selesai.'
  } catch {
    errorMessage.value = 'Tidak dapat terhubung ke server.'
  } finally {
    busy.value = false
  }
}

async function handleDelete() {
  if (!auth.token || !task.value || busy.value) return

  const confirmed = window.confirm(
    `Hapus tugas "${task.value.title}"? Tindakan ini tidak dapat dibatalkan.`
  )

  if (!confirmed) return

  busy.value = true
  errorMessage.value = ''
  successMessage.value = ''

  try {
    const res = await apiRequest(
      taskEndpoint.value,
      {
        method: 'DELETE',
        token: auth.token,
      }
    )

    if (!res.ok) {
      errorMessage.value =
        res.errorMessage ?? 'Gagal menghapus tugas.'
      return
    }

    await router.push({ name: 'tasks' })
  } catch {
    errorMessage.value = 'Tidak dapat terhubung ke server.'
  } finally {
    busy.value = false
  }
}

function handleEdit() {
  if (!task.value || busy.value) return

  void router.push({
    name: 'tasks',
    query: { edit: task.value.id },
  })
}

watch(taskId, () => {
  void loadTask()
}, { immediate: true })

onMounted(() => {
  timer = setInterval(() => {
    now.value = Date.now()
  }, 1000)
})

onUnmounted(() => {
  requestId++
  if (timer !== undefined) clearInterval(timer)
})
</script>

<template>
  <AppShell>
    <div class="mx-auto max-w-4xl space-y-6">

      <!-- Header -->
      <div>
        <RouterLink
          :to="{ name: 'tasks' }"
          class="inline-flex items-center gap-2 text-sm font-semibold text-[#1E4D3B] hover:underline dark:text-emerald-400"
        >
          ← Kembali ke Daftar Tugas
        </RouterLink>

        <h1 class="mt-4 text-2xl font-bold tracking-tight sm:text-3xl">
          Detail Tugas
        </h1>

        <p class="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Informasi lengkap dan progres penyelesaian tugas kuliahmu.
        </p>
      </div>

      <!-- Loading -->
      <div
        v-if="loading"
        class="animate-pulse space-y-4 rounded-xl border border-stone-300 bg-white p-6 dark:border-zinc-800 dark:bg-[#181A1F]"
      >
        <div class="h-5 w-1/3 rounded bg-stone-200 dark:bg-zinc-700"></div>
        <div class="h-8 w-2/3 rounded bg-stone-200 dark:bg-zinc-700"></div>
        <div class="h-24 rounded bg-stone-200 dark:bg-zinc-700"></div>
        <p class="text-sm text-zinc-500">Memuat detail tugas...</p>
      </div>

      <!-- Error -->
      <div
        v-if="errorMessage"
        role="alert"
        class="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
      >
        <p>{{ errorMessage }}</p>

        <button
          v-if="!task && !loading"
          type="button"
          class="mt-3 rounded-lg border border-current px-3 py-1.5 font-semibold"
          @click="loadTask"
        >
          Coba Lagi
        </button>
      </div>

      <!-- Success -->
      <div
        v-if="successMessage"
        role="status"
        class="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
      >
        {{ successMessage }}
      </div>

      <!-- Detail -->
      <template v-if="task && !loading">
        <section
          class="space-y-6 rounded-xl border border-stone-300/90 bg-white p-5 shadow-2xs sm:p-7 dark:border-zinc-800 dark:bg-[#181A1F]"
        >
          <div class="flex flex-wrap items-center justify-between gap-3">

            <!-- Mata kuliah -->
            <span
              class="inline-flex items-center gap-2 rounded-md border border-stone-200 bg-[#FAF9F6] px-3 py-1.5 text-xs font-semibold dark:border-zinc-700 dark:bg-zinc-900"
            >
              <span
                class="h-2.5 w-2.5 rounded-full"
                :style="{
                  backgroundColor: task.courseColor || '#1E4D3B'
                }"
              ></span>

              {{ task.courseName || 'Mata kuliah' }}
            </span>

            <!-- Status -->
            <span
              class="rounded-md px-3 py-1.5 text-xs font-semibold"
              :class="statusClass"
            >
              {{ taskStatus }}
            </span>
          </div>

          <!-- Judul -->
          <h2
            class="break-words text-2xl font-bold sm:text-3xl"
            :class="task.status === 'done'
              ? 'text-zinc-500 line-through dark:text-zinc-400'
              : 'text-zinc-900 dark:text-zinc-100'"
          >
            {{ task.title }}
          </h2>

          <!-- Informasi -->
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">

            <div class="rounded-lg bg-[#FAF9F6] p-4 dark:bg-zinc-900">
              <p class="text-xs text-zinc-500 dark:text-zinc-400">
                Tenggat Waktu
              </p>

              <p class="mt-2 text-sm font-semibold">
                {{ formatDate(task.dueAt) }}
              </p>

              <p
                class="mt-2 text-xs font-semibold"
                :class="task.status === 'done'
                  ? 'text-zinc-500 dark:text-zinc-400'
                  : remainingMs < 0
                    ? 'text-red-600 dark:text-red-400'
                    : remainingMs <= 259200000
                      ? 'text-orange-600 dark:text-orange-400'
                      : 'text-[#1E4D3B] dark:text-emerald-400'"
              >
                {{ remainingTime }}
              </p>
            </div>

            <div class="rounded-lg bg-[#FAF9F6] p-4 dark:bg-zinc-900">
              <p class="text-xs text-zinc-500 dark:text-zinc-400">
                Prioritas
              </p>

              <p
                class="mt-2 text-sm font-semibold"
                :class="task.priority === 'high'
                  ? 'text-[#B84A27] dark:text-rose-400'
                  : task.priority === 'medium'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-zinc-600 dark:text-zinc-300'"
              >
                {{ priorityLabel }}
              </p>
            </div>
          </div>

          <!-- Deskripsi -->
          <div class="border-t border-stone-200 pt-5 dark:border-zinc-800">
            <h3 class="text-sm font-semibold">
              Deskripsi Tugas
            </h3>

            <p
              v-if="task.description"
              class="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-zinc-600 dark:text-zinc-300"
            >
              {{ task.description }}
            </p>

            <p
              v-else
              class="mt-3 text-sm italic text-zinc-500 dark:text-zinc-400"
            >
              Belum ada deskripsi untuk tugas ini.
            </p>
          </div>

          <!-- Lampiran: persiapan Sprint 3 -->
          <div class="border-t border-stone-200 pt-5 dark:border-zinc-800">
            <h3 class="text-sm font-semibold">
              Lampiran
            </h3>

            <div
              class="mt-3 rounded-xl border border-dashed border-stone-300 p-6 text-center dark:border-zinc-700"
            >
              <p class="text-sm font-medium">
                Fitur lampiran belum tersedia
              </p>

              <p class="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Penyimpanan lampiran akan diintegrasikan dengan Cloudflare R2.
              </p>
            </div>
          </div>

          <!-- Aksi -->
          <div class="space-y-3 border-t border-stone-200 pt-5 dark:border-zinc-800">
            <button
              type="button"
              :disabled="busy"
              class="w-full rounded-lg bg-[#1E4D3B] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#163B2D] disabled:opacity-50 dark:bg-emerald-700 dark:hover:bg-emerald-600"
              @click="handleToggle"
            >
              {{ busy
                ? 'Memproses...'
                : task.status === 'done'
                  ? 'Tandai Belum Selesai'
                  : 'Tandai Selesai'
              }}
            </button>

            <div class="grid grid-cols-2 gap-3">
              <button
                type="button"
                :disabled="busy"
                class="rounded-lg border border-stone-300 px-4 py-2.5 text-sm font-semibold transition hover:bg-stone-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
                @click="handleEdit"
              >
                Edit Tugas
              </button>

              <button
                type="button"
                :disabled="busy"
                class="rounded-lg border border-red-200 px-4 py-2.5 text-sm font-semibold text-[#B84A27] transition hover:bg-red-50 disabled:opacity-50 dark:border-red-500/30 dark:text-red-400 dark:hover:bg-red-500/10"
                @click="handleDelete"
              >
                Hapus Tugas
              </button>
            </div>
          </div>
        </section>

        <!-- Metadata -->
        <section
          class="space-y-2 rounded-xl border border-stone-300/90 bg-white p-5 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-[#181A1F] dark:text-zinc-400"
        >
          <p>Dibuat: {{ formatDate(task.createdAt) }}</p>
          <p>Terakhir diperbarui: {{ formatDate(task.updatedAt) }}</p>

          <p v-if="task.completedAt">
            Diselesaikan: {{ formatDate(task.completedAt) }}
          </p>
        </section>
      </template>
    </div>
  </AppShell>
</template>
