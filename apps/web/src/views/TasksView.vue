
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  CheckCircle2,
  Circle,
  Clock,
  Eye,
  Pencil,
  Plus,
  Repeat,
  Search,
  Trash2,
  X,
} from 'lucide-vue-next'
import AppShell from '../components/AppShell.vue'
import { apiRequest } from '../api/client'
import { useAuthStore } from '../stores/auth'

interface SemesterItem {
  id: string
  name: string
  isActive: boolean
}

interface CourseItem {
  id: string
  semesterId: string
  name: string
  lecturer: string | null
  color: string
}

interface TaskItem {
  id: string
  userId: string
  courseId: string
  courseName: string | null
  courseColor: string | null
  semesterId: string | null
  title: string
  description: string | null
  dueAt: string
  priority: 'low' | 'medium' | 'high'
  status: 'todo' | 'done'
  completedAt: string | null
  remindedAt: string | null
  repeatRule: 'none' | 'weekly'
  createdAt: string
  updatedAt: string
}

interface TasksResponse {
  tasks: TaskItem[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const semesters = ref<SemesterItem[]>([])
const courses = ref<CourseItem[]>([])
const tasks = ref<TaskItem[]>([])
const totalTasks = ref(0)
const currentPage = ref(1)
const totalPages = ref(0)

// Filter & Sort state
const selectedSemester = ref('')
const selectedCourse = ref('')
const selectedStatus = ref<'all' | 'todo' | 'done'>('all')
const selectedPriority = ref<'all' | 'low' | 'medium' | 'high'>('all')
const searchQuery = ref('')
const sortBy = ref<'due_at' | 'priority' | 'created_at'>('due_at')

// Loading & Feedback state
const loading = ref(true)
const saving = ref(false)
const togglingId = ref<string | null>(null)
const deletingId = ref<string | null>(null)
const errorMessage = ref<string | null>(null)
const successMessage = ref<string | null>(null)

// Modal Form state
const isModalOpen = ref(false)
const editingTask = ref<TaskItem | null>(null)
const formCourseId = ref('')
const formTitle = ref('')
const formDescription = ref('')
const formDueAtLocal = ref('')
const formPriority = ref<'low' | 'medium' | 'high'>('medium')
const formRepeatRule = ref<'none' | 'weekly'>('none')
const formError = ref<string | null>(null)

// Deadline timer
const now = ref(Date.now())
let deadlineTimer: ReturnType<typeof setInterval> | undefined

// Request tracking
let latestRequest = 0
let initialized = false
let searchDebounce: ReturnType<typeof setTimeout> | null = null

const filteredCourseOptions = computed(() => {
  if (!selectedSemester.value) return courses.value

  return courses.value.filter(
    (c) => c.semesterId === selectedSemester.value
  )
})

const modalCourseOptions = computed(() => {
  if (!selectedSemester.value) return courses.value

  const inSemester = courses.value.filter(
    (c) => c.semesterId === selectedSemester.value
  )

  return inSemester.length > 0 ? inSemester : courses.value
})

// ========================================
// DATE & DEADLINE HELPERS
// ========================================

function toDatetimeLocalValue(isoString?: string): string {
  const baseDate = isoString
    ? new Date(isoString)
    : new Date(Date.now() + 24 * 60 * 60 * 1000)

  if (Number.isNaN(baseDate.getTime())) return ''

  // UTC to WIB (UTC+7)
  const wibDate = new Date(
    baseDate.getTime() + 7 * 60 * 60 * 1000
  )

  return wibDate.toISOString().slice(0, 16)
}

function formatDueDate(iso: string): string {
  const date = new Date(iso)

  if (Number.isNaN(date.getTime())) return iso

  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  }).format(date) + ' WIB'
}

function isTaskOverdue(task: TaskItem): boolean {
  if (task.status === 'done') return false

  return new Date(task.dueAt).getTime() < now.value
}

function isTaskDueSoon(task: TaskItem): boolean {
  if (task.status === 'done') return false

  const diff = new Date(task.dueAt).getTime() - now.value

  return diff >= 0 && diff <= 3 * 24 * 60 * 60 * 1000
}

function getRemainingTime(task: TaskItem): string {
  if (task.status === 'done') return 'Selesai'

  const diff = new Date(task.dueAt).getTime() - now.value

  if (Number.isNaN(diff)) return 'Tenggat tidak valid'

  const minutes = Math.floor(Math.abs(diff) / 60_000)
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const mins = minutes % 60

  let duration = ''

  if (days > 0) {
    duration = `${days} hari ${hours} jam`
  } else if (hours > 0) {
    duration = `${hours} jam ${mins} menit`
  } else if (mins > 0) {
    duration = `${mins} menit`
  } else {
    duration = 'kurang dari 1 menit'
  }

  return diff < 0
    ? `Terlambat ${duration}`
    : `Tersisa ${duration}`
}

