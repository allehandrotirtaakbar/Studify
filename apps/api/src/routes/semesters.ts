import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { and, desc, eq, ne } from 'drizzle-orm'
import { z } from 'zod'
import { createDb } from '../db'
import { courses, semesters } from '../db/schema'
import { formatZodErrors, jsonError } from '../lib/validation'
import { deleteObjects, findAttachmentKeys } from '../lib/attachments'
import { requireAuth, type AuthBindings, type AuthVariables } from '../middleware/auth'

type SemesterRouteEnv = {
  Bindings: AuthBindings & {
    DB: D1Database
    BUCKET: R2Bucket
  }
  Variables: AuthVariables
}

const createSemesterSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Nama semester wajib diisi')
    .max(80, 'Nama semester maksimal 80 karakter'),
  isActive: z.boolean().optional(),
})

const updateSemesterSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Nama semester wajib diisi')
    .max(80, 'Nama semester maksimal 80 karakter')
    .optional(),
  isActive: z.boolean().optional(),
})

const semesterRoutes = new Hono<SemesterRouteEnv>()

semesterRoutes.use('*', requireAuth)

semesterRoutes.get('/', async (c) => {
  const userId = c.get('userId')
  const db = createDb(c.env.DB)

  const rows = await db
    .select({
      id: semesters.id,
      userId: semesters.userId,
      name: semesters.name,
      isActive: semesters.isActive,
      createdAt: semesters.createdAt,
    })
    .from(semesters)
    .where(eq(semesters.userId, userId))
    .orderBy(desc(semesters.isActive), desc(semesters.createdAt))

  return c.json({
    semesters: rows.map((row) => ({
      ...row,
      isActive: row.isActive === 1,
    })),
  })
})

semesterRoutes.post(
  '/',
  zValidator('json', createSemesterSchema, (result, c) => {
    if (!result.success) {
      return jsonError(
        c,
        400,
        'VALIDATION_ERROR',
        'Data semester tidak valid',
        formatZodErrors(result.error)
      )
    }
  }),
  async (c) => {
    const userId = c.get('userId')
    const body = c.req.valid('json')
    const db = createDb(c.env.DB)

    const existing = await db
      .select({ id: semesters.id })
      .from(semesters)
      .where(and(eq(semesters.userId, userId), eq(semesters.name, body.name)))
      .limit(1)

    if (existing.length > 0) {
      return jsonError(
        c,
        409,
        'DUPLICATE_SEMESTER',
        'Nama semester sudah ada pada akun ini'
      )
    }

    const currentSemesters = await db
      .select({ id: semesters.id })
      .from(semesters)
      .where(eq(semesters.userId, userId))
      .limit(1)

    const shouldBeActive = body.isActive ?? currentSemesters.length === 0

    if (shouldBeActive) {
      await db
        .update(semesters)
        .set({ isActive: 0 })
        .where(eq(semesters.userId, userId))
    }

    const id = crypto.randomUUID()
    const createdAt = new Date().toISOString()

    await db.insert(semesters).values({
      id,
      userId,
      name: body.name,
      isActive: shouldBeActive ? 1 : 0,
      createdAt,
    })

    return c.json(
      {
        semester: {
          id,
          userId,
          name: body.name,
          isActive: shouldBeActive,
          createdAt,
        },
      },
      201
    )
  }
)

semesterRoutes.patch(
  '/:id',
  zValidator('json', updateSemesterSchema, (result, c) => {
    if (!result.success) {
      return jsonError(
        c,
        400,
        'VALIDATION_ERROR',
        'Data perubahan semester tidak valid',
        formatZodErrors(result.error)
      )
    }
  }),
  async (c) => {
    const userId = c.get('userId')
    const semesterId = c.req.param('id')
    const body = c.req.valid('json')
    const db = createDb(c.env.DB)

    if (body.name === undefined && body.isActive === undefined) {
      return jsonError(c, 400, 'EMPTY_UPDATE', 'Tidak ada perubahan yang dikirim')
    }

    const found = await db
      .select({
        id: semesters.id,
        userId: semesters.userId,
        name: semesters.name,
        isActive: semesters.isActive,
        createdAt: semesters.createdAt,
      })
      .from(semesters)
      .where(eq(semesters.id, semesterId))
      .limit(1)

    const target = found[0]
    if (!target) {
      return jsonError(c, 404, 'SEMESTER_NOT_FOUND', 'Semester tidak ditemukan')
    }

    if (target.userId !== userId) {
      return jsonError(c, 403, 'FORBIDDEN', 'Anda tidak berhak mengubah semester ini')
    }

    const nextName = body.name ?? target.name

    if (body.name !== undefined && body.name !== target.name) {
      const duplicate = await db
        .select({ id: semesters.id })
        .from(semesters)
        .where(
          and(
            eq(semesters.userId, userId),
            eq(semesters.name, body.name),
            ne(semesters.id, semesterId)
          )
        )
        .limit(1)

      if (duplicate.length > 0) {
        return jsonError(
          c,
          409,
          'DUPLICATE_SEMESTER',
          'Nama semester sudah ada pada akun ini'
        )
      }
    }

    let nextIsActive = target.isActive === 1

    if (body.isActive === true) {
      await db
        .update(semesters)
        .set({ isActive: 0 })
        .where(eq(semesters.userId, userId))
      nextIsActive = true
    } else if (body.isActive === false) {
      nextIsActive = false
    }

    await db
      .update(semesters)
      .set({
        name: nextName,
        isActive: nextIsActive ? 1 : 0,
      })
      .where(and(eq(semesters.id, semesterId), eq(semesters.userId, userId)))

    return c.json({
      semester: {
        id: target.id,
        userId: target.userId,
        name: nextName,
        isActive: nextIsActive,
        createdAt: target.createdAt,
      },
    })
  }
)

semesterRoutes.delete('/:id', async (c) => {
  const userId = c.get('userId')
  const semesterId = c.req.param('id')
  const db = createDb(c.env.DB)

  const found = await db
    .select({
      id: semesters.id,
      userId: semesters.userId,
    })
    .from(semesters)
    .where(eq(semesters.id, semesterId))
    .limit(1)

  const target = found[0]
  if (!target) {
    return jsonError(c, 404, 'SEMESTER_NOT_FOUND', 'Semester tidak ditemukan')
  }

  if (target.userId !== userId) {
    return jsonError(c, 403, 'FORBIDDEN', 'Anda tidak berhak menghapus semester ini')
  }

  const fileKeys = await findAttachmentKeys(db, eq(courses.semesterId, semesterId))

  await db
    .delete(semesters)
    .where(and(eq(semesters.id, semesterId), eq(semesters.userId, userId)))

  await deleteObjects(c.env.BUCKET, fileKeys)

  return c.json({ deleted: true, id: semesterId })
})

export default semesterRoutes