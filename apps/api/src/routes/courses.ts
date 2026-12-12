import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { and, asc, eq, ne } from 'drizzle-orm'
import { z } from 'zod'
import { createDb } from '../db'
import { courses, semesters } from '../db/schema'
import { formatZodErrors, jsonError } from '../lib/validation'
import { deleteObjects, findAttachmentKeys } from '../lib/attachments'
import { requireAuth, type AuthBindings, type AuthVariables } from '../middleware/auth'

type CourseRouteEnv = {
  Bindings: AuthBindings & {
    DB: D1Database
    BUCKET: R2Bucket
  }
  Variables: AuthVariables
}

const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Kode warna harus berupa format HEX 6 digit, contoh: #2563EB')

const createCourseSchema = z.object({
  semesterId: z.string().trim().min(1, 'semesterId wajib diisi'),
  name: z
    .string()
    .trim()
    .min(1, 'Nama mata kuliah wajib diisi')
    .max(120, 'Nama mata kuliah maksimal 120 karakter'),
  lecturer: z
    .string()
    .trim()
    .max(120, 'Nama dosen maksimal 120 karakter')
    .nullable()
    .optional(),
  color: hexColorSchema,
})

const updateCourseSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Nama mata kuliah wajib diisi')
    .max(120, 'Nama mata kuliah maksimal 120 karakter')
    .optional(),
  lecturer: z
    .string()
    .trim()
    .max(120, 'Nama dosen maksimal 120 karakter')
    .nullable()
    .optional(),
  color: hexColorSchema.optional(),
})

const courseRoutes = new Hono<CourseRouteEnv>()

courseRoutes.use('*', requireAuth)

courseRoutes.get('/', async (c) => {
  const userId = c.get('userId')
  const semesterId = c.req.query('semesterId')?.trim()
  const db = createDb(c.env.DB)

  if (semesterId) {
    const semRows = await db
      .select({ id: semesters.id, userId: semesters.userId })
      .from(semesters)
      .where(eq(semesters.id, semesterId))
      .limit(1)

    const sem = semRows[0]
    if (!sem) {
      return jsonError(c, 404, 'SEMESTER_NOT_FOUND', 'Semester tidak ditemukan')
    }

    if (sem.userId !== userId) {
      return jsonError(c, 403, 'FORBIDDEN', 'Anda tidak berhak mengakses semester ini')
    }
  }

  const rows = await db
    .select({
      id: courses.id,
      userId: courses.userId,
      semesterId: courses.semesterId,
      name: courses.name,
      lecturer: courses.lecturer,
      color: courses.color,
    })
    .from(courses)
    .where(
      semesterId
        ? and(eq(courses.userId, userId), eq(courses.semesterId, semesterId))
        : eq(courses.userId, userId)
    )
    .orderBy(asc(courses.name))

  return c.json({ courses: rows })
})

courseRoutes.post(
  '/',
  zValidator('json', createCourseSchema, (result, c) => {
    if (!result.success) {
      return jsonError(
        c,
        400,
        'VALIDATION_ERROR',
        'Data mata kuliah tidak valid',
        formatZodErrors(result.error)
      )
    }
  }),
  async (c) => {
    const userId = c.get('userId')
    const body = c.req.valid('json')
    const db = createDb(c.env.DB)

    const semRows = await db
      .select({ id: semesters.id, userId: semesters.userId })
      .from(semesters)
      .where(eq(semesters.id, body.semesterId))
      .limit(1)

    const sem = semRows[0]
    if (!sem) {
      return jsonError(c, 404, 'SEMESTER_NOT_FOUND', 'Semester tidak ditemukan')
    }

    if (sem.userId !== userId) {
      return jsonError(
        c,
        403,
        'FORBIDDEN',
        'Anda tidak berhak menambahkan mata kuliah ke semester ini'
      )
    }

    const duplicate = await db
      .select({ id: courses.id })
      .from(courses)
      .where(and(eq(courses.semesterId, body.semesterId), eq(courses.name, body.name)))
      .limit(1)

    if (duplicate.length > 0) {
      return jsonError(
        c,
        409,
        'DUPLICATE_COURSE',
        'Nama mata kuliah sudah ada pada semester ini'
      )
    }

    const id = crypto.randomUUID()
    const normalizedLecturer =
      body.lecturer === undefined || body.lecturer === '' ? null : body.lecturer
    const normalizedColor = body.color.toUpperCase()

    await db.insert(courses).values({
      id,
      userId,
      semesterId: body.semesterId,
      name: body.name,
      lecturer: normalizedLecturer,
      color: normalizedColor,
    })

    return c.json(
      {
        course: {
          id,
          userId,
          semesterId: body.semesterId,
          name: body.name,
          lecturer: normalizedLecturer,
          color: normalizedColor,
        },
      },
      201
    )
  }
)