function deadlineClass(task: TaskItem): string {
  if (task.status === 'done') {
    return 'text-zinc-500 dark:text-zinc-400'
  }

  if (isTaskOverdue(task)) {
    return 'text-[#B84A27] dark:text-rose-400'
  }

  if (isTaskDueSoon(task)) {
    return 'text-orange-600 dark:text-orange-400'
  }

  return 'text-zinc-500 dark:text-zinc-400'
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

// ========================================
// LOAD SEMESTERS & COURSES
// ========================================

async function loadMeta() {
  if (!auth.token) return

  const [semRes, courseRes] = await Promise.all([
    apiRequest<{ semesters: SemesterItem[] }>('/api/semesters', {
      method: 'GET',
      token: auth.token,
    }),

    apiRequest<{ courses: CourseItem[] }>('/api/courses', {
      method: 'GET',
      token: auth.token,
    }),
  ])

  if (!semRes.ok || !semRes.data) {
    throw new Error(
      semRes.errorMessage ?? 'Gagal memuat semester.'
    )
  }

  if (!courseRes.ok || !courseRes.data) {
    throw new Error(
      courseRes.errorMessage ?? 'Gagal memuat mata kuliah.'
    )
  }

  semesters.value = semRes.data.semesters
  courses.value = courseRes.data.courses

  const active = semesters.value.find((s) => s.isActive)

  if (active && !selectedSemester.value) {
    selectedSemester.value = active.id
  }
}

// ========================================
// LOAD TASKS
// ========================================

async function loadTasks() {
  if (!auth.token) {
    loading.value = false
    errorMessage.value = 'Sesi login tidak tersedia.'
    return
  }

  const requestId = ++latestRequest

  loading.value = true
  errorMessage.value = null

  try {
    const params = new URLSearchParams()

    params.set('page', String(currentPage.value))
    params.set('limit', '20')
    params.set('sort', sortBy.value)

    if (selectedSemester.value) {
      params.set('semester', selectedSemester.value)
    }

    if (selectedCourse.value) {
      params.set('course', selectedCourse.value)
    }

    if (selectedStatus.value !== 'all') {
      params.set('status', selectedStatus.value)
    }

    if (selectedPriority.value !== 'all') {
      params.set('priority', selectedPriority.value)
    }

    if (searchQuery.value.trim()) {
      params.set('q', searchQuery.value.trim())
    }

    const res = await apiRequest<TasksResponse>(
      `/api/tasks?${params.toString()}`,
      {
        method: 'GET',
        token: auth.token,
      }
    )

    if (requestId !== latestRequest) return

    if (!res.ok || !res.data) {
      errorMessage.value =
        res.errorMessage ?? 'Gagal memuat daftar tugas.'

      return
    }

    tasks.value = res.data.tasks
    totalTasks.value = res.data.pagination.total
    totalPages.value = res.data.pagination.totalPages

    const lastPage = Math.max(1, totalPages.value)

    if (currentPage.value > lastPage) {
      currentPage.value = lastPage
      await loadTasks()
    }
  } catch {
    if (requestId === latestRequest) {
      errorMessage.value = 'Tidak dapat terhubung ke server.'
    }
  } finally {
    if (requestId === latestRequest) {
      loading.value = false
    }
  }
}

// ========================================
// TASK DETAIL NAVIGATION
// ========================================

function openTaskDetail(taskId: string) {
  void router.push({
    name: 'task-detail',
    params: {
      id: taskId,
    },
  })
}

// ========================================
// CREATE TASK MODAL
// ========================================

function openCreateModal() {
  editingTask.value = null
  formError.value = null
  formTitle.value = ''
  formDescription.value = ''
  formDueAtLocal.value = toDatetimeLocalValue()
  formPriority.value = 'medium'
  formRepeatRule.value = 'none'

  const preferredCourse =
    (
      selectedCourse.value &&
      courses.value.some((c) => c.id === selectedCourse.value)
        ? selectedCourse.value
        : modalCourseOptions.value[0]?.id
    ) || ''

  formCourseId.value = preferredCourse
  isModalOpen.value = true
}

// ========================================
// EDIT TASK MODAL
// ========================================

function openEditModal(task: TaskItem) {
  editingTask.value = task
  formError.value = null
  formCourseId.value = task.courseId
  formTitle.value = task.title
  formDescription.value = task.description ?? ''
  formDueAtLocal.value = toDatetimeLocalValue(task.dueAt)
  formPriority.value = task.priority
  formRepeatRule.value = task.repeatRule
  isModalOpen.value = true
}

// Open edit modal from TaskDetailView
async function handleEditFromRoute() {
  const editId = route.query.edit

  if (
    typeof editId !== 'string' ||
    !editId ||
    !auth.token
  ) {
    return
  }

  try {
    const res = await apiRequest<{ task: TaskItem }>(
      `/api/tasks/${encodeURIComponent(editId)}`,
      {
        method: 'GET',
        token: auth.token,
      }
    )

    if (!res.ok || !res.data?.task) {
      errorMessage.value =
        res.errorMessage ?? 'Gagal memuat tugas untuk diedit.'

      return
    }

    // Ignore stale navigation
    if (route.name !== 'tasks' || route.query.edit !== editId) {
      return
    }

    const targetTask = res.data.task

    openEditModal(targetTask)
  } catch {
    errorMessage.value = 'Tidak dapat terhubung ke server.'
  } finally {
    if (route.name === 'tasks' && route.query.edit === editId) {
      const query = { ...route.query }

      delete query.edit

      await router.replace({
        name: 'tasks',
        query,
      })
    }
  }
}

function closeModal() {
  isModalOpen.value = false
  editingTask.value = null
  formError.value = null
}

function cancelModal() {
  if (saving.value) return

  closeModal()
}

// ========================================
// SAVE TASK
// ========================================

async function handleSaveTask() {
  if (!auth.token || saving.value) return

  formError.value = null
  successMessage.value = null

  if (!formCourseId.value) {
    formError.value = 'Pilih mata kuliah terlebih dahulu.'
    return
  }

  if (!formTitle.value.trim()) {
    formError.value = 'Judul tugas wajib diisi.'
    return
  }

  if (formTitle.value.trim().length > 160) {
    formError.value = 'Judul tugas maksimal 160 karakter.'
    return
  }

  if (formDescription.value.trim().length > 2000) {
    formError.value = 'Deskripsi maksimal 2000 karakter.'
    return
  }

  // Interpret datetime-local as WIB
  const parsedDueDate = new Date(
    `${formDueAtLocal.value}+07:00`
  )

  if (
    !formDueAtLocal.value ||
    Number.isNaN(parsedDueDate.getTime())
  ) {
    formError.value = 'Tanggal dan waktu tenggat tidak valid.'
    return
  }

  saving.value = true

  try {
    const payload = {
      courseId: formCourseId.value,
      title: formTitle.value.trim(),
      description: formDescription.value.trim()
        ? formDescription.value.trim()
        : null,
      dueAt: parsedDueDate.toISOString(),
      priority: formPriority.value,
      repeatRule: formRepeatRule.value,
    }

    if (editingTask.value) {
      const res = await apiRequest<{ task: TaskItem }>(
        `/api/tasks/${encodeURIComponent(editingTask.value.id)}`,
        {
          method: 'PATCH',
          token: auth.token,
          body: payload,
        }
      )

      if (!res.ok) {
        formError.value =
          res.errorMessage ?? 'Gagal memperbarui tugas.'

        return
      }

      successMessage.value =
        'Perubahan tugas berhasil disimpan.'
    } else {
      const res = await apiRequest<{ task: TaskItem }>(
        '/api/tasks',
        {
          method: 'POST',
          token: auth.token,
          body: payload,
        }
      )

      if (!res.ok) {
        formError.value =
          res.errorMessage ?? 'Gagal menambahkan tugas.'

        return
      }

      successMessage.value =
        'Tugas baru berhasil ditambahkan.'
    }

    closeModal()
    await loadTasks()
  } catch {
    formError.value = 'Tidak dapat terhubung ke server.'
  } finally {
    saving.value = false
  }
}

// ========================================
// TOGGLE TASK STATUS
// ========================================

async function handleToggle(taskId: string) {
  if (!auth.token || togglingId.value) return

  togglingId.value = taskId
  successMessage.value = null
  errorMessage.value = null

  try {
    const res = await apiRequest<{ task: TaskItem }>(
      `/api/tasks/${encodeURIComponent(taskId)}/toggle`,
      {
        method: 'POST',
        token: auth.token,
      }
    )

    if (!res.ok) {
      errorMessage.value =
        res.errorMessage ?? 'Gagal mengubah status tugas.'

      return
    }

    if (res.data?.task) {
      successMessage.value =
        res.data.task.status === 'done'
          ? 'Tugas berhasil ditandai selesai.'
          : 'Tugas dikembalikan ke status belum selesai.'
    }

    await loadTasks()
  } catch {
    errorMessage.value = 'Tidak dapat terhubung ke server.'
  } finally {
    togglingId.value = null
  }
}

// ========================================
// DELETE TASK
// ========================================

async function handleDelete(task: TaskItem) {
  if (!auth.token || deletingId.value) return

  const confirmed = window.confirm(
    `Hapus tugas "${task.title}"? Tindakan ini tidak dapat dibatalkan.`
  )

  if (!confirmed) return

  deletingId.value = task.id
  successMessage.value = null
  errorMessage.value = null

  try {
    const res = await apiRequest(
      `/api/tasks/${encodeURIComponent(task.id)}`,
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

    successMessage.value = 'Tugas berhasil dihapus.'

    await loadTasks()
  } catch {
    errorMessage.value = 'Tidak dapat terhubung ke server.'
  } finally {
    deletingId.value = null
  }
}

// ========================================
// FILTER WATCHERS
// ========================================

watch(selectedSemester, () => {
  if (
    selectedCourse.value &&
    !filteredCourseOptions.value.some(
      (c) => c.id === selectedCourse.value
    )
  ) {
    selectedCourse.value = ''
  }

  currentPage.value = 1

  if (auth.token && initialized) {
    void loadTasks()
  }
})

watch(
  [selectedCourse, selectedStatus, selectedPriority, sortBy],
  () => {
    currentPage.value = 1

    if (auth.token && initialized) {
      void loadTasks()
    }
  }
)

watch(searchQuery, () => {
  if (searchDebounce) {
    clearTimeout(searchDebounce)
  }

  searchDebounce = setTimeout(() => {
    currentPage.value = 1

    if (auth.token && initialized) {
      void loadTasks()
    }
  }, 250)
})

watch(
  () => route.query.edit,
  () => {
    if (initialized && route.name === 'tasks') {
      void handleEditFromRoute()
    }
  }
)

// ========================================
// PAGINATION
// ========================================

function previousPage() {
  if (currentPage.value <= 1 || loading.value) return

  currentPage.value--

  void loadTasks()
}

function nextPage() {
  if (
    currentPage.value >= totalPages.value ||
    loading.value
  ) {
    return
  }

  currentPage.value++

  void loadTasks()
}

// ========================================
// LIFECYCLE
// ========================================

async function initializePage() {
  initialized = false
  loading.value = true
  errorMessage.value = null

  try {
    if (!auth.user && auth.token) {
      await auth.fetchMe()
    }

    await loadMeta()
    await loadTasks()

    initialized = true

    await handleEditFromRoute()
  } catch (error) {
    errorMessage.value =
      error instanceof Error
        ? error.message
        : 'Gagal memuat halaman tugas.'
  } finally {
    loading.value = false
  }
}

onMounted(async () => {
  deadlineTimer = setInterval(() => {
    now.value = Date.now()
  }, 1000)

  await initializePage()
})

onUnmounted(() => {
  initialized = false
  latestRequest++

  if (deadlineTimer !== undefined) {
    clearInterval(deadlineTimer)
  }

  if (searchDebounce) {
    clearTimeout(searchDebounce)
  }
})
</script>

<template>
  <AppShell>
    <div class="space-y-6">

      <!-- Header Halaman -->
      <div
        class="flex flex-col justify-between gap-4 sm:flex-row sm:items-center"
      >
        <div>
          <h1 class="text-2xl font-bold tracking-tight sm:text-3xl">
            Daftar Tugas
          </h1>

          <p class="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Kelola tenggat, prioritas, dan status penyelesaian tugas kuliahmu.
          </p>
        </div>

        <button
          type="button"
          class="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1E4D3B] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#163B2D] dark:bg-emerald-700 dark:hover:bg-emerald-600"
          @click="openCreateModal"
        >
          <Plus class="h-4 w-4" />
          <span>Tambah Tugas</span>
        </button>
      </div>

      <!-- Notifikasi Berhasil -->
      <div
        v-if="successMessage"
        role="status"
        class="rounded-xl border border-[#1E4D3B]/30 bg-[#1E4D3B]/10 px-4 py-3 text-xs font-semibold text-[#1E4D3B] dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
      >
        {{ successMessage }}
      </div>

      <!-- Notifikasi Error -->
      <div
        v-if="errorMessage"
        role="alert"
        class="rounded-xl border border-[#B84A27]/35 bg-[#B84A27]/10 px-4 py-3 text-xs font-medium text-[#B84A27] dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
      >
        <p>{{ errorMessage }}</p>

        <button
          type="button"
          :disabled="loading"
          class="mt-2 rounded-md border border-current px-3 py-1.5 font-semibold disabled:opacity-50"
          @click="initializePage"
        >
          Coba Lagi
        </button>
      </div>

      <!-- Panel Filter & Pencarian -->
      <section
        class="space-y-3 rounded-xl border border-stone-300/90 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-[#181A1F]"
      >
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">

          <!-- Search -->
          <div class="relative lg:col-span-2">
            <Search
              class="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-400"
            />

            <input
              v-model="searchQuery"
              type="search"
              placeholder="Cari judul atau catatan tugas..."
              class="w-full rounded-lg border border-stone-300 bg-[#FAF9F6] py-2 pr-3 pl-9 text-xs text-zinc-900 placeholder-zinc-400 outline-none transition focus:border-[#1E4D3B] focus:bg-white dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-emerald-500"
            />
          </div>

          <!-- Filter Semester -->
          <div>
            <label for="filter-semester" class="sr-only">
              Filter Semester
            </label>

            <select
              id="filter-semester"
              v-model="selectedSemester"
              class="w-full rounded-lg border border-stone-300 bg-[#FAF9F6] px-3 py-2 text-xs font-medium text-zinc-800 outline-none focus:border-[#1E4D3B] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              <option value="">Semua Semester</option>

              <option
                v-for="sem in semesters"
                :key="sem.id"
                :value="sem.id"
              >
                {{ sem.name }} {{ sem.isActive ? '(Aktif)' : '' }}
              </option>
            </select>
          </div>

          <!-- Filter Mata Kuliah -->
          <div>
            <label for="filter-course" class="sr-only">
              Filter Mata Kuliah
            </label>

            <select
              id="filter-course"
              v-model="selectedCourse"
              class="w-full rounded-lg border border-stone-300 bg-[#FAF9F6] px-3 py-2 text-xs font-medium text-zinc-800 outline-none focus:border-[#1E4D3B] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              <option value="">Semua Mata Kuliah</option>

              <option
                v-for="course in filteredCourseOptions"
                :key="course.id"
                :value="course.id"
              >
                {{ course.name }}
              </option>
            </select>
          </div>

          <!-- Urutan -->
          <div>
            <label for="filter-sort" class="sr-only">
              Urutkan tugas
            </label>

            <select
              id="filter-sort"
              v-model="sortBy"
              class="w-full rounded-lg border border-stone-300 bg-[#FAF9F6] px-3 py-2 text-xs font-medium text-zinc-800 outline-none focus:border-[#1E4D3B] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              <option value="due_at">
                Urutkan: Tenggat Terdekat
              </option>

              <option value="priority">
                Urutkan: Prioritas Tertinggi
              </option>

              <option value="created_at">
                Urutkan: Terbaru Dibuat
              </option>
            </select>
          </div>
        </div>

        <!-- Filter Status & Prioritas -->
        <div class="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div class="flex flex-wrap items-center gap-1.5">

            <button
              v-for="tab in [
                { key: 'all', label: 'Semua' },
                { key: 'todo', label: 'Belum Selesai' },
                { key: 'done', label: 'Selesai' },
              ] as const"
              :key="tab.key"
              type="button"
              class="rounded-md px-3 py-1.5 text-xs font-semibold transition"
              :class="
                selectedStatus === tab.key
                  ? 'bg-[#1E4D3B] text-white dark:bg-emerald-700'
                  : 'bg-stone-100 text-zinc-700 hover:bg-stone-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
              "
              @click="selectedStatus = tab.key"
            >
              {{ tab.label }}
            </button>
          </div>

          <div class="flex items-center gap-2">
            <label
              for="filter-priority"
              class="text-xs text-zinc-500 dark:text-zinc-400"
            >
              Prioritas:
            </label>

            <select
              id="filter-priority"
              v-model="selectedPriority"
              class="rounded-md border border-stone-300 bg-[#FAF9F6] px-2.5 py-1 text-xs font-medium text-zinc-800 outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              <option value="all">Semua</option>
              <option value="high">Tinggi</option>
              <option value="medium">Sedang</option>
              <option value="low">Rendah</option>
            </select>

            <span class="ml-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Total: {{ totalTasks }}
            </span>
          </div>
        </div>
      </section>

      <!-- Loading Skeleton -->
      <div v-if="loading" class="space-y-3">
        <div
          v-for="item in 3"
          :key="item"
          class="animate-pulse rounded-xl border border-stone-300/80 bg-white p-5 dark:border-zinc-800 dark:bg-[#181A1F]"
        >
          <div class="flex items-start gap-3">
            <div class="h-5 w-5 rounded-full bg-stone-200 dark:bg-zinc-700"></div>

            <div class="flex-1 space-y-3">
              <div class="h-4 w-1/4 rounded bg-stone-200 dark:bg-zinc-700"></div>
              <div class="h-5 w-2/3 rounded bg-stone-200 dark:bg-zinc-700"></div>
              <div class="h-3 w-1/2 rounded bg-stone-200 dark:bg-zinc-700"></div>
            </div>
          </div>
        </div>

        <p class="text-center text-xs text-zinc-500 dark:text-zinc-400">
          Memuat tugas kuliah...
        </p>
      </div>

      <!-- Empty State -->
      <div
        v-else-if="tasks.length === 0 && !errorMessage"
        class="rounded-xl border border-dashed border-stone-300 bg-white/80 p-10 text-center dark:border-zinc-700 dark:bg-[#181A1F]/70"
      >
        <p class="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
          Tidak ada tugas yang cocok dengan filter saat ini
        </p>

        <p class="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          Coba ubah filter atau klik tombol "Tambah Tugas" untuk membuat catatan baru.
        </p>

        <button
          type="button"
          class="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#1E4D3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#163B2D] dark:bg-emerald-700"
          @click="openCreateModal"
        >
          <Plus class="h-4 w-4" />
          <span>Tambah Tugas</span>
        </button>
      </div>

      <!-- Daftar Kartu Tugas -->
      <div v-else-if="tasks.length > 0" class="space-y-3">
        <article
          v-for="task in tasks"
          :key="task.id"
          class="rounded-xl border border-stone-300/90 bg-white p-4 shadow-2xs transition hover:border-stone-400 dark:border-zinc-800 dark:bg-[#181A1F] dark:hover:border-zinc-700"
          :class="task.status === 'done' ? 'opacity-75' : ''"
        >
          <div class="flex flex-wrap items-start justify-between gap-3 sm:flex-nowrap">

            <div class="flex min-w-0 flex-1 items-start gap-3">

              <!-- Checkbox Selesai -->
              <button
                type="button"
                :disabled="togglingId !== null"
                :aria-label="
                  task.status === 'done'
                    ? 'Tandai tugas belum selesai'
                    : 'Tandai tugas selesai'
                "
                class="mt-0.5 shrink-0 transition disabled:opacity-50"
                :class="
                  task.status === 'done'
                    ? 'text-[#1E4D3B] dark:text-emerald-400'
                    : 'text-zinc-400 hover:text-[#1E4D3B] dark:hover:text-emerald-400'
                "
                @click="handleToggle(task.id)"
              >
                <CheckCircle2
                  v-if="task.status === 'done'"
                  class="h-5 w-5"
                />

                <Circle v-else class="h-5 w-5" />
              </button>

              <div class="min-w-0 flex-1">

                <!-- Badge Mata Kuliah & Prioritas -->
                <div class="flex flex-wrap items-center gap-2">

                  <span
                    v-if="task.courseName"
                    class="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-[#FAF9F6] px-2 py-0.5 text-[11px] font-semibold text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                  >
                    <span
                      class="h-2 w-2 rounded-full"
                      :style="{
                        backgroundColor: task.courseColor || '#1E4D3B'
                      }"
                    />

                    {{ task.courseName }}
                  </span>

                  <span
                    class="rounded-md px-2 py-0.5 text-[11px] font-semibold"
                    :class="priorityBadgeClass(task.priority)"
                  >
                    {{ priorityLabel(task.priority) }}
                  </span>

                  <!-- Status Selesai -->
                  <span
                    v-if="task.status === 'done'"
                    class="rounded-md bg-stone-200 px-2 py-0.5 text-[11px] font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                  >
                    Selesai
                  </span>

                  <!-- Status Terlambat -->
                  <span
                    v-else-if="isTaskOverdue(task)"
                    class="rounded-md bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:bg-red-500/15 dark:text-red-300"
                  >
                    Terlambat
                  </span>

                  <!-- Status Mendekati Tenggat -->
                  <span
                    v-else-if="isTaskDueSoon(task)"
                    class="rounded-md bg-orange-100 px-2 py-0.5 text-[11px] font-semibold text-orange-700 dark:bg-orange-500/15 dark:text-orange-300"
                  >
                    Mendekati Tenggat
                  </span>

                  <!-- Repeat Rule -->
                  <span
                    v-if="task.repeatRule === 'weekly'"
                    class="inline-flex items-center gap-1 rounded-md bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                  >
                    <Repeat class="h-3 w-3" />
                    Mingguan
                  </span>
                </div>

                <!-- Judul Tugas: Clickable -->
                <h2
                  class="mt-1.5 text-base font-semibold"
                  :class="
                    task.status === 'done'
                      ? 'line-through text-zinc-500 dark:text-zinc-400'
                      : 'text-zinc-900 dark:text-zinc-100'
                  "
                >
                  <RouterLink
                    :to="{
                      name: 'task-detail',
                      params: { id: task.id },
                    }"
                    class="break-words transition hover:text-[#1E4D3B] hover:underline dark:hover:text-emerald-400"
                  >
                    {{ task.title }}
                  </RouterLink>
                </h2>

                <!-- Deskripsi -->
                <p
                  v-if="task.description"
                  class="mt-1 line-clamp-2 break-words text-xs leading-relaxed text-zinc-600 dark:text-zinc-400"
                >
                  {{ task.description }}
                </p>

                <!-- Deadline -->
                <div class="mt-2.5 flex flex-wrap items-center gap-3 text-xs">
                  <span
                    class="inline-flex items-center gap-1 font-medium"
                    :class="deadlineClass(task)"
                  >
                    <Clock class="h-3.5 w-3.5" />

                    Tenggat: {{ formatDueDate(task.dueAt) }}
                  </span>

                  <!-- Countdown -->
                  <span
                    v-if="task.status !== 'done'"
                    class="font-semibold"
                    :class="deadlineClass(task)"
                  >
                    {{ getRemainingTime(task) }}
                  </span>
                </div>
              </div>
            </div>

            <!-- Aksi Detail, Edit & Hapus -->
            <div class="ml-auto flex shrink-0 items-center gap-1">

              <!-- Detail Tugas -->
              <button
                type="button"
                aria-label="Lihat detail tugas"
                title="Lihat detail tugas"
                class="rounded-lg p-2 text-zinc-500 transition hover:bg-stone-100 hover:text-[#1E4D3B] dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-emerald-400"
                @click="openTaskDetail(task.id)"
              >
                <Eye class="h-4 w-4" />
              </button>

              <!-- Edit Tugas -->
              <button
                type="button"
                aria-label="Edit tugas"
                title="Edit tugas"
                class="rounded-lg p-2 text-zinc-500 transition hover:bg-stone-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                @click="openEditModal(task)"
              >
                <Pencil class="h-4 w-4" />
              </button>

              <!-- Hapus Tugas -->
              <button
                type="button"
                :disabled="deletingId !== null"
                aria-label="Hapus tugas"
                title="Hapus tugas"
                class="rounded-lg p-2 text-zinc-500 transition hover:bg-[#B84A27]/10 hover:text-[#B84A27] disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
                @click="handleDelete(task)"
              >
                <Trash2 class="h-4 w-4" />
              </button>
            </div>
          </div>
        </article>
      </div>

      <!-- Pagination -->
      <div
        v-if="totalPages > 1"
        class="flex items-center justify-between rounded-xl border border-stone-300/80 bg-white px-4 py-3 text-xs dark:border-zinc-800 dark:bg-[#181A1F]"
      >
        <span class="text-zinc-500 dark:text-zinc-400">
          Halaman {{ currentPage }} dari {{ totalPages }}
        </span>

        <div class="flex items-center gap-2">
          <button
            type="button"
            :disabled="currentPage <= 1 || loading"
            class="rounded-lg border border-stone-300 px-3 py-1.5 font-semibold disabled:opacity-40 dark:border-zinc-700"
            @click="previousPage"
          >
            Sebelumnya
          </button>

          <button
            type="button"
            :disabled="currentPage >= totalPages || loading"
            class="rounded-lg border border-stone-300 px-3 py-1.5 font-semibold disabled:opacity-40 dark:border-zinc-700"
            @click="nextPage"
          >
            Berikutnya
          </button>
        </div>
      </div>
    </div>

    <!-- Modal Tambah / Edit Tugas -->
    <div
      v-if="isModalOpen"
      class="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4 backdrop-blur-2xs"
      @click.self="cancelModal"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-modal-title"
        class="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-stone-300 bg-white p-6 shadow-lg dark:border-zinc-800 dark:bg-[#181A1F]"
      >
        <div class="mb-4 flex items-center justify-between">
          <h2
            id="task-modal-title"
            class="text-lg font-bold tracking-tight"
          >
            {{ editingTask ? 'Edit Tugas' : 'Tambah Tugas Baru' }}
          </h2>

          <button
            type="button"
            :disabled="saving"
            aria-label="Tutup modal"
            class="rounded-lg p-1.5 text-zinc-500 hover:bg-stone-100 disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-zinc-800"
            @click="cancelModal"
          >
            <X class="h-4 w-4" />
          </button>
        </div>

        <!-- Form Error -->
        <div
          v-if="formError"
          role="alert"
          class="mb-4 rounded-lg border border-[#B84A27]/35 bg-[#B84A27]/10 px-3.5 py-2.5 text-xs font-medium text-[#B84A27] dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
        >
          {{ formError }}
        </div>

        <form
          class="space-y-4"
          @submit.prevent="handleSaveTask"
        >

          <!-- Mata Kuliah -->
          <div>
            <label
              for="task-course"
              class="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400"
            >
              Mata Kuliah
            </label>

            <select
              id="task-course"
              v-model="formCourseId"
              required
              :disabled="saving"
              class="w-full rounded-lg border border-stone-300 bg-[#FAF9F6] px-3 py-2 text-sm text-zinc-900 outline-none focus:border-[#1E4D3B] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              <option value="" disabled>
                Pilih mata kuliah
              </option>

              <option
                v-for="c in courses"
                :key="c.id"
                :value="c.id"
              >
                {{ c.name }}
              </option>
            </select>

            <p
              v-if="courses.length === 0"
              class="mt-1 text-xs text-[#B84A27] dark:text-amber-400"
            >
              Belum ada mata kuliah. Tambahkan dulu di menu Mata Kuliah.
            </p>
          </div>

          <!-- Judul Tugas -->
          <div>
            <label
              for="task-title"
              class="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400"
            >
              Judul Tugas
            </label>

            <input
              id="task-title"
              v-model="formTitle"
              type="text"
              required
              maxlength="160"
              :disabled="saving"
              placeholder="Contoh: Laporan Praktikum Basis Data Modul 4"
              class="w-full rounded-lg border border-stone-300 bg-[#FAF9F6] px-3.5 py-2 text-sm text-zinc-900 placeholder-zinc-400 outline-none focus:border-[#1E4D3B] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            />

            <p class="mt-1 text-right text-[11px] text-zinc-500">
              {{ formTitle.length }}/160
            </p>
          </div>

          <!-- Tenggat & Prioritas -->
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                for="task-due"
                class="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400"
              >
                Tenggat Waktu (WIB)
              </label>

              <input
                id="task-due"
                v-model="formDueAtLocal"
                type="datetime-local"
                required
                :disabled="saving"
                class="w-full rounded-lg border border-stone-300 bg-[#FAF9F6] px-3 py-2 text-sm text-zinc-900 outline-none focus:border-[#1E4D3B] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div>
              <label
                for="task-priority"
                class="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400"
              >
                Prioritas
              </label>

              <select
                id="task-priority"
                v-model="formPriority"
                :disabled="saving"
                class="w-full rounded-lg border border-stone-300 bg-[#FAF9F6] px-3 py-2 text-sm text-zinc-900 outline-none focus:border-[#1E4D3B] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              >
                <option value="low">Rendah</option>
                <option value="medium">Sedang</option>
                <option value="high">Tinggi</option>
              </select>
            </div>
          </div>

          <!-- Pengulangan -->
          <div>
            <label
              for="task-repeat"
              class="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400"
            >
              Pengulangan
            </label>

            <select
              id="task-repeat"
              v-model="formRepeatRule"
              :disabled="saving"
              class="w-full rounded-lg border border-stone-300 bg-[#FAF9F6] px-3 py-2 text-sm text-zinc-900 outline-none focus:border-[#1E4D3B] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              <option value="none">
                Sekali saja
              </option>

              <option value="weekly">
                Berulang tiap minggu
              </option>
            </select>
          </div>

          <!-- Deskripsi -->
          <div>
            <label
              for="task-description"
              class="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400"
            >
              Catatan / Deskripsi (Opsional)
            </label>

            <textarea
              id="task-description"
              v-model="formDescription"
              rows="3"
              maxlength="2000"
              :disabled="saving"
              placeholder="Detail format pengumpulan, tautan materi, atau catatan revisi..."
              class="w-full rounded-lg border border-stone-300 bg-[#FAF9F6] px-3.5 py-2 text-sm text-zinc-900 placeholder-zinc-400 outline-none focus:border-[#1E4D3B] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            />

            <p class="mt-1 text-right text-[11px] text-zinc-500">
              {{ formDescription.length }}/2000
            </p>
          </div>

          <!-- Tombol Form -->
          <div class="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              :disabled="saving"
              class="rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-stone-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              @click="cancelModal"
            >
              Batal
            </button>

            <button
              type="submit"
              :disabled="saving || courses.length === 0"
              class="rounded-lg bg-[#1E4D3B] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#163B2D] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-emerald-700"
            >
              {{
                saving
                  ? 'Menyimpan...'
                  : editingTask
                    ? 'Simpan Perubahan'
                    : 'Simpan Tugas'
              }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </AppShell>
</template>
