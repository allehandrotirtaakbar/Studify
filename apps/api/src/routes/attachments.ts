import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { and, asc, eq } from 'drizzle-orm'
import { createDb } from '../db'
import { attachments, tasks } from '../db/schema'
import { jsonError } from '../lib/validation'
import { requireAuth, type AuthBindings, type AuthVariables } from '../middleware/auth'

type Env = {
  Bindings: AuthBindings & { DB: D1Database; BUCKET: R2Bucket }
  Variables: AuthVariables
}

const MAX_SIZE = 5 * 1024 * 1024
const OFFICE = 'application/vnd.openxmlformats-officedocument.'
// Tipe ditentukan dari ekstensi, bukan dari klaim browser
const TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: OFFICE + 'wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: OFFICE + 'spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: OFFICE + 'presentationml.presentation',
}

function serialize(row: typeof attachments.$inferSelect) {
  const { r2Key, userId, ...publicFields } = row
  return publicFields
}

// Mengembalikan response error kalau tugas tidak ada / bukan milik user
async function checkTask(c: Context<Env>, taskId: string) {
  const [task] = await createDb(c.env.DB)
    .select({ userId: tasks.userId })
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1)
  if (!task) return jsonError(c, 404, 'TASK_NOT_FOUND', 'Tugas tidak ditemukan')
  if (task.userId !== c.get('userId')) {
    return jsonError(c, 403, 'FORBIDDEN', 'Anda tidak berhak mengakses tugas ini')
  }
  return null
}

async function findOwned(c: Context<Env>, id: string) {
  const [row] = await createDb(c.env.DB)
    .select()
    .from(attachments)
    .where(eq(attachments.id, id))
    .limit(1)
  if (!row) {
    return { error: jsonError(c, 404, 'ATTACHMENT_NOT_FOUND', 'Lampiran tidak ditemukan') }
  }
  if (row.userId !== c.get('userId')) {
    return { error: jsonError(c, 403, 'FORBIDDEN', 'Anda tidak berhak mengakses lampiran ini') }
  }
  return { row }
}

// Dipasang di /api/tasks
export const taskAttachmentRoutes = new Hono<Env>()

taskAttachmentRoutes.get('/:id/attachments', requireAuth, async (c) => {
  const taskId = c.req.param('id')
  const denied = await checkTask(c, taskId)
  if (denied) return denied

  const rows = await createDb(c.env.DB)
    .select()
    .from(attachments)
    .where(eq(attachments.taskId, taskId))
    .orderBy(asc(attachments.createdAt))
  return c.json({ attachments: rows.map(serialize) })
})

taskAttachmentRoutes.post(
  '/:id/attachments',
  requireAuth,
  bodyLimit({
    maxSize: MAX_SIZE + 100 * 1024, // ruang untuk pembungkus multipart
    onError: (c) => jsonError(c, 400, 'FILE_TOO_LARGE', 'Ukuran file maksimal 5 MB'),
  }),
  async (c) => {
    const taskId = c.req.param('id')
    const denied = await checkTask(c, taskId)
    if (denied) return denied

    const form = await c.req.parseBody().catch(() => null)
    const file = form?.['file']
    if (!(file instanceof File) || file.size === 0) {
      return jsonError(c, 400, 'FILE_REQUIRED', 'Pilih file yang tidak kosong')
    }
    if (file.size > MAX_SIZE) {
      return jsonError(c, 400, 'FILE_TOO_LARGE', 'Ukuran file maksimal 5 MB')
    }
    const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
    const mimeType = TYPES[extension]
    if (!mimeType) {
      return jsonError(c, 400, 'FILE_TYPE', 'Hanya gambar, PDF, dan dokumen Office')
    }

    const userId = c.get('userId')
    const id = crypto.randomUUID()
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-100)
    const row: typeof attachments.$inferInsert = {
      id,
      taskId,
      userId,
      r2Key: `${userId}/${taskId}/${id}-${safeName}`,
      fileName: file.name.slice(-200),
      mimeType,
      sizeBytes: file.size,
      createdAt: new Date().toISOString(),
    }

    await c.env.BUCKET.put(row.r2Key, await file.arrayBuffer(), {
      httpMetadata: { contentType: mimeType },
    })
    try {
      await createDb(c.env.DB).insert(attachments).values(row)
    } catch (error) {
      await c.env.BUCKET.delete(row.r2Key) // jangan sisakan file yatim
      throw error
    }
    return c.json({ attachment: serialize(row as typeof attachments.$inferSelect) }, 201)
  }
)

// Dipasang di /api/attachments
const attachmentRoutes = new Hono<Env>()

attachmentRoutes.get('/:id', requireAuth, async (c) => {
  const { row, error } = await findOwned(c, c.req.param('id'))
  if (error) return error

  const object = await c.env.BUCKET.get(row.r2Key)
  if (!object) return jsonError(c, 404, 'FILE_NOT_FOUND', 'File tidak ditemukan')

  return new Response(object.body, {
    headers: {
      'Content-Type': row.mimeType,
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(row.fileName)}`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    },
  })
})

attachmentRoutes.delete('/:id', requireAuth, async (c) => {
  const { row, error } = await findOwned(c, c.req.param('id'))
  if (error) return error

  await c.env.BUCKET.delete(row.r2Key)
  await createDb(c.env.DB)
    .delete(attachments)
    .where(and(eq(attachments.id, row.id), eq(attachments.userId, c.get('userId'))))
  return c.json({ deleted: true, id: row.id })
})

export default attachmentRoutes
