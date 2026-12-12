<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  BookOpen,
  CheckCircle2,
  FolderPlus,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-vue-next'
import AppShell from '../components/AppShell.vue'
import { apiRequest } from '../api/client'
import { useAuthStore } from '../stores/auth'

interface SemesterItem {
  id: string
  userId: string
  name: string
  isActive: boolean
  createdAt: string
}

interface CourseItem {
  id: string
  userId: string
  semesterId: string
  name: string
  lecturer: string | null
  color: string
}

const PRESET_COLORS = [
  '#1E4D3B', // Forest Green
  '#B84A27', // Terracotta
  '#2563EB', // Royal Blue
  '#7C3AED', // Violet
  '#D97706', // Amber
  '#0F766E', // Teal
]

const auth = useAuthStore()

const semesters = ref<SemesterItem[]>([])
const courses = ref<CourseItem[]>([])
const selectedSemesterId = ref<string>('')

const loading = ref(true)
const errorMessage = ref<string | null>(null)
const successMessage = ref<string | null>(null)

// Semester form state
const newSemesterName = ref('')
const creatingSemester = ref(false)
const activatingSemesterId = ref<string | null>(null)
const editingSemester = ref<SemesterItem | null>(null)
const editSemesterName = ref('')
const semesterFormError = ref<string | null>(null)
const savingSemester = ref(false)
const deletingSemesterId = ref<string | null>(null)

// Course modal state
const isCourseModalOpen = ref(false)
const editingCourse = ref<CourseItem | null>(null)
const courseSemesterId = ref('')
const courseName = ref('')
const courseLecturer = ref('')
const courseColor = ref('#1E4D3B')
const savingCourse = ref(false)
const deletingCourseId = ref<string | null>(null)
const courseFormError = ref<string | null>(null)

const semesterNameMap = computed(() => {
  const map = new Map<string, string>()
  for (const sem of semesters.value) {
    map.set(sem.id, sem.name)
  }
  return map
})

const filteredCourses = computed(() => {
  if (!selectedSemesterId.value) return courses.value
  return courses.value.filter((c) => c.semesterId === selectedSemesterId.value)
})

async function loadSemesters() {
  if (!auth.token) return
  const res = await apiRequest<{ semesters: SemesterItem[] }>('/api/semesters', {
    method: 'GET',
    token: auth.token,
  })
  if (res.ok && res.data?.semesters) {
    semesters.value = res.data.semesters
    if (!res.data.semesters.some((sem) => sem.id === selectedSemesterId.value)) {
      selectedSemesterId.value = ''
      const active = res.data.semesters.find((s) => s.isActive)
      if (active) {
        selectedSemesterId.value = active.id
      }
    }
  }
}

async function loadCourses() {
  if (!auth.token) return
  const res = await apiRequest<{ courses: CourseItem[] }>('/api/courses', {
    method: 'GET',
    token: auth.token,
  })
  if (res.ok && res.data?.courses) {
    courses.value = res.data.courses
  }
}

async function refreshAll() {
  if (!auth.token) return
  loading.value = true
  errorMessage.value = null
  try {
    await Promise.all([loadSemesters(), loadCourses()])
  } catch {
    errorMessage.value = 'Tidak dapat terhubung ke server.'
  } finally {
    loading.value = false
  }
}

async function handleCreateSemester() {
  if (!auth.token || creatingSemester.value) return
  errorMessage.value = null
  successMessage.value = null

  const trimmed = newSemesterName.value.trim()
  if (!trimmed) {
    errorMessage.value = 'Nama semester wajib diisi.'
    return
  }

  creatingSemester.value = true
  try {
    const res = await apiRequest<{ semester: SemesterItem }>('/api/semesters', {
      method: 'POST',
      token: auth.token,
      body: { name: trimmed },
    })

    if (!res.ok || !res.data?.semester) {
      errorMessage.value = res.errorMessage ?? 'Gagal membuat semester baru.'
      return
    }

    newSemesterName.value = ''
    successMessage.value = `Semester "${res.data.semester.name}" berhasil dibuat.`
    await loadSemesters()
    selectedSemesterId.value = res.data.semester.id
  } catch {
    errorMessage.value = 'Tidak dapat terhubung ke server.'
  } finally {
    creatingSemester.value = false
  }
}

