<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import {
  AlertCircle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Circle,
  Clock,
  Layers,
  Plus,
} from 'lucide-vue-next'
import AppShell from '../components/AppShell.vue'
import { apiRequest } from '../api/client'
import { useAuthStore } from '../stores/auth'

interface SemesterItem {
  id: string
  name: string
  isActive: boolean
}

interface UpcomingTaskItem {
  id: string
  courseId: string
  courseName: string | null
  courseColor: string | null
  title: string
  dueAt: string
  priority: 'low' | 'medium' | 'high' | string
  status: 'todo' | 'done' | string
  isOverdue: boolean
  isDueSoon: boolean
}

interface DashboardResponse {
  activeSemester: SemesterItem | null
  remindDays: number
  summary: {
    overdueCount: number
    dueSoonCount: number
    completedThisWeekCount: number
    completedScopedCount: number
    totalScopedCount: number
  }
  upcomingTasks: UpcomingTaskItem[]
}

const auth = useAuthStore()

const semestersList = ref<SemesterItem[]>([])
const selectedSemesterId = ref<string>('')
const dashboard = ref<DashboardResponse | null>(null)
const loading = ref(true)
const togglingId = ref<string | null>(null)
const errorMessage = ref<string | null>(null)

const semesterProgressPercent = computed(() => {
  const summary = dashboard.value?.summary
  if (!summary || summary.totalScopedCount <= 0) return 0
  return Math.round((summary.completedScopedCount / summary.totalScopedCount) * 100)
})

const formattedDateLabel = computed(() => {
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date())
})

function formatDueDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function priorityBadgeClass(priority: string): string {
  if (priority === 'high') {
    return 'bg-[#B84A27]/12 text-[#B84A27] dark:bg-rose-500/15 dark:text-rose-300'
  }
  if (priority === 'low') {
    return 'bg-stone-200/80 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
  }
  return 'bg-amber-500/15 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
}

function priorityLabel(priority: string): string {
  if (priority === 'high') return 'Tinggi'
  if (priority === 'low') return 'Rendah'
  return 'Sedang'
}

async function loadSemesters() {
  if (!auth.token) return
  const res = await apiRequest<{ semesters: SemesterItem[] }>('/api/semesters', {
    method: 'GET',
    token: auth.token,
  })
  if (res.ok && res.data?.semesters) {
    semestersList.value = res.data.semesters
  }
}

async function loadDashboard(semesterId?: string) {
  if (!auth.token) return
  loading.value = true
  errorMessage.value = null

  try {
    const query = semesterId ? `?semesterId=${encodeURIComponent(semesterId)}` : ''
    const res = await apiRequest<DashboardResponse>(`/api/dashboard${query}`, {
      method: 'GET',
      token: auth.token,
    })

    if (!res.ok || !res.data) {
      errorMessage.value = res.errorMessage ?? 'Gagal memuat ringkasan beranda.'
      return
    }

    dashboard.value = res.data
    if (!selectedSemesterId.value && res.data.activeSemester?.id) {
      selectedSemesterId.value = res.data.activeSemester.id
    }
  } catch {
    errorMessage.value = 'Tidak dapat terhubung ke server.'
  } finally {
    loading.value = false
  }
}

async function handleToggleTask(taskId: string) {
  if (!auth.token || togglingId.value) return
  togglingId.value = taskId
  try {
    const res = await apiRequest(`/api/tasks/${encodeURIComponent(taskId)}/toggle`, {
      method: 'POST',
      token: auth.token,
    })
    if (res.ok) {
      await loadDashboard(selectedSemesterId.value || undefined)
    }
  } finally {
    togglingId.value = null
  }
}

watch(selectedSemesterId, (nextId) => {
  if (auth.token) {
    void loadDashboard(nextId || undefined)
  }
})

onMounted(async () => {
  if (!auth.user && auth.token) {
    await auth.fetchMe()
  }
  await loadSemesters()
  await loadDashboard()
})
</script>