courseRoutes.patch(
  '/:id',
  zValidator('json', updateCourseSchema, (result, c) => {
    if (!result.success) {
      return jsonError(
        c,
        400,
        'VALIDATION_ERROR',
        'Data perubahan mata kuliah tidak valid',
        formatZodErrors(result.error)
      )
    }
  }),
  async (c) => {
    const userId = c.get('userId')
    const courseId = c.req.param('id')
    const body = c.req.valid('json')
    const db = createDb(c.env.DB)

    if (
      body.name === undefined &&
      body.lecturer === undefined &&
      body.color === undefined
    ) {
      return jsonError(c, 400, 'EMPTY_UPDATE', 'Tidak ada perubahan yang dikirim')
    }

    const found = await db
      .select({
        id: courses.id,
        userId: courses.userId,
        semesterId: courses.semesterId,
        name: courses.name,
        lecturer: courses.lecturer,
        color: courses.color,
      })
      .from(courses)
      .where(eq(courses.id, courseId))
      .limit(1)

    const target = found[0]
    if (!target) {
      return jsonError(c, 404, 'COURSE_NOT_FOUND', 'Mata kuliah tidak ditemukan')
    }

    if (target.userId !== userId) {
      return jsonError(c, 403, 'FORBIDDEN', 'Anda tidak berhak mengubah mata kuliah ini')
    }

    const nextName = body.name ?? target.name

    if (body.name !== undefined && body.name !== target.name) {
      const duplicate = await db
        .select({ id: courses.id })
        .from(courses)
        .where(
          and(
            eq(courses.semesterId, target.semesterId),
            eq(courses.name, body.name),
            ne(courses.id, courseId)
          )
        )
        .limit(1)

      if (duplicate.length > 0) {
        return jsonError(
          c,
          409,
          'DUPLICATE_COURSE',
          'Nama mata kuliah sudah ada pada semester ini'
        )
      }
    }

    const nextLecturer =
      body.lecturer === undefined
        ? target.lecturer
        : body.lecturer === ''
          ? null
          : body.lecturer

    const nextColor = body.color ? body.color.toUpperCase() : target.color

    await db
      .update(courses)
      .set({
        name: nextName,
        lecturer: nextLecturer,
        color: nextColor,
      })
      .where(and(eq(courses.id, courseId), eq(courses.userId, userId)))

    return c.json({
      course: {
        id: target.id,
        userId: target.userId,
        semesterId: target.semesterId,
        name: nextName,
        lecturer: nextLecturer,
        color: nextColor,
      },
    })
  }
)

courseRoutes.delete('/:id', async (c) => {
  const userId = c.get('userId')
  const courseId = c.req.param('id')
  const db = createDb(c.env.DB)

  const found = await db
    .select({
      id: courses.id,
      userId: courses.userId,
    })
    .from(courses)
    .where(eq(courses.id, courseId))
    .limit(1)

  const target = found[0]
  if (!target) {
    return jsonError(c, 404, 'COURSE_NOT_FOUND', 'Mata kuliah tidak ditemukan')
  }

  if (target.userId !== userId) {
    return jsonError(c, 403, 'FORBIDDEN', 'Anda tidak berhak menghapus mata kuliah ini')
  }

  const fileKeys = await findAttachmentKeys(db, eq(courses.id, courseId))

  await db
    .delete(courses)
    .where(and(eq(courses.id, courseId), eq(courses.userId, userId)))

  await deleteObjects(c.env.BUCKET, fileKeys)

  return c.json({ deleted: true, id: courseId })
})

export default courseRoutes