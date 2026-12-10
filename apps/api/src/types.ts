import type { Hono } from 'hono'
import type authRoutes from './routes/auth'
import type courseRoutes from './routes/courses'
import type dashboardRoutes from './routes/dashboard'
import type meRoutes from './routes/me'
import type semesterRoutes from './routes/semesters'
import type taskRoutes from './routes/tasks'

export type ApiRoutes = Hono<any> & {
  '/api/auth': typeof authRoutes
  '/api/me': typeof meRoutes
  '/api/semesters': typeof semesterRoutes
  '/api/courses': typeof courseRoutes
  '/api/tasks': typeof taskRoutes
  '/api/dashboard': typeof dashboardRoutes
}