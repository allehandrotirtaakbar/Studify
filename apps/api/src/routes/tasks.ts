import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { and, asc, desc, eq, inArray, like, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { createDb } from '../db'
import { courses, semesters, tasks } from '../db/schema'
import { formatZodErrors, jsonError } from '../lib/validation'
import { deleteObjects, findAttachmentKeys } from '../lib/attachments'
import { requireAuth, type AuthBindings, type AuthVariables } from '../middleware/auth'

type TaskRouteEnv = {
  Bindings: AuthBindings & {
    DB: D1Database
    BUCKET: R2Bucket
  }
  Variables: AuthVariables
}

const isoDateTimeSchema = z
  .string()
  .trim()
  .refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Format tanggal/waktu tenggat tidak valid (gunakan ISO 8601)',
  })

const prioritySchema = z.enum(['low', 'medium', 'high'])
const repeatRuleSchema = z.enum(['none', 'weekly'])

const createTaskSchema = z.object({
  courseId: z.string().trim().min(1, 'courseId wajib diisi'),
  title: z
    .string()
    .trim()
    .min(1, 'Judul tugas wajib diisi')
    .max(160, 'Judul tugas maksimal 160 karakter'),
  description: z
    .string()
    .trim()
    .max(2000, 'Deskripsi maksimal 2000 karakter')
    .nullable()
    .optional(),
  dueAt: isoDateTimeSchema,
  priority: prioritySchema.optional(),
  repeatRule: repeatRuleSchema.optional(),
})

const updateTaskSchema = z.object({
  courseId: z.string().trim().min(1, 'courseId wajib diisi').optional(),
  title: z
    .string()
    .trim()
    .min(1, 'Judul tugas wajib diisi')
    .max(160, 'Judul tugas maksimal 160 karakter')
    .optional(),
  description: z
    .string()
    .trim()
    .max(2000, 'Deskripsi maksimal 2000 karakter')
    .nullable()
    .optional(),
  dueAt: isoDateTimeSchema.optional(),
  priority: prioritySchema.optional(),
  repeatRule: repeatRuleSchema.optional(),
})