async function handleActivateSemester(semesterId: string) {
  if (!auth.token || activatingSemesterId.value) return
  activatingSemesterId.value = semesterId
  errorMessage.value = null
  successMessage.value = null

  try {
    const res = await apiRequest<{ semester: SemesterItem }>(
      `/api/semesters/${encodeURIComponent(semesterId)}`,
      {
        method: 'PATCH',
        token: auth.token,
        body: { isActive: true },
      }
    )

    if (!res.ok) {
      errorMessage.value = res.errorMessage ?? 'Gagal mengaktifkan semester.'
      return
    }

    successMessage.value = 'Semester aktif berhasil diperbarui.'
    await loadSemesters()
  } catch {
    errorMessage.value = 'Tidak dapat terhubung ke server.'
  } finally {
    activatingSemesterId.value = null
  }
}

function openEditSemesterModal(semester: SemesterItem) {
  editingSemester.value = semester
  editSemesterName.value = semester.name
  semesterFormError.value = null
}

function closeSemesterModal() {
  if (savingSemester.value) return
  editingSemester.value = null
  semesterFormError.value = null
}

async function handleEditSemester() {
  if (!auth.token || !editingSemester.value || savingSemester.value) return
  const name = editSemesterName.value.trim()
  semesterFormError.value = null
  if (!name || name.length > 80) {
    semesterFormError.value = 'Nama semester wajib diisi, maksimal 80 karakter.'
    return
  }
  savingSemester.value = true
  errorMessage.value = null
  successMessage.value = null
  try {
    const res = await apiRequest<{ semester: SemesterItem }>(
      `/api/semesters/${encodeURIComponent(editingSemester.value.id)}`,
      { method: 'PATCH', token: auth.token, body: { name } }
    )
    if (!res.ok || !res.data?.semester) {
      semesterFormError.value = res.errorMessage ?? 'Gagal memperbarui semester.'
      return
    }
    semesters.value = semesters.value.map((sem) =>
      sem.id === res.data!.semester.id ? res.data!.semester : sem
    )
    editingSemester.value = null
    successMessage.value = 'Semester berhasil diperbarui.'
  } catch {
    semesterFormError.value = 'Tidak dapat terhubung ke server.'
  } finally {
    savingSemester.value = false
  }
}

async function handleDeleteSemester(semester: SemesterItem) {
  if (!auth.token || deletingSemesterId.value) return
  if (!window.confirm(`Hapus semester "${semester.name}"? Semua mata kuliah dan tugas terkait akan ikut terhapus.`)) return
  deletingSemesterId.value = semester.id
  errorMessage.value = null
  successMessage.value = null
  try {
    const res = await apiRequest<{ deleted: boolean; id: string }>(
      `/api/semesters/${encodeURIComponent(semester.id)}`,
      { method: 'DELETE', token: auth.token }
    )
    if (!res.ok) {
      errorMessage.value = res.errorMessage ?? 'Gagal menghapus semester.'
      return
    }
    semesters.value = semesters.value.filter((sem) => sem.id !== semester.id)
    courses.value = courses.value.filter((course) => course.semesterId !== semester.id)
    if (selectedSemesterId.value === semester.id) {
      selectedSemesterId.value = semesters.value.find((sem) => sem.isActive)?.id ?? ''
    }
    successMessage.value = 'Semester berhasil dihapus.'
    await refreshAll()
  } catch {
    errorMessage.value = 'Tidak dapat terhubung ke server.'
  } finally {
    deletingSemesterId.value = null
  }
}

function openCreateCourseModal() {
  editingCourse.value = null
  courseFormError.value = null
  courseName.value = ''
  courseLecturer.value = ''
  courseColor.value = '#1E4D3B'

  const activeSem = semesters.value.find((s) => s.isActive)
  courseSemesterId.value =
    selectedSemesterId.value || activeSem?.id || semesters.value[0]?.id || ''
  isCourseModalOpen.value = true
}

function openEditCourseModal(course: CourseItem) {
  editingCourse.value = course
  courseFormError.value = null
  courseSemesterId.value = course.semesterId
  courseName.value = course.name
  courseLecturer.value = course.lecturer ?? ''
  courseColor.value = course.color
  isCourseModalOpen.value = true
}

function closeCourseModal() {
  isCourseModalOpen.value = false
  editingCourse.value = null
  courseFormError.value = null
}

