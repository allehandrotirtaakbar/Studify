import { Hono } from 'hono'
import { and, asc, eq, gte, lt, lte } from 'drizzle-orm'
import { createDb } from '../db'
import { courses, semesters, tasks, users } from '../db/schema'
import { jsonError } from '../lib/validation'
import { requireAuth, type AuthBindings, type AuthVariables } from '../middleware/auth'

type DashboardRouteEnv = {
  Bindings: AuthBindings & {
    DB: D1Database
  }
  Variables: AuthVariables
}

const dashboardRoutes = new Hono<DashboardRouteEnv>()

dashboardRoutes.use('*', requireAuth)

dashboardRoutes.get('/', async (c) => {
  const userId = c.get('userId')
  const semesterIdQuery = c.req.query('semesterId')?.trim()
  const db = createDb(c.env.DB)

  const foundUser = await db
    .select({
      id: users.id,
      remindDays: users.remindDays,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)

  const user = foundUser[0]
  if (!user) {
    return jsonError(c, 404, 'USER_NOT_FOUND', 'Pengguna tidak ditemukan')
  }

  const userSemesters = await db
    .select({
      id: semesters.id,
      name: semesters.name,
      isActive: semesters.isActive,
      createdAt: semesters.createdAt,
    })
    .from(semesters)
    .where(eq(semesters.userId, userId))

  const activeSemester =
    userSemesters.find((s) => s.id === semesterIdQuery) ??
    userSemesters.find((s) => s.isActive === 1) ??
    null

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

  // Jika semester aktif/dipilih ada, batasi metrik ke mata kuliah pada semester tersebut;
  // jika belum ada semester sama sekali, tetap ambil seluruh tugas milik user.
  const scopedCourseIds = activeSemester
    ? new Set(
        userCourses
          .filter((item) => item.semesterId === activeSemester.id)
          .map((item) => item.id)
      )
    : null

  const allUserTasks = await db
    .select()
    .from(tasks)
    .where(eq(tasks.userId, userId))
    .orderBy(asc(tasks.dueAt))

  const scopedTasks = scopedCourseIds
    ? allUserTasks.filter((t) => scopedCourseIds.has(t.courseId))
    : allUserTasks

  const nowMs = Date.now()
  const nowIso = new Date(nowMs).toISOString()
  const remindDays = user.remindDays > 0 ? user.remindDays : 3
  const upcomingLimitIso = new Date(nowMs + remindDays * 24 * 60 * 60 * 1000).toISOString()

  // Awal minggu berjalan: Senin 00:00 WIB (UTC+7, tanpa daylight saving)
  const WIB_OFFSET_MS = 7 * 60 * 60 * 1000
  const wibNow = new Date(nowMs + WIB_OFFSET_MS) // getUTC* di sini = jam dinding WIB
  const diffToMonday = (wibNow.getUTCDay() + 6) % 7 // Senin = 0 ... Minggu = 6
  const weekStartIso = new Date(
    Date.UTC(
      wibNow.getUTCFullYear(),
      wibNow.getUTCMonth(),
      wibNow.getUTCDate() - diffToMonday
    ) - WIB_OFFSET_MS
  ).toISOString()

  let overdueCount = 0
  let dueSoonCount = 0
  let completedThisWeekCount = 0
  let totalScopedCount = scopedTasks.length
  let completedScopedCount = 0

  const upcomingTasks: Array<{
    id: string
    courseId: string
    courseName: string | null
    courseColor: string | null
    title: string
    dueAt: string
    priority: string
    status: string
    isOverdue: boolean
    isDueSoon: boolean
  }> = []

  for (const t of scopedTasks) {
    if (t.status === 'done') {
      completedScopedCount += 1
      if (t.completedAt && t.completedAt >= weekStartIso) {
        completedThisWeekCount += 1
      }
      continue
    }

    const isOverdue = t.dueAt < nowIso
    const isDueSoon = !isOverdue && t.dueAt <= upcomingLimitIso

    if (isOverdue) overdueCount += 1
    if (isDueSoon) dueSoonCount += 1

    const course = courseMap.get(t.courseId)
    upcomingTasks.push({
      id: t.id,
      courseId: t.courseId,
      courseName: course?.name ?? null,
      courseColor: course?.color ?? null,
      title: t.title,
      dueAt: t.dueAt,
      priority: t.priority,
      status: t.status,
      isOverdue,
      isDueSoon,
    })
  }

  return c.json({
    activeSemester: activeSemester
      ? {
          id: activeSemester.id,
          name: activeSemester.name,
          isActive: activeSemester.isActive === 1,
        }
      : null,
    remindDays,
    summary: {
      overdueCount,
      dueSoonCount,
      completedThisWeekCount,
      completedScopedCount,
      totalScopedCount,
    },
    upcomingTasks: upcomingTasks.slice(0, 8),
  })
})

export default dashboardRoutes