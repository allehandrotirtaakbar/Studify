import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { createDb } from '../db'
import { users } from '../db/schema'
import { hashPassword, verifyPassword } from '../lib/password'
import { signAccessToken } from '../lib/jwt'
import { formatZodErrors, jsonError } from '../lib/validation'
import { requireAuth, type AuthBindings, type AuthVariables } from '../middleware/auth'

type AuthRouteEnv = {
  Bindings: AuthBindings & {
    DB: D1Database
  }
  Variables: AuthVariables
}

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(100, 'Nama maksimal 100 karakter'),
  email: z.string().trim().email('Format email tidak valid').max(150),
  password: z
    .string()
    .min(8, 'Password minimal 8 karakter')
    .max(128, 'Password maksimal 128 karakter'),
})

const loginSchema = z.object({
  email: z.string().trim().email('Format email tidak valid'),
  password: z.string().min(1, 'Password wajib diisi'),
})

const authRoutes = new Hono<AuthRouteEnv>()

authRoutes.post(
  '/register',
  zValidator('json', registerSchema, (result, c) => {
    if (!result.success) {
      return jsonError(
        c,
        400,
        'VALIDATION_ERROR',
        'Data pendaftaran tidak valid',
        formatZodErrors(result.error)
      )
    }
  }),
  async (c) => {
    const body = c.req.valid('json')
    const normalizedEmail = body.email.toLowerCase()
    const db = createDb(c.env.DB)

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1)

    if (existing.length > 0) {
      return jsonError(c, 409, 'EMAIL_EXISTS', 'Email sudah terdaftar')
    }

    const id = crypto.randomUUID()
    const createdAt = new Date().toISOString()
    const passwordHash = await hashPassword(body.password)

    await db.insert(users).values({
      id,
      email: normalizedEmail,
      name: body.name,
      passwordHash,
      remindDays: 3,
      createdAt,
    })

    const token = await signAccessToken({ id, email: normalizedEmail }, c.env.JWT_SECRET)

    return c.json(
      {
        token,
        user: {
          id,
          email: normalizedEmail,
          name: body.name,
          remindDays: 3,
          createdAt,
        },
      },
      201
    )
  }
)

authRoutes.post(
  '/login',
  zValidator('json', loginSchema, (result, c) => {
    if (!result.success) {
      return jsonError(
        c,
        400,
        'VALIDATION_ERROR',
        'Data login tidak valid',
        formatZodErrors(result.error)
      )
    }
  }),
  async (c) => {
    const body = c.req.valid('json')
    const normalizedEmail = body.email.toLowerCase()
    const db = createDb(c.env.DB)

    const found = await db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        passwordHash: users.passwordHash,
        remindDays: users.remindDays,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1)

    const user = found[0]
    if (!user) {
      return jsonError(c, 401, 'INVALID_CREDENTIALS', 'Email atau password salah')
    }

    const isValid = await verifyPassword(body.password, user.passwordHash)
    if (!isValid) {
      return jsonError(c, 401, 'INVALID_CREDENTIALS', 'Email atau password salah')
    }

    const token = await signAccessToken({ id: user.id, email: user.email }, c.env.JWT_SECRET)

    return c.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        remindDays: user.remindDays,
        createdAt: user.createdAt,
      },
    })
  }
)

export default authRoutes