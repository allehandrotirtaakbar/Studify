import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { sendReminders, type ReminderEnv } from './cron/reminders'
import type { AuthBindings, AuthVariables } from './middleware/auth'
import attachmentRoutes, { taskAttachmentRoutes } from './routes/attachments'
import authRoutes from './routes/auth'
import courseRoutes from './routes/courses'
import dashboardRoutes from './routes/dashboard'
import meRoutes from './routes/me'
import semesterRoutes from './routes/semesters'
import taskRoutes from './routes/tasks'

export type AppEnv = {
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

const routes = app
  .route('/api/auth', authRoutes)
  .route('/api/me', meRoutes)
  .route('/api/semesters', semesterRoutes)
  .route('/api/courses', courseRoutes)
  .route('/api/tasks', taskRoutes)
  .route('/api/dashboard', dashboardRoutes)
  .route('/api/tasks', taskAttachmentRoutes)
  .route('/api/attachments', attachmentRoutes)

export type AppType = typeof routes
export default {
  fetch: app.fetch,
  // Dipanggil oleh Cron Trigger (jadwalnya ada di cloudflare.config.ts)
  scheduled(_event, env, ctx) {
    ctx.waitUntil(sendReminders(env))
  },
} satisfies ExportedHandler<ReminderEnv & AppEnv['Bindings']>