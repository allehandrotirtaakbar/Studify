<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  CheckCircle2,
  Circle,
  Clock,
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

const filteredCourseOptions = computed(() => {
  if (!selectedSemester.value) return courses.value
  return courses.value.filter((c) => c.semesterId === selectedSemester.value)
})

const modalCourseOptions = computed(() => {
  if (!selectedSemester.value) return courses.value
  const inSemester = courses.value.filter((c) => c.semesterId === selectedSemester.value)
  return inSemester.length > 0 ? inSemester : courses.value
})

function toDatetimeLocalValue(isoString?: string): string {
  const baseDate = isoString ? new Date(isoString) : new Date(Date.now() + 24 * 60 * 60 * 1000)
  if (Number.isNaN(baseDate.getTime())) return ''
  const offsetMs = baseDate.getTimezoneOffset() * 60_000
  const localDate = new Date(baseDate.getTime() - offsetMs)
  return localDate.toISOString().slice(0, 16)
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
  }).format(date)
}

function isTaskOverdue(task: TaskItem): boolean {
  if (task.status === 'done') return false
  return new Date(task.dueAt).getTime() < Date.now()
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

  if (semRes.ok && semRes.data?.semesters) {
    semesters.value = semRes.data.semesters
    const active = semRes.data.semesters.find((s) => s.isActive)
    if (active && !selectedSemester.value) {
      selectedSemester.value = active.id
    }
  }

  if (courseRes.ok && courseRes.data?.courses) {
    courses.value = courseRes.data.courses
  }
}

async function loadTasks() {
  if (!auth.token) return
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

    const res = await apiRequest<TasksResponse>(`/api/tasks?${params.toString()}`, {
      method: 'GET',
      token: auth.token,
    })

    if (!res.ok || !res.data) {
      errorMessage.value = res.errorMessage ?? 'Gagal memuat daftar tugas.'
      return
    }

    tasks.value = res.data.tasks
    totalTasks.value = res.data.pagination.total
    totalPages.value = res.data.pagination.totalPages
  } catch {
    errorMessage.value = 'Tidak dapat terhubung ke server.'
  } finally {
    loading.value = false
  }
}

function openCreateModal() {
  editingTask.value = null
  formError.value = null
  formTitle.value = ''
  formDescription.value = ''
  formDueAtLocal.value = toDatetimeLocalValue()
  formPriority.value = 'medium'
  formRepeatRule.value = 'none'

  const preferredCourse =
    (selectedCourse.value && courses.value.some((c) => c.id === selectedCourse.value)
      ? selectedCourse.value
      : modalCourseOptions.value[0]?.id) || ''
  formCourseId.value = preferredCourse
  isModalOpen.value = true
}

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

function closeModal() {
  isModalOpen.value = false
  editingTask.value = null
  formError.value = null
}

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

  const parsedDueDate = new Date(formDueAtLocal.value)
  if (!formDueAtLocal.value || Number.isNaN(parsedDueDate.getTime())) {
    formError.value = 'Tanggal dan waktu tenggat tidak valid.'
    return
  }

  saving.value = true
  try {
    const payload = {
      courseId: formCourseId.value,
      title: formTitle.value.trim(),
      description: formDescription.value.trim() ? formDescription.value.trim() : null,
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
        formError.value = res.errorMessage ?? 'Gagal memperbarui tugas.'
        return
      }
      successMessage.value = 'Perubahan tugas berhasil disimpan.'
    } else {
      const res = await apiRequest<{ task: TaskItem }>('/api/tasks', {
        method: 'POST',
        token: auth.token,
        body: payload,
      })

      if (!res.ok) {
        formError.value = res.errorMessage ?? 'Gagal menambahkan tugas.'
        return
      }
      successMessage.value = 'Tugas baru berhasil ditambahkan.'
    }

    closeModal()
    await loadTasks()
  } catch {
    formError.value = 'Tidak dapat terhubung ke server.'
  } finally {
    saving.value = false
  }
}

async function handleToggle(taskId: string) {
  if (!auth.token || togglingId.value) return
  togglingId.value = taskId
  successMessage.value = null
  try {
    const res = await apiRequest(`/api/tasks/${encodeURIComponent(taskId)}/toggle`, {
      method: 'POST',
      token: auth.token,
    })
    if (res.ok) {
      await loadTasks()
    }
  } finally {
    togglingId.value = null
  }
}