<template>
  <AppShell>
    <div class="space-y-6">
      <!-- Header Beranda -->
      <div class="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p class="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            {{ formattedDateLabel }}
          </p>
          <h1 class="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
            Halo, {{ auth.user?.name || 'Mahasiswa' }}
          </h1>
          <p class="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Ringkasan tenggat dan progres catatan kuliahmu hari ini.
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2.5">
          <div v-if="semestersList.length > 0" class="flex items-center gap-2">
            <label for="home-semester-select" class="sr-only">Pilih semester</label>
            <select
              id="home-semester-select"
              v-model="selectedSemesterId"
              class="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-800 outline-none transition focus:border-[#1E4D3B] dark:border-zinc-700 dark:bg-[#181A1F] dark:text-zinc-100"
            >
              <option
                v-for="sem in semestersList"
                :key="sem.id"
                :value="sem.id"
              >
                {{ sem.name }} {{ sem.isActive ? '(Aktif)' : '' }}
              </option>
            </select>
          </div>

          <RouterLink
            to="/tasks"
            class="inline-flex items-center gap-1.5 rounded-lg bg-[#1E4D3B] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#163B2D] dark:bg-emerald-700 dark:hover:bg-emerald-600"
          >
            <Plus class="h-4 w-4" />
            <span>Kelola Tugas</span>
          </RouterLink>
        </div>
      </div>

      <!-- Pesan Error -->
      <div
        v-if="errorMessage"
        role="alert"
        class="rounded-xl border border-[#B84A27]/35 bg-[#B84A27]/10 px-4 py-3 text-xs font-medium text-[#B84A27] dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
      >
        {{ errorMessage }}
      </div>

      <!-- 3 Kartu Ringkasan Utama -->
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <!-- Terlambat -->
        <div
          class="rounded-xl border-2 border-[#B84A27]/70 bg-white p-5 shadow-2xs dark:border-rose-500/60 dark:bg-[#181A1F]"
        >
          <div class="flex items-center justify-between">
            <span class="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Terlambat
            </span>
            <AlertCircle class="h-4 w-4 text-[#B84A27] dark:text-rose-400" />
          </div>
          <p class="mt-3 text-3xl font-bold tracking-tight text-[#B84A27] dark:text-rose-400">
            {{ loading ? '—' : dashboard?.summary.overdueCount ?? 0 }}
          </p>
          <p class="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Tugas belum selesai lewat tenggat
          </p>
        </div>

        <!-- Mendekati Tenggat -->
        <div
          class="rounded-xl border-2 border-amber-600/60 bg-white p-5 shadow-2xs dark:border-amber-500/50 dark:bg-[#181A1F]"
        >
          <div class="flex items-center justify-between">
            <span class="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Mendekati Tenggat
            </span>
            <CalendarClock class="h-4 w-4 text-amber-700 dark:text-amber-400" />
          </div>
          <p class="mt-3 text-3xl font-bold tracking-tight text-amber-700 dark:text-amber-400">
            {{ loading ? '—' : dashboard?.summary.dueSoonCount ?? 0 }}
          </p>
          <p class="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Dalam {{ dashboard?.remindDays ?? auth.user?.remindDays ?? 3 }} hari ke depan
          </p>
        </div>

        <!-- Selesai Minggu Ini -->
        <div
          class="rounded-xl border-2 border-[#1E4D3B]/70 bg-white p-5 shadow-2xs dark:border-emerald-600/60 dark:bg-[#181A1F]"
        >
          <div class="flex items-center justify-between">
            <span class="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Selesai Minggu Ini
            </span>
            <CheckCircle2 class="h-4 w-4 text-[#1E4D3B] dark:text-emerald-400" />
          </div>
          <p class="mt-3 text-3xl font-bold tracking-tight text-[#1E4D3B] dark:text-emerald-400">
            {{ loading ? '—' : dashboard?.summary.completedThisWeekCount ?? 0 }}
          </p>
          <p class="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Dituntaskan sejak awal minggu
          </p>
        </div>
      </div>

      <!-- Progres Semester -->
      <section
        class="rounded-xl border border-stone-300/90 bg-white p-5 shadow-2xs dark:border-zinc-800 dark:bg-[#181A1F]"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <Layers class="h-4 w-4 text-[#1E4D3B] dark:text-emerald-400" />
            <h2 class="text-sm font-bold tracking-tight">
              Progres Semester:
              <span class="font-semibold text-[#1E4D3B] dark:text-emerald-400">
                {{ dashboard?.activeSemester?.name || 'Semua Tugas' }}
              </span>
            </h2>
          </div>

          <span class="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            {{ semesterProgressPercent }}% ({{ dashboard?.summary.completedScopedCount ?? 0 }}/{{
              dashboard?.summary.totalScopedCount ?? 0
            }}
            tugas)
          </span>
        </div>

        <div class="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-zinc-800">
          <div
            class="h-full rounded-full bg-[#1E4D3B] transition-all duration-300 dark:bg-emerald-500"
            :style="{ width: `${semesterProgressPercent}%` }"
          />
        </div>
      </section>

      <!-- Tugas Terdekat -->
      <section class="space-y-3">
        <div class="flex items-center justify-between">
          <h2 class="text-base font-bold tracking-tight">Tugas Terdekat</h2>
          <RouterLink
            to="/tasks"
            class="inline-flex items-center gap-1 text-xs font-semibold text-[#1E4D3B] hover:underline dark:text-emerald-400"
          >
            <span>Lihat semua</span>
            <ArrowRight class="h-3.5 w-3.5" />
          </RouterLink>
        </div>

        <div
          v-if="loading"
          class="rounded-xl border border-stone-300/80 bg-white p-6 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-[#181A1F] dark:text-zinc-400"
        >
          Memuat daftar tugas terdekat...
        </div>

        <div
          v-else-if="!dashboard || dashboard.upcomingTasks.length === 0"
          class="rounded-xl border border-dashed border-stone-300 bg-white/80 p-8 text-center dark:border-zinc-700 dark:bg-[#181A1F]/70"
        >
          <p class="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            Belum ada tugas aktif yang menunggu
          </p>
          <p class="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Tambahkan mata kuliah dan tugas pertamamu di halaman Tugas.
          </p>
          <RouterLink
            to="/tasks"
            class="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#1E4D3B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#163B2D] dark:bg-emerald-700"
          >
            <Plus class="h-3.5 w-3.5" />
            <span>Tambah Tugas</span>
          </RouterLink>
        </div>

        <div v-else class="space-y-2.5">
          <div
            v-for="item in dashboard.upcomingTasks"
            :key="item.id"
            class="flex items-start justify-between gap-3 rounded-xl border border-stone-300/90 bg-white p-4 shadow-2xs transition hover:border-stone-400 dark:border-zinc-800 dark:bg-[#181A1F] dark:hover:border-zinc-700"
          >
            <div class="flex min-w-0 items-start gap-3">
              <button
                type="button"
                :disabled="togglingId === item.id"
                aria-label="Tandai tugas selesai"
                class="mt-0.5 shrink-0 text-zinc-400 transition hover:text-[#1E4D3B] dark:hover:text-emerald-400"
                @click="handleToggleTask(item.id)"
              >
                <Circle class="h-5 w-5" />
              </button>

              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                  <span
                    v-if="item.courseName"
                    class="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-[#FAF9F6] px-2 py-0.5 text-[11px] font-semibold text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                  >
                    <span
                      class="h-2 w-2 rounded-full"
                      :style="{ backgroundColor: item.courseColor || '#1E4D3B' }"
                    />
                    {{ item.courseName }}
                  </span>

                  <span
                    class="rounded-md px-2 py-0.5 text-[11px] font-semibold"
                    :class="priorityBadgeClass(item.priority)"
                  >
                    {{ priorityLabel(item.priority) }}
                  </span>
                </div>

                <p class="mt-1.5 truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {{ item.title }}
                </p>

                <div class="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                  <span
                    class="inline-flex items-center gap-1 font-medium"
                    :class="
                      item.isOverdue
                        ? 'text-[#B84A27] dark:text-rose-400'
                        : item.isDueSoon
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-zinc-500 dark:text-zinc-400'
                    "
                  >
                    <Clock class="h-3.5 w-3.5" />
                    {{ formatDueDate(item.dueAt) }}
                    <template v-if="item.isOverdue">· Terlambat</template>
                    <template v-else-if="item.isDueSoon">· Mendekati tenggat</template>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  </AppShell>
</template>