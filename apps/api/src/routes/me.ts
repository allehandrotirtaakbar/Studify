import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { createDb } from '../db'
import { users } from '../db/schema'
import { formatZodErrors, jsonError } from '../lib/validation'
import { requireAuth, type AuthBindings, type AuthVariables } from '../middleware/auth'

type MeRouteEnv = {
  Bindings: AuthBindings & {
    DB: D1Database
  }
  Variables: AuthVariables
}

const updateMeSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  remindDays: z.number().int().min(1).max(30).optional(),
})

const meRoutes = new Hono<MeRouteEnv>()

meRoutes.use('*', requireAuth)

meRoutes.get('/', async (c) => {
  const userId = c.get('userId')
  const db = createDb(c.env.DB)

  const found = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      remindDays: users.remindDays,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)

  const user = found[0]
  if (!user) {
    return jsonError(c, 404, 'USER_NOT_FOUND', 'Pengguna tidak ditemukan')
  }

  return c.json({ user })
})

meRoutes.patch(
  '/',
  zValidator('json', updateMeSchema, (result, c) => {
    if (!result.success) {
      return jsonError(
        c,
        400,
        'VALIDATION_ERROR',
        'Data profil tidak valid',
        formatZodErrors(result.error)
      )
    }
  }),
  async (c) => {
    const userId = c.get('userId')
    const body = c.req.valid('json')
    const db = createDb(c.env.DB)

    const updateValues: { name?: string; remindDays?: number } = {}
    if (body.name !== undefined) updateValues.name = body.name
    if (body.remindDays !== undefined) updateValues.remindDays = body.remindDays

    if (Object.keys(updateValues).length === 0) {
      return jsonError(c, 400, 'EMPTY_UPDATE', 'Tidak ada perubahan yang dikirim')
    }

    const updated = await db
      .update(users)
      .set(updateValues)
      .where(eq(users.id, userId))
      .returning({
        id: users.id,
        email: users.email,
        name: users.name,
        remindDays: users.remindDays,
        createdAt: users.createdAt,
      })

    if (updated.length === 0) {
      return jsonError(c, 404, 'USER_NOT_FOUND', 'Pengguna tidak ditemukan')
    }

    return c.json({ user: updated[0] })
  }
)

export default meRoutes