function serializeTask(
  row: typeof tasks.$inferSelect,
  courseInfo?: { name: string; color: string; semesterId: string }
) {
  return {
    id: row.id,
    userId: row.userId,
    courseId: row.courseId,
    courseName: courseInfo?.name ?? null,
    courseColor: courseInfo?.color ?? null,
    semesterId: courseInfo?.semesterId ?? null,
    title: row.title,
    description: row.description,
    dueAt: row.dueAt,
    priority: row.priority,
    status: row.status,
    completedAt: row.completedAt,
    remindedAt: row.remindedAt,
    repeatRule: row.repeatRule,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

const taskRoutes = new Hono<TaskRouteEnv>()

taskRoutes.use('*', requireAuth)

taskRoutes.get('/', async (c) => {
  const userId = c.get('userId')
  const semesterId = c.req.query('semester')?.trim()
  const courseId = c.req.query('course')?.trim()
  const statusFilter = c.req.query('status')?.trim()
  const priorityFilter = c.req.query('priority')?.trim()
  const q = c.req.query('q')?.trim()
  const sort = c.req.query('sort')?.trim() || 'due_at'

  const pageRaw = Number(c.req.query('page') || '1')
  const limitRaw = Number(c.req.query('limit') || '20')
  const page = Number.isInteger(pageRaw) && pageRaw > 0 ? pageRaw : 1
  const limit =
    Number.isInteger(limitRaw) && limitRaw > 0 && limitRaw <= 100 ? limitRaw : 20
  const offset = (page - 1) * limit

  const db = createDb(c.env.DB)

  const userCourses = await db
    .select({
      id: courses.id,
      semesterId: courses.semesterId,
      name: courses.name,
      color: courses.color,
    })
    .from(courses)
    .where(eq(courses.userId, userId))

  const courseMap = new Map(userCourses.map((item) => [item.id, item]))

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

  const conditions = [eq(tasks.userId, userId)]

  if (courseId) {
    conditions.push(eq(tasks.courseId, courseId))
  } else if (semesterId) {
    const semesterCourseIds = userCourses
      .filter((item) => item.semesterId === semesterId)
      .map((item) => item.id)

    if (semesterCourseIds.length === 0) {
      return c.json({
        tasks: [],
        pagination: {
          page,
          limit,
          total: 0,
          totalPages: 0,
        },
      })
    }

    conditions.push(inArray(tasks.courseId, semesterCourseIds))
  }

  if (statusFilter === 'todo' || statusFilter === 'done') {
    conditions.push(eq(tasks.status, statusFilter))
  }

  if (priorityFilter === 'low' || priorityFilter === 'medium' || priorityFilter === 'high') {
    conditions.push(eq(tasks.priority, priorityFilter))
  }

  if (q && q.length > 0) {
    const pattern = `%${q}%`
    const searchCond = or(
      like(tasks.title, pattern),
      like(tasks.description, pattern)
    )
    if (searchCond) {
      conditions.push(searchCond)
    }
  }

  const whereClause = and(...conditions)

  const countRows = await db
    .select({ count: sql<number>`count(*)` })
    .from(tasks)
    .where(whereClause)

  const total = Number(countRows[0]?.count ?? 0)
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit)

  const orderByClause =
    sort === 'priority'
      ? [
          sql`CASE ${tasks.priority} WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 ELSE 4 END`,
          asc(tasks.dueAt),
        ]
      : sort === 'created_at'
        ? [desc(tasks.createdAt)]
        : [asc(tasks.dueAt), desc(tasks.createdAt)]

  const rows = await db
    .select()
    .from(tasks)
    .where(whereClause)
    .orderBy(...orderByClause)
    .limit(limit)
    .offset(offset)

  return c.json({
    tasks: rows.map((row) => serializeTask(row, courseMap.get(row.courseId))),
    pagination: {
      page,
      limit,
      total,
      totalPages,
    },
  })
})

taskRoutes.post(
  '/',
  zValidator('json', createTaskSchema, (result, c) => {
    if (!result.success) {
      return jsonError(
        c,
        400,
        'VALIDATION_ERROR',
        'Data tugas tidak valid',
        formatZodErrors(result.error)
      )
    }
  }),
  async (c) => {
    const userId = c.get('userId')
    const body = c.req.valid('json')
    const db = createDb(c.env.DB)

    const foundCourse = await db
      .select({
        id: courses.id,
        userId: courses.userId,
        semesterId: courses.semesterId,
        name: courses.name,
        color: courses.color,
      })
      .from(courses)
      .where(eq(courses.id, body.courseId))
      .limit(1)

    const course = foundCourse[0]
    if (!course) {
      return jsonError(c, 404, 'COURSE_NOT_FOUND', 'Mata kuliah tidak ditemukan')
    }

    if (course.userId !== userId) {
      return jsonError(
        c,
        403,
        'FORBIDDEN',
        'Anda tidak berhak menambahkan tugas ke mata kuliah ini'
      )
    }

    const now = new Date().toISOString()
    const normalizedDueAt = new Date(body.dueAt).toISOString()
    const normalizedDesc =
      body.description === undefined || body.description === '' ? null : body.description

    const newTask: typeof tasks.$inferInsert = {
      id: crypto.randomUUID(),
      userId,
      courseId: course.id,
      title: body.title,
      description: normalizedDesc,
      dueAt: normalizedDueAt,
      priority: body.priority ?? 'medium',
      status: 'todo',
      completedAt: null,
      remindedAt: null,
      repeatRule: body.repeatRule ?? 'none',
      createdAt: now,
      updatedAt: now,
    }

    await db.insert(tasks).values(newTask)

    return c.json(
      {
        task: serializeTask(newTask as typeof tasks.$inferSelect, {
          name: course.name,
          color: course.color,
          semesterId: course.semesterId,
        }),
      },
      201
    )
  }
)

taskRoutes.get('/:id', async (c) => {
  const userId = c.get('userId')
  const taskId = c.req.param('id')
  const db = createDb(c.env.DB)

  const found = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1)
  const target = found[0]

  if (!target) {
    return jsonError(c, 404, 'TASK_NOT_FOUND', 'Tugas tidak ditemukan')
  }

  if (target.userId !== userId) {
    return jsonError(c, 403, 'FORBIDDEN', 'Anda tidak berhak melihat tugas ini')
  }

  const foundCourse = await db
    .select({
      name: courses.name,
      color: courses.color,
      semesterId: courses.semesterId,
    })
    .from(courses)
    .where(eq(courses.id, target.courseId))
    .limit(1)

  return c.json({
    task: serializeTask(target, foundCourse[0]),
  })
})

