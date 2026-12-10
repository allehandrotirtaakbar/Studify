import type { MiddlewareHandler } from 'hono'
import { verifyAccessToken } from '../lib/jwt'

export interface AuthBindings {
  JWT_SECRET: string
  FRONTEND_ORIGIN?: string
}

export interface AuthVariables {
  userId: string
  userEmail: string
}

export const requireAuth: MiddlewareHandler<{
  Bindings: AuthBindings
  Variables: AuthVariables
}> = async (c, next) => {
  const authHeader = c.req.header('Authorization')
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return c.json(
      { error: { code: 'UNAUTHORIZED', message: 'Token autentikasi tidak ditemukan' } },
      401
    )
  }

  const token = authHeader.slice('Bearer '.length).trim()
  if (!token) {
    return c.json(
      { error: { code: 'UNAUTHORIZED', message: 'Token autentikasi kosong' } },
      401
    )
  }

  const secret = c.env.JWT_SECRET
  if (!secret) {
    return c.json(
      { error: { code: 'SERVER_MISCONFIGURED', message: 'JWT_SECRET belum dikonfigurasi' } },
      500
    )
  }

  const payload = await verifyAccessToken(token, secret)
  if (!payload) {
    return c.json(
      { error: { code: 'UNAUTHORIZED', message: 'Token tidak valid atau sudah kedaluwarsa' } },
      401
    )
  }

  c.set('userId', payload.sub)
  c.set('userEmail', typeof payload.email === 'string' ? payload.email : '')
  await next()
}