async function handleSaveCourse() {
  if (!auth.token || savingCourse.value) return
  courseFormError.value = null
  successMessage.value = null

  if (!courseName.value.trim()) {
    courseFormError.value = 'Nama mata kuliah wajib diisi.'
    return
  }

  const normalizedColor = courseColor.value.trim().toUpperCase()
  if (!/^#[0-9A-F]{6}$/.test(normalizedColor)) {
    courseFormError.value = 'Format warna harus HEX 6 digit, contoh: #1E4D3B.'
    return
  }

  savingCourse.value = true
  try {
    if (editingCourse.value) {
      const res = await apiRequest<{ course: CourseItem }>(
        `/api/courses/${encodeURIComponent(editingCourse.value.id)}`,
        {
          method: 'PATCH',
          token: auth.token,
          body: {
            name: courseName.value.trim(),
            lecturer: courseLecturer.value.trim() ? courseLecturer.value.trim() : null,
            color: normalizedColor,
          },
        }
      )

      if (!res.ok) {
        courseFormError.value = res.errorMessage ?? 'Gagal memperbarui mata kuliah.'
        return
      }
      successMessage.value = 'Mata kuliah berhasil diperbarui.'
    } else {
      if (!courseSemesterId.value) {
        courseFormError.value = 'Pilih semester terlebih dahulu.'
        return
      }

      const res = await apiRequest<{ course: CourseItem }>('/api/courses', {
        method: 'POST',
        token: auth.token,
        body: {
          semesterId: courseSemesterId.value,
          name: courseName.value.trim(),
          lecturer: courseLecturer.value.trim() ? courseLecturer.value.trim() : null,
          color: normalizedColor,
        },
      })

      if (!res.ok) {
        courseFormError.value = res.errorMessage ?? 'Gagal menambahkan mata kuliah.'
        return
      }
      successMessage.value = 'Mata kuliah baru berhasil ditambahkan.'
    }

    closeCourseModal()
    await loadCourses()
  } catch {
    courseFormError.value = 'Tidak dapat terhubung ke server.'
  } finally {
    savingCourse.value = false
  }
}

async function handleDeleteCourse(course: CourseItem) {
  if (!auth.token || deletingCourseId.value) return
  const confirmed = window.confirm(
    `Hapus mata kuliah "${course.name}"? Semua tugas di bawah mata kuliah ini juga akan terhapus.`
  )
  if (!confirmed) return

  deletingCourseId.value = course.id
  errorMessage.value = null
  successMessage.value = null

  try {
    const res = await apiRequest(`/api/courses/${encodeURIComponent(course.id)}`, {
      method: 'DELETE',
      token: auth.token,
    })

    if (!res.ok) {
      errorMessage.value = res.errorMessage ?? 'Gagal menghapus mata kuliah.'
      return
    }

    successMessage.value = 'Mata kuliah berhasil dihapus.'
    await loadCourses()
  } catch {
    errorMessage.value = 'Tidak dapat terhubung ke server.'
  } finally {
    deletingCourseId.value = null
  }
}

watch(selectedSemesterId, () => {
  // Filter berjalan reaktif lewat computed filteredCourses
})

onMounted(async () => {
  if (!auth.user && auth.token) {
    await auth.fetchMe()
  }
  await refreshAll()
})
</script>

