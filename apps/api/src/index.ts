import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { requireAuth, type AuthBindings, type AuthVariables } from './middleware/auth'

type AppEnv = {
  Bindings: AuthBindings & {
    DB: D1Database
    BUCKET: R2Bucket
  }
  Variables: AuthVariables
}

const app = new Hono<AppEnv>()

app.use(
  '/api/*',
  cors({
    origin: (origin, c) => {
      const allowed = c.env.FRONTEND_ORIGIN || 'http://localhost:5173'
      return origin === allowed ? allowed : null
    },
    allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
  })
)

app.get('/api/health', (c) => c.json({ ok: true }))

// Contoh uji middleware proteksi (nantinya dipindah ke route terpisah)
app.get('/api/protected-check', requireAuth, (c) => {
  return c.json({ ok: true, userId: c.get('userId') })
})

export default app