async function handleDelete(task: TaskItem) {
  if (!auth.token || deletingId.value) return
  const confirmed = window.confirm(`Hapus tugas "${task.title}"?`)
  if (!confirmed) return

  deletingId.value = task.id
  successMessage.value = null
  try {
    const res = await apiRequest(`/api/tasks/${encodeURIComponent(task.id)}`, {
      method: 'DELETE',
      token: auth.token,
    })
    if (res.ok) {
      successMessage.value = 'Tugas berhasil dihapus.'
      await loadTasks()
    } else {
      errorMessage.value = res.errorMessage ?? 'Gagal menghapus tugas.'
    }
  } finally {
    deletingId.value = null
  }
}

watch(selectedSemester, () => {
  if (
    selectedCourse.value &&
    !filteredCourseOptions.value.some((c) => c.id === selectedCourse.value)
  ) {
    selectedCourse.value = ''
  }
  currentPage.value = 1
  if (auth.token) {
    void loadTasks()
  }
})

watch([selectedCourse, selectedStatus, selectedPriority, sortBy], () => {
  currentPage.value = 1
  if (auth.token) {
    void loadTasks()
  }
})

let searchDebounce: ReturnType<typeof setTimeout> | null = null
watch(searchQuery, () => {
  if (searchDebounce) clearTimeout(searchDebounce)
  searchDebounce = setTimeout(() => {
    currentPage.value = 1
    if (auth.token) {
      void loadTasks()
    }
  }, 250)
})

onMounted(async () => {
  if (!auth.user && auth.token) {
    await auth.fetchMe()
  }
  await loadMeta()
  await loadTasks()
})
</script>