<template>
  <AppShell>
    <div class="space-y-6">
      <!-- Header -->
      <div class="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 class="text-2xl font-bold tracking-tight sm:text-3xl">Semester & Mata Kuliah</h1>
          <p class="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Atur semester aktif serta daftar mata kuliah beserta warna labelnya.
          </p>
        </div>

        <button
          type="button"
          :disabled="semesters.length === 0"
          class="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1E4D3B] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#163B2D] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-emerald-700 dark:hover:bg-emerald-600"
          @click="openCreateCourseModal"
        >
          <Plus class="h-4 w-4" />
          <span>Tambah Mata Kuliah</span>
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

      <!-- Bagian Semester -->
      <section
        class="space-y-4 rounded-xl border border-stone-300/90 bg-white p-5 shadow-2xs dark:border-zinc-800 dark:bg-[#181A1F]"
      >
        <div class="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div class="flex items-center gap-2">
            <FolderPlus class="h-4 w-4 text-[#1E4D3B] dark:text-emerald-400" />
            <h2 class="text-base font-bold tracking-tight">Daftar Semester</h2>
          </div>

          <form class="flex w-full gap-2 sm:w-auto" @submit.prevent="handleCreateSemester">
            <input
              v-model="newSemesterName"
              type="text"
              placeholder="Nama semester, mis. Ganjil 2026/2027"
              class="w-full rounded-lg border border-stone-300 bg-[#FAF9F6] px-3 py-2 text-xs text-zinc-900 placeholder-zinc-400 outline-none focus:border-[#1E4D3B] sm:w-64 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            />
            <button
              type="submit"
              :disabled="creatingSemester"
              class="shrink-0 rounded-lg bg-[#1E4D3B] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#163B2D] disabled:opacity-60 dark:bg-emerald-700"
            >
              {{ creatingSemester ? 'Menyimpan...' : 'Buat Semester' }}
            </button>
          </form>
        </div>

        <div v-if="loading" class="py-4 text-xs text-zinc-500 dark:text-zinc-400">
          Memuat semester...
        </div>

        <div
          v-else-if="semesters.length === 0"
          class="rounded-lg border border-dashed border-stone-300 p-4 text-xs text-zinc-500 dark:border-zinc-700 dark:text-zinc-400"
        >
          Belum ada semester. Buat semester pertama kamu di form di atas untuk mulai menambah mata kuliah.
        </div>

        <div v-else class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div
            v-for="sem in semesters"
            :key="sem.id"
            class="flex items-center justify-between gap-2 rounded-lg border p-3.5 transition"
            :class="
              sem.isActive
                ? 'border-[#1E4D3B] bg-[#1E4D3B]/5 dark:border-emerald-500/60 dark:bg-emerald-500/10'
                : 'border-stone-200 bg-[#FAF9F6] dark:border-zinc-800 dark:bg-zinc-900/70'
            "
          >
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <p class="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {{ sem.name }}
                </p>
                <span
                  v-if="sem.isActive"
                  class="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#1E4D3B] px-2 py-0.5 text-[10px] font-semibold text-white dark:bg-emerald-600"
                >
                  <CheckCircle2 class="h-3 w-3" />
                  Aktif
                </span>
              </div>
            </div>

            <div class="flex shrink-0 flex-wrap items-center justify-end gap-1">
            <button
              v-if="!sem.isActive"
              type="button"
              :disabled="!!activatingSemesterId || !!deletingSemesterId"
              class="shrink-0 rounded-md border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 transition hover:border-[#1E4D3B] hover:text-[#1E4D3B] disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
              @click="handleActivateSemester(sem.id)"
            >
              {{ activatingSemesterId === sem.id ? '...' : 'Aktifkan' }}
            </button>
            <button type="button" aria-label="Edit semester" title="Edit semester"
              :disabled="!!deletingSemesterId || !!activatingSemesterId"
              class="rounded-md p-1.5 text-zinc-500 hover:bg-stone-100 dark:hover:bg-zinc-800 disabled:opacity-50"
              @click="openEditSemesterModal(sem)">
              <Pencil class="h-3.5 w-3.5" />
            </button>
            <button type="button" aria-label="Hapus semester" title="Hapus semester"
              :disabled="!!deletingSemesterId || !!activatingSemesterId"
              class="rounded-md p-1.5 text-zinc-500 hover:bg-[#B84A27]/10 hover:text-[#B84A27] dark:hover:text-rose-400 disabled:opacity-50"
              @click="handleDeleteSemester(sem)">
              <Trash2 class="h-3.5 w-3.5" />
            </button>
            </div>
          </div>
        </div>
      </section>

      <!-- Bagian Mata Kuliah -->
      <section class="space-y-4">
        <div class="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div class="flex items-center gap-2">
            <BookOpen class="h-4 w-4 text-[#1E4D3B] dark:text-emerald-400" />
            <h2 class="text-base font-bold tracking-tight">
              Mata Kuliah ({{ filteredCourses.length }})
            </h2>
          </div>

          <div class="flex items-center gap-2">
            <label for="course-filter-semester" class="text-xs text-zinc-500 dark:text-zinc-400">
              Filter Semester:
            </label>
            <select
              id="course-filter-semester"
              v-model="selectedSemesterId"
              class="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-800 outline-none focus:border-[#1E4D3B] dark:border-zinc-700 dark:bg-[#181A1F] dark:text-zinc-100"
            >
              <option value="">Semua Semester</option>
              <option v-for="sem in semesters" :key="sem.id" :value="sem.id">
                {{ sem.name }} {{ sem.isActive ? '(Aktif)' : '' }}
              </option>
            </select>
          </div>
        </div>

        <div
          v-if="loading"
          class="rounded-xl border border-stone-300/80 bg-white p-8 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-[#181A1F] dark:text-zinc-400"
        >
          Memuat mata kuliah...
        </div>

        <div
          v-else-if="filteredCourses.length === 0"
          class="rounded-xl border border-dashed border-stone-300 bg-white/80 p-8 text-center dark:border-zinc-700 dark:bg-[#181A1F]/70"
        >
          <p class="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            Belum ada mata kuliah pada filter ini
          </p>
          <p class="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Tambahkan mata kuliah agar kamu bisa mulai mencatat tugas-tugas kuliahmu.
          </p>
          <button
            v-if="semesters.length > 0"
            type="button"
            class="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#1E4D3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#163B2D] dark:bg-emerald-700"
            @click="openCreateCourseModal"
          >
            <Plus class="h-4 w-4" />
            <span>Tambah Mata Kuliah</span>
          </button>
        </div>

        <div v-else class="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          <article
            v-for="course in filteredCourses"
            :key="course.id"
            class="flex flex-col justify-between rounded-xl border border-stone-300/90 bg-white p-4 shadow-2xs transition hover:border-stone-400 dark:border-zinc-800 dark:bg-[#181A1F] dark:hover:border-zinc-700"
          >
            <div>
              <div class="flex items-start justify-between gap-2">
                <span
                  class="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-[#FAF9F6] px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                >
                  <span
                    class="h-2.5 w-2.5 rounded-full"
                    :style="{ backgroundColor: course.color }"
                  />
                  {{ semesterNameMap.get(course.semesterId) || 'Semester' }}
                </span>

                <div class="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Edit mata kuliah"
                    class="rounded-md p-1.5 text-zinc-500 transition hover:bg-stone-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                    @click="openEditCourseModal(course)"
                  >
                    <Pencil class="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    :disabled="deletingCourseId === course.id"
                    aria-label="Hapus mata kuliah"
                    class="rounded-md p-1.5 text-zinc-500 transition hover:bg-[#B84A27]/10 hover:text-[#B84A27] dark:text-zinc-400 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
                    @click="handleDeleteCourse(course)"
                  >
                    <Trash2 class="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <h3 class="mt-3 text-base font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
                {{ course.name }}
              </h3>

              <p class="mt-1.5 inline-flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                <UserCheck class="h-3.5 w-3.5 shrink-0" />
                <span>{{ course.lecturer || 'Dosen belum dicatat' }}</span>
              </p>
            </div>

            <div class="mt-4 flex items-center justify-between border-t border-stone-200/80 pt-2.5 text-[11px] text-zinc-400 dark:border-zinc-800">
              <span class="inline-flex items-center gap-1">
                <Sparkles class="h-3 w-3" />
                Kode warna: {{ course.color }}
              </span>
            </div>
          </article>
        </div>
      </section>
    </div>

    <!-- Modal Edit Semester -->
    <div v-if="editingSemester"
      class="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4 backdrop-blur-2xs"
      @click.self="closeSemesterModal">
      <div role="dialog" aria-modal="true" aria-labelledby="edit-semester-title"
        class="w-full max-w-md rounded-xl border border-stone-300 bg-white p-6 shadow-lg dark:border-zinc-800 dark:bg-[#181A1F]">
        <h2 id="edit-semester-title" class="mb-4 text-lg font-bold">Edit Semester</h2>
        <form class="space-y-4" @submit.prevent="handleEditSemester">
          <label for="edit-semester-name" class="block text-xs font-semibold">Nama Semester</label>
          <input id="edit-semester-name" v-model="editSemesterName" required maxlength="80"
            :disabled="savingSemester"
            class="w-full rounded-lg border border-stone-300 bg-[#FAF9F6] px-3.5 py-2 text-sm text-zinc-900 outline-none focus:border-[#1E4D3B] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100" />
          <p v-if="semesterFormError" role="alert" class="text-xs text-[#B84A27] dark:text-rose-300">{{ semesterFormError }}</p>
          <div class="flex justify-end gap-2">
            <button type="button" :disabled="savingSemester" class="rounded-lg border border-stone-300 px-4 py-2 text-xs font-semibold dark:border-zinc-700" @click="closeSemesterModal">Batal</button>
            <button type="submit" :disabled="savingSemester" class="rounded-lg bg-[#1E4D3B] px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 dark:bg-emerald-700">{{ savingSemester ? 'Menyimpan...' : 'Simpan Perubahan' }}</button>
          </div>
        </form>
      </div>
    </div>

    <!-- Modal Tambah / Edit Mata Kuliah -->
    <div
      v-if="isCourseModalOpen"
      class="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4 backdrop-blur-2xs"
      @click.self="closeCourseModal"
    >
      <div
        class="w-full max-w-md rounded-xl border border-stone-300 bg-white p-6 shadow-lg dark:border-zinc-800 dark:bg-[#181A1F]"
      >
        <div class="mb-4 flex items-center justify-between">
          <h2 class="text-lg font-bold tracking-tight">
            {{ editingCourse ? 'Edit Mata Kuliah' : 'Tambah Mata Kuliah' }}
          </h2>
          <button
            type="button"
            aria-label="Tutup modal"
            class="rounded-lg p-1.5 text-zinc-500 hover:bg-stone-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            @click="closeCourseModal"
          >
            <X class="h-4 w-4" />
          </button>
        </div>

        <div
          v-if="courseFormError"
          role="alert"
          class="mb-4 rounded-lg border border-[#B84A27]/35 bg-[#B84A27]/10 px-3.5 py-2.5 text-xs font-medium text-[#B84A27] dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
        >
          {{ courseFormError }}
        </div>

        <form class="space-y-4" @submit.prevent="handleSaveCourse">
          <div v-if="!editingCourse">
            <label
              for="course-semester"
              class="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400"
            >
              Semester
            </label>
            <select
              id="course-semester"
              v-model="courseSemesterId"
              required
              class="w-full rounded-lg border border-stone-300 bg-[#FAF9F6] px-3 py-2 text-sm text-zinc-900 outline-none focus:border-[#1E4D3B] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              <option v-for="sem in semesters" :key="sem.id" :value="sem.id">
                {{ sem.name }} {{ sem.isActive ? '(Aktif)' : '' }}
              </option>
            </select>
          </div>

          <div>
            <label
              for="course-name"
              class="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400"
            >
              Nama Mata Kuliah
            </label>
            <input
              id="course-name"
              v-model="courseName"
              type="text"
              required
              placeholder="Contoh: Pemrograman Web Lanjut"
              class="w-full rounded-lg border border-stone-300 bg-[#FAF9F6] px-3.5 py-2 text-sm text-zinc-900 placeholder-zinc-400 outline-none focus:border-[#1E4D3B] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </div>

          <div>
            <label
              for="course-lecturer"
              class="mb-1 block text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400"
            >
              Nama Dosen (Opsional)
            </label>
            <input
              id="course-lecturer"
              v-model="courseLecturer"
              type="text"
              placeholder="Contoh: Dr. Budi Santoso, M.Kom."
              class="w-full rounded-lg border border-stone-300 bg-[#FAF9F6] px-3.5 py-2 text-sm text-zinc-900 placeholder-zinc-400 outline-none focus:border-[#1E4D3B] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </div>

          <div>
            <label
              class="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-400"
            >
              Warna Label Kartu
            </label>
            <div class="flex flex-wrap items-center gap-2">
              <button
                v-for="hex in PRESET_COLORS"
                :key="hex"
                type="button"
                class="h-7 w-7 rounded-full border-2 transition"
                :class="
                  courseColor.toUpperCase() === hex
                    ? 'scale-110 border-zinc-900 dark:border-white'
                    : 'border-transparent opacity-80 hover:opacity-100'
                "
                :style="{ backgroundColor: hex }"
                @click="courseColor = hex"
              />
              <input
                v-model="courseColor"
                type="text"
                maxlength="7"
                aria-label="Kode warna HEX"
                class="w-24 rounded-lg border border-stone-300 bg-[#FAF9F6] px-2.5 py-1 text-xs font-mono uppercase text-zinc-900 outline-none focus:border-[#1E4D3B] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>
          </div>

          <div class="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              class="rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-stone-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              @click="closeCourseModal"
            >
              Batal
            </button>
            <button
              type="submit"
              :disabled="savingCourse"
              class="rounded-lg bg-[#1E4D3B] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#163B2D] disabled:opacity-60 dark:bg-emerald-700 dark:hover:bg-emerald-600"
            >
              {{ savingCourse ? 'Menyimpan...' : editingCourse ? 'Simpan Perubahan' : 'Simpan Mata Kuliah' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </AppShell>
</template>