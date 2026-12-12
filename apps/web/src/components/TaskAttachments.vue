<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue'
import { useAuthStore } from '../stores/auth'
import { apiRequest, buildUrl, parseApiError } from '../api/client'

interface Attachment {
  id: string
  fileName: string
  mimeType: string
  sizeBytes: number
}

const props = defineProps<{ taskId: string }>()
const auth = useAuthStore()

const items = ref<Attachment[]>([])
const previews = ref<Record<string, string>>({})
const loading = ref(true)
const busy = ref(false)
const progress = ref(0)
const errorMessage = ref('')

function formatSize(bytes: number) {
  return bytes < 1024 * 1024
    ? `${Math.ceil(bytes / 1024)} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

// Unduhan butuh header Authorization, jadi tidak bisa memakai <a href> / <img src> langsung
async function fetchFile(id: string) {
  const res = await fetch(buildUrl(`/api/attachments/${id}`), {
    headers: { Authorization: `Bearer ${auth.token}` },
  })
  if (!res.ok) throw new Error(await parseApiError(res, 'Gagal mengambil file.'))
  return res.blob()
}

function clearPreviews() {
  Object.values(previews.value).forEach((url) => URL.revokeObjectURL(url))
  previews.value = {}
}

async function load() {
  const id = props.taskId
  loading.value = true
  errorMessage.value = ''
  try {
    const res = await apiRequest<{ attachments: Attachment[] }>(
      `/api/tasks/${encodeURIComponent(id)}/attachments`,
      { token: auth.token }
    )
    if (id !== props.taskId) return
    if (!res.ok) throw new Error(res.errorMessage)
    items.value = res.data?.attachments ?? []
    for (const item of items.value) {
      if (!item.mimeType.startsWith('image/') || previews.value[item.id]) continue
      fetchFile(item.id)
        .then((blob) => (previews.value[item.id] = URL.createObjectURL(blob)))
        .catch(() => {})
    }
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Gagal memuat lampiran.'
  } finally {
    loading.value = false
  }
}

// XMLHttpRequest dipakai karena fetch tidak bisa melaporkan progres unggah
function send(file: File) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', buildUrl(`/api/tasks/${encodeURIComponent(props.taskId)}/attachments`))
    xhr.setRequestHeader('Authorization', `Bearer ${auth.token}`)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) progress.value = Math.round((e.loaded / e.total) * 100)
    }
    xhr.onload = () => {
      if (xhr.status === 201) return resolve()
      let message = 'Gagal mengunggah file.'
      try {
        message = JSON.parse(xhr.responseText).error.message
      } catch {
        // body bukan JSON
      }
      reject(new Error(message))
    }
    xhr.onerror = () => reject(new Error('Tidak dapat terhubung ke server.'))
    const body = new FormData()
    body.append('file', file)
    xhr.send(body)
  })
}

async function handleUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (file.size > 5 * 1024 * 1024) {
    errorMessage.value = 'Ukuran file maksimal 5 MB.'
    return
  }
  busy.value = true
  progress.value = 0
  errorMessage.value = ''
  try {
    await send(file)
    await load()
  } catch (error) {
    errorMessage.value = (error as Error).message
  } finally {
    busy.value = false
  }
}

async function download(item: Attachment) {
  errorMessage.value = ''
  try {
    const url = URL.createObjectURL(await fetchFile(item.id))
    const link = document.createElement('a')
    link.href = url
    link.download = item.fileName
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch (error) {
    errorMessage.value = (error as Error).message
  }
}

async function remove(item: Attachment) {
  if (!window.confirm(`Hapus lampiran "${item.fileName}"?`)) return
  const res = await apiRequest(`/api/attachments/${item.id}`, {
    method: 'DELETE',
    token: auth.token,
  })
  if (!res.ok) {
    errorMessage.value = res.errorMessage ?? 'Gagal menghapus lampiran.'
    return
  }
  await load()
}

watch(
  () => props.taskId,
  () => {
    clearPreviews()
    items.value = []
    load()
  },
  { immediate: true }
)
onUnmounted(clearPreviews)
</script>

<template>
  <div class="border-t border-stone-200 pt-5 dark:border-zinc-800">
    <h3 class="text-sm font-semibold">Lampiran</h3>

    <p v-if="errorMessage" class="mt-2 text-xs text-red-600 dark:text-red-400">
      {{ errorMessage }}
      <button type="button" class="underline" @click="load">Muat ulang</button>
    </p>
    <p v-if="loading && !items.length" class="mt-3 text-xs text-zinc-500">Memuat lampiran...</p>
    <p v-else-if="!items.length" class="mt-3 text-xs text-zinc-500">Belum ada lampiran.</p>

    <ul class="mt-3 space-y-2">
      <li
        v-for="item in items"
        :key="item.id"
        class="flex items-center gap-3 rounded-lg border border-stone-300 p-3 dark:border-zinc-700"
      >
        <img
          v-if="previews[item.id]"
          :src="previews[item.id]"
          :alt="item.fileName"
          class="h-12 w-12 rounded object-cover"
        />
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-medium">{{ item.fileName }}</p>
          <p class="text-xs text-zinc-500">{{ formatSize(item.sizeBytes) }}</p>
        </div>
        <button type="button" class="text-xs font-semibold" @click="download(item)">Unduh</button>
        <button type="button" class="text-xs font-semibold text-red-600" @click="remove(item)">
          Hapus
        </button>
      </li>
    </ul>

    <label
      class="mt-3 block cursor-pointer rounded-lg border border-dashed border-stone-300 p-4 text-center text-sm dark:border-zinc-700"
    >
      {{ busy ? `Mengunggah... ${progress}%` : '+ Tambah lampiran (maks. 5 MB)' }}
      <input
        type="file"
        class="sr-only"
        accept=".jpg,.jpeg,.png,.webp,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx"
        :disabled="busy"
        @change="handleUpload"
      />
    </label>
  </div>
</template>
