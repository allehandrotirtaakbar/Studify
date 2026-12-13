# Studify — College Task & Assignment Tracker

Studify is a mobile-first web application (installable as a PWA) designed for active university students to manage assignments, deadlines, semesters, courses, and supporting files in one workspace, complete with automated reminders and clear deadline indicators. It helps students quickly log and review tasks on their phones without missing due dates.

---

## Problem & Solution

University assignments, deadlines, and supporting files (problem sets, photo notes, PDFs, and documents) often get scattered across group chats, phone notes, and memory—resulting in missed deadlines and lost files.

Studify provides:
- One organized place to track tasks grouped by semester and course
- Clear visual warnings for upcoming and overdue tasks, plus scheduled email reminders
- File attachments (photos, PDFs, and documents) linked directly to tasks with owner-checked access
- Strict per-user data isolation so each user can only access their own records

---

## Features & Scope

### MVP (Core Scope)
- **Authentication & Privacy:** Registration, login, logout, PBKDF2 password hashing with salt, JWT auth, and user-scoped queries/ownership checks
- **Semesters & Courses:** Create semesters, set an active semester, and manage courses per semester (unique course names within a semester; deleting a course removes related tasks, attachment records, and R2 files)
- **Task CRUD & Completion:** Create, read, update, and delete tasks (title, course, due date/time stored in UTC and displayed in local/WIB time, description, priority) and toggle completion (`todo` / `done`)
- **Automatic Deadline Status:** Visual states for completed (gray, strikethrough), overdue (red), approaching deadline within reminder days (orange), and normal
- **Filtering, Sorting & Search:** Filter by semester, course, status, and priority; search by keyword; sort by deadline, priority, or newest, with pagination
- **File Attachments (R2):** Upload images, PDFs, and Office documents (e.g., up to 5 MB), preview/download through an owner-verified API endpoint, and delete attachments
- **Automated Reminders:** Daily cron job at 07:00 WIB (`0 0 * * *` UTC) finding `todo` tasks within the user's reminder window (default 3 days) with empty `reminded_at`, sending reminder emails, and setting `reminded_at` (reset when `due_at` changes)
- **Dashboard, Theme & Layout:** Summary cards (overdue, upcoming 3 days, completed this week), upcoming tasks list, always-accessible add-task action, light/dark mode, and mobile-first responsive layout (bottom navigation on mobile, sidebar on desktop)

### Phase 2 (Planned Enhancements)
- Calendar view of tasks
- Per-course completion statistics
- PWA installation to mobile home screen
- JSON backup and restore
- Custom reminder days and recurring tasks (`none` or `weekly`)
- Web Push notifications

> **Out of Scope:** Team collaboration, LMS or Google Classroom integration, native mobile apps, and payments.

---

## Tech Stack

- **Frontend:** Vue 3, Vite, Vue Router, Pinia, Tailwind CSS
- **Backend:** Hono on Cloudflare Workers (with Hono RPC client `hc` support)
- **Validation:** Zod (`@hono/zod-validator`)
- **Database & ORM:** Cloudflare D1 (SQLite) with Drizzle ORM and `drizzle-kit`
- **Storage:** Cloudflare R2
- **Cron & Email:** Cloudflare Cron Triggers and a transactional email service (such as Resend)

---

## Monorepo Structure

```text
Studify/
├── apps/
│   ├── api/                 # Hono Worker API (routes, middleware, DB schema, cron, migrations)
│   └── web/                 # Vue 3 + Vite frontend (views, components, stores, router, API client)
├── package.json
├── pnpm-workspace.yaml
└── README.md

```

---

## Local Development

### Prerequisites

* **Node.js** (`v22.5+` / LTS) and **pnpm**
* **Git**

### 1. Install Dependencies

```bash
git clone <your-repository-url>
cd Studify
pnpm install

```

### 2. Configure Local Secrets

Create `apps/api/.dev.vars` (ignored by Git):

```env
JWT_SECRET=your-secret-key
RESEND_API_KEY=your-resend-api-key-or-dev-placeholder

```

### 3. Initialize & Migrate Local D1 Database

Start the API dev server once to initialize local Miniflare state if needed, apply the SQL migrations in `apps/api/migrations/` to the local D1 SQLite database, and confirm tables (`users`, `semesters`, `courses`, `tasks`, `attachments`) are created.

### 4. Start Dev Servers

Run the frontend and API servers in separate terminals from the project root:

```bash
# Terminal 1: Web frontend
pnpm --filter web dev

```

```bash
# Terminal 2: Worker API
pnpm --filter api dev

```

*(Ensure the proxy target in `apps/web/vite.config.ts` matches the active API port).*

---

## API Endpoints Overview

All `/api` routes except auth require a valid JWT token and filter/verify ownership by the authenticated `user_id`:

* `POST /api/auth/register` — Register account
* `POST /api/auth/login` — Login and get token
* `GET /api/me` — Current user profile
* `GET`, `POST` `/api/semesters` & `PATCH`, `DELETE` `/api/semesters/:id` — Semester management & active semester toggle
* `GET`, `POST` `/api/courses` & `PATCH`, `DELETE` `/api/courses/:id` — Course management per semester
* `GET`, `POST` `/api/tasks`, `GET`, `PATCH`, `DELETE` `/api/tasks/:id`, `POST /api/tasks/:id/toggle` — Task list (filters, search, sort, pagination), CRUD, and toggle completion
* `POST /api/tasks/:id/attachments`, `GET /api/attachments/:id`, `DELETE /api/attachments/:id` — Attachment upload, owner-checked download, and deletion
* `GET /api/dashboard` — Dashboard summary and upcoming tasks
* `GET /api/stats`, `GET /api/backup`, `POST /api/restore` — Phase 2 endpoints

---

## Cloudflare Deployment

1. Log in with Wrangler (`wrangler login`), create dev/prod D1 databases and an R2 bucket, and configure bindings and cron triggers in your Worker config.
2. Apply migrations using `wrangler d1 migrations apply` and set production secrets (`JWT_SECRET` and email API key) with `wrangler secret put`.
3. Deploy the Worker API via `wrangler deploy`, and deploy the Vite frontend with `VITE_API_URL` set to the Worker URL and CORS configured for your frontend domain.



```

```