<template>
  <AppShell>
    <div class="space-y-6">
      <!-- Header Halaman -->
      <div class="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 class="text-2xl font-bold tracking-tight sm:text-3xl">Daftar Tugas</h1>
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

      <!-- Notifikasi -->
      <div
        v-if="successMessage"
        role="status"
        class="rounded-xl border border-[#1E4D3B]/30 bg-[#1E4D3B]/10 px-4 py-3 text-xs font-semibold text-[#1E4D3B] dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
      >
        {{ successMessage }}
      </div>

      <div
        v-if="errorMessage"
        role="alert"
        class="rounded-xl border border-[#B84A27]/35 bg-[#B84A27]/10 px-4 py-3 text-xs font-medium text-[#B84A27] dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
      >
        {{ errorMessage }}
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

          <!-- Semester -->
          <div>
            <label for="filter-semester" class="sr-only">Filter Semester</label>
            <select
              id="filter-semester"
              v-model="selectedSemester"
              class="w-full rounded-lg border border-stone-300 bg-[#FAF9F6] px-3 py-2 text-xs font-medium text-zinc-800 outline-none focus:border-[#1E4D3B] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              <option value="">Semua Semester</option>
              <option v-for="sem in semesters" :key="sem.id" :value="sem.id">
                {{ sem.name }} {{ sem.isActive ? '(Aktif)' : '' }}
              </option>
            </select>
          </div>

          <!-- Mata Kuliah -->
          <div>
            <label for="filter-course" class="sr-only">Filter Mata Kuliah</label>
            <select
              id="filter-course"
              v-model="selectedCourse"
              class="w-full rounded-lg border border-stone-300 bg-[#FAF9F6] px-3 py-2 text-xs font-medium text-zinc-800 outline-none focus:border-[#1E4D3B] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              <option value="">Semua Mata Kuliah</option>
              <option v-for="course in filteredCourseOptions" :key="course.id" :value="course.id">
                {{ course.name }}
              </option>
            </select>
          </div>

          <!-- Urutan -->
          <div>
            <label for="filter-sort" class="sr-only">Urutkan tugas</label>
            <select
              id="filter-sort"
              v-model="sortBy"
              class="w-full rounded-lg border border-stone-300 bg-[#FAF9F6] px-3 py-2 text-xs font-medium text-zinc-800 outline-none focus:border-[#1E4D3B] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              <option value="due_at">Urutkan: Tenggat Terdekat</option>
              <option value="priority">Urutkan: Prioritas Tertinggi</option>
              <option value="created_at">Urutkan: Terbaru Dibuat</option>
            </select>
          </div>
        </div>

        <!-- Baris Filter Status & Prioritas -->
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
            <label for="filter-priority" class="text-xs text-zinc-500 dark:text-zinc-400">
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

      <!-- Daftar Kartu Tugas -->
      <div
        v-if="loading"
        class="rounded-xl border border-stone-300/80 bg-white p-8 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-[#181A1F] dark:text-zinc-400"
      >
        Memuat tugas kuliah...
      </div>

      <div
        v-else-if="tasks.length === 0"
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

      <div v-else class="space-y-3">
        <article
          v-for="task in tasks"
          :key="task.id"
          class="rounded-xl border border-stone-300/90 bg-white p-4 shadow-2xs transition hover:border-stone-400 dark:border-zinc-800 dark:bg-[#181A1F] dark:hover:border-zinc-700"
          :class="task.status === 'done' ? 'opacity-75' : ''"
        >
          <div class="flex items-start justify-between gap-3">
            <div class="flex min-w-0 items-start gap-3">
              <button
                type="button"
                :disabled="togglingId === task.id"
                :aria-label="
                  task.status === 'done'
                    ? 'Tandai tugas belum selesai'
                    : 'Tandai tugas selesai'
                "
                class="mt-0.5 shrink-0 transition"
                :class="
                  task.status === 'done'
                    ? 'text-[#1E4D3B] dark:text-emerald-400'
                    : 'text-zinc-400 hover:text-[#1E4D3B] dark:hover:text-emerald-400'
                "
                @click="handleToggle(task.id)"
              >
                <CheckCircle2 v-if="task.status === 'done'" class="h-5 w-5" />
                <Circle v-else class="h-5 w-5" />
              </button>

              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                  <span
                    v-if="task.courseName"
                    class="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-[#FAF9F6] px-2 py-0.5 text-[11px] font-semibold text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                  >
                    <span
                      class="h-2 w-2 rounded-full"
                      :style="{ backgroundColor: task.courseColor || '#1E4D3B' }"
                    />
                    {{ task.courseName }}
                  </span>

                  <span
                    class="rounded-md px-2 py-0.5 text-[11px] font-semibold"
                    :class="priorityBadgeClass(task.priority)"
                  >
                    {{ priorityLabel(task.priority) }}
                  </span>

                  <span
                    v-if="task.repeatRule === 'weekly'"
                    class="inline-flex items-center gap-1 rounded-md bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                  >
                    <Repeat class="h-3 w-3" />
                    Mingguan
                  </span>
                </div>

                <h2
                  class="mt-1.5 text-base font-semibold text-zinc-900 dark:text-zinc-100"
                  :class="task.status === 'done' ? 'line-through text-zinc-500 dark:text-zinc-400' : ''"
                >
                  {{ task.title }}
                </h2>

                <p
                  v-if="task.description"
                  class="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400"
                >
                  {{ task.description }}
                </p>

                <div class="mt-2.5 flex flex-wrap items-center gap-3 text-xs">
                  <span
                    class="inline-flex items-center gap-1 font-medium"
                    :class="
                      isTaskOverdue(task)
                        ? 'text-[#B84A27] dark:text-rose-400'
                        : 'text-zinc-500 dark:text-zinc-400'
                    "
                  >
                    <Clock class="h-3.5 w-3.5" />
                    Tenggat: {{ formatDueDate(task.dueAt) }}
                    <template v-if="isTaskOverdue(task)">· Terlambat</template>
                  </span>
                </div>
              </div>
            </div>

            <!-- Aksi Edit & Hapus -->
            <div class="flex shrink-0 items-center gap-1">
              <button
                type="button"
                aria-label="Edit tugas"
                class="rounded-lg p-2 text-zinc-500 transition hover:bg-stone-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                @click="openEditModal(task)"
              >
                <Pencil class="h-4 w-4" />
              </button>

              <button
                type="button"
                :disabled="deletingId === task.id"
                aria-label="Hapus tugas"
                class="rounded-lg p-2 text-zinc-500 transition hover:bg-[#B84A27]/10 hover:text-[#B84A27] dark:text-zinc-400 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
                @click="handleDelete(task)"
              >
                <Trash2 class="h-4 w-4" />
              </button>
            </div>
          </div>
        </article>
      </div>

      <!-- Paginasi Sederhana -->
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
            :disabled="currentPage <= 1"
            class="rounded-lg border border-stone-300 px-3 py-1.5 font-semibold disabled:opacity-40 dark:border-zinc-700"
            @click="currentPage--; void loadTasks()"
          >
            Sebelumnya
          </button>
          <button
            type="button"
            :disabled="currentPage >= totalPages"
            class="rounded-lg border border-stone-300 px-3 py-1.5 font-semibold disabled:opacity-40 dark:border-zinc-700"
            @click="currentPage++; void loadTasks()"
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
      @click.self="closeModal"
    >
      <div
        class="w-full max-w-lg rounded-xl border border-stone-300 bg-white p-6 shadow-lg dark:border-zinc-800 dark:bg-[#181A1F]"
      >
        <div class="mb-4 flex items-center justify-between">
          <h2 class="text-lg font-bold tracking-tight">
            {{ editingTask ? 'Edit Tugas' : 'Tambah Tugas Baru' }}
          </h2>
          <button
            type="button"
            aria-label="Tutup modal"
            class="rounded-lg p-1.5 text-zinc-500 hover:bg-stone-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            @click="closeModal"
          >
            <X class="h-4 w-4" />
          </button>
        </div>

        <div
          v-if="formError"
          role="alert"
          class="mb-4 rounded-lg border border-[#B84A27]/35 bg-[#B84A27]/10 px-3.5 py-2.5 text-xs font-medium text-[#B84A27] dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
        >
          {{ formError }}
        </div>

        <form class="space-y-4" @submit.prevent="handleSaveTask">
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
              class="w-full rounded-lg border border-stone-300 bg-[#FAF9F6] px-3 py-2 text-sm text-zinc-900 outline-none focus:border-[#1E4D3B] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              <option value="" disabled>Pilih mata kuliah</option>
              <option v-for="c in courses" :key="c.id" :value="c.id">
                {{ c.name }}
              </option>
            </select>
            <p v-if="courses.length === 0" class="mt-1 text-xs text-[#B84A27] dark:text-amber-400">
              Belum ada mata kuliah. Tambahkan dulu di menu Mata Kuliah.
            </p>
          </div>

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
              placeholder="Contoh: Laporan Praktikum Basis Data Modul 4"
              class="w-full rounded-lg border border-stone-300 bg-[#FAF9F6] px-3.5 py-2 text-sm text-zinc-900 placeholder-zinc-400 outline-none focus:border-[#1E4D3B] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </div>

          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                for="task-due"
                class="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400"
              >
                Tenggat Waktu
              </label>
              <input
                id="task-due"
                v-model="formDueAtLocal"
                type="datetime-local"
                required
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
                class="w-full rounded-lg border border-stone-300 bg-[#FAF9F6] px-3 py-2 text-sm text-zinc-900 outline-none focus:border-[#1E4D3B] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              >
                <option value="low">Rendah</option>
                <option value="medium">Sedang</option>
                <option value="high">Tinggi</option>
              </select>
            </div>
          </div>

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
              class="w-full rounded-lg border border-stone-300 bg-[#FAF9F6] px-3 py-2 text-sm text-zinc-900 outline-none focus:border-[#1E4D3B] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              <option value="none">Sekali saja</option>
              <option value="weekly">Berulang tiap minggu</option>
            </select>
          </div>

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
              placeholder="Detail format pengumpulan, tautan materi, atau catatan revisi..."
              class="w-full rounded-lg border border-stone-300 bg-[#FAF9F6] px-3.5 py-2 text-sm text-zinc-900 placeholder-zinc-400 outline-none focus:border-[#1E4D3B] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </div>

          <div class="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              class="rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-stone-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              @click="closeModal"
            >
              Batal
            </button>
            <button
              type="submit"
              :disabled="saving || courses.length === 0"
              class="rounded-lg bg-[#1E4D3B] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#163B2D] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-emerald-700 dark:hover:bg-emerald-600"
            >
              {{ saving ? 'Menyimpan...' : editingTask ? 'Simpan Perubahan' : 'Simpan Tugas' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </AppShell>
</template>