taskRoutes.patch(
  '/:id',
  zValidator('json', updateTaskSchema, (result, c) => {
    if (!result.success) {
      return jsonError(
        c,
        400,
        'VALIDATION_ERROR',
        'Data perubahan tugas tidak valid',
        formatZodErrors(result.error)
      )
    }
  }),
  async (c) => {
    const userId = c.get('userId')
    const taskId = c.req.param('id')
    const body = c.req.valid('json')
    const db = createDb(c.env.DB)

    if (
      body.courseId === undefined &&
      body.title === undefined &&
      body.description === undefined &&
      body.dueAt === undefined &&
      body.priority === undefined &&
      body.repeatRule === undefined
    ) {
      return jsonError(c, 400, 'EMPTY_UPDATE', 'Tidak ada perubahan yang dikirim')
    }

    const found = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1)
    const target = found[0]

    if (!target) {
      return jsonError(c, 404, 'TASK_NOT_FOUND', 'Tugas tidak ditemukan')
    }

    if (target.userId !== userId) {
      return jsonError(c, 403, 'FORBIDDEN', 'Anda tidak berhak mengubah tugas ini')
    }

    let nextCourseId = target.courseId
    if (body.courseId !== undefined && body.courseId !== target.courseId) {
      const foundCourseRows = await db
        .select({ id: courses.id, userId: courses.userId })
        .from(courses)
        .where(eq(courses.id, body.courseId))
        .limit(1)

      const targetCourse = foundCourseRows[0]
      if (!targetCourse) {
        return jsonError(c, 404, 'COURSE_NOT_FOUND', 'Mata kuliah tujuan tidak ditemukan')
      }

      if (targetCourse.userId !== userId) {
        return jsonError(
          c,
          403,
          'FORBIDDEN',
          'Anda tidak berhak memindahkan tugas ke mata kuliah ini'
        )
      }

      nextCourseId = body.courseId
    }

    const nextDueAt = body.dueAt ? new Date(body.dueAt).toISOString() : target.dueAt
    const dueChanged = nextDueAt !== target.dueAt

    const nextDescription =
      body.description === undefined
        ? target.description
        : body.description === ''
          ? null
          : body.description

    const now = new Date().toISOString()
    const nextRemindedAt = dueChanged ? null : target.remindedAt

    const updatedFields = {
      courseId: nextCourseId,
      title: body.title ?? target.title,
      description: nextDescription,
      dueAt: nextDueAt,
      priority: body.priority ?? target.priority,
      repeatRule: body.repeatRule ?? target.repeatRule,
      remindedAt: nextRemindedAt,
      updatedAt: now,
    }

    await db
      .update(tasks)
      .set(updatedFields)
      .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)))

    const foundCourse = await db
      .select({
        name: courses.name,
        color: courses.color,
        semesterId: courses.semesterId,
      })
      .from(courses)
      .where(eq(courses.id, nextCourseId))
      .limit(1)

    return c.json({
      task: serializeTask(
        {
          ...target,
          ...updatedFields,
        },
        foundCourse[0]
      ),
    })
  }
)

taskRoutes.post('/:id/toggle', async (c) => {
  const userId = c.get('userId')
  const taskId = c.req.param('id')
  const db = createDb(c.env.DB)

  const found = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1)
  const target = found[0]

  if (!target) {
    return jsonError(c, 404, 'TASK_NOT_FOUND', 'Tugas tidak ditemukan')
  }

  if (target.userId !== userId) {
    return jsonError(c, 403, 'FORBIDDEN', 'Anda tidak berhak mengubah status tugas ini')
  }

  const now = new Date().toISOString()
  const nextStatus = target.status === 'done' ? 'todo' : 'done'
  const nextCompletedAt = nextStatus === 'done' ? now : null

  await db
    .update(tasks)
    .set({
      status: nextStatus,
      completedAt: nextCompletedAt,
      updatedAt: now,
    })
    .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)))

  const foundCourse = await db
    .select({
      name: courses.name,
      color: courses.color,
      semesterId: courses.semesterId,
    })
    .from(courses)
    .where(eq(courses.id, target.courseId))
    .limit(1)

  return c.json({
    task: serializeTask(
      {
        ...target,
        status: nextStatus,
        completedAt: nextCompletedAt,
        updatedAt: now,
      },
      foundCourse[0]
    ),
  })
})

taskRoutes.delete('/:id', async (c) => {
  const userId = c.get('userId')
  const taskId = c.req.param('id')
  const db = createDb(c.env.DB)

  const found = await db
    .select({
      id: tasks.id,
      userId: tasks.userId,
    })
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1)

  const target = found[0]
  if (!target) {
    return jsonError(c, 404, 'TASK_NOT_FOUND', 'Tugas tidak ditemukan')
  }

  if (target.userId !== userId) {
    return jsonError(c, 403, 'FORBIDDEN', 'Anda tidak berhak menghapus tugas ini')
  }

  const fileKeys = await findAttachmentKeys(db, eq(tasks.id, taskId))

  await db.delete(tasks).where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)))

  await deleteObjects(c.env.BUCKET, fileKeys)

  return c.json({ deleted: true, id: taskId })
})

export default taskRoutes