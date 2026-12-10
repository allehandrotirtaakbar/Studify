import { sign, verify } from 'hono/jwt'

export interface JwtPayload {
  sub: string
  email: string
  exp: number
  [key: string]: unknown
}

export async function signAccessToken(
  user: { id: string; email: string },
  secret: string,
  expiresInSeconds = 60 * 60 * 24 * 7 // 7 hari
): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  const payload: JwtPayload = {
    sub: user.id,
    email: user.email,
    exp: now + expiresInSeconds,
  }
  return sign(payload, secret, 'HS256')
}

export async function verifyAccessToken(
  token: string,
  secret: string
): Promise<JwtPayload | null> {
  try {
    const decoded = await verify(token, secret, 'HS256')
    if (typeof decoded.sub !== 'string' || typeof decoded.exp !== 'number') {
      return null
    }
    return decoded as JwtPayload
  } catch {
    return null
  }
}