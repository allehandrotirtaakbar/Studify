import { sqliteTable, text, integer, index, uniqueIndex } from 'drizzle-orm/sqlite-core'

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  remindDays: integer('remind_days').notNull().default(3),
  createdAt: text('created_at').notNull(),
})

export const semesters = sqliteTable(
  'semesters',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    isActive: integer('is_active').notNull().default(0),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('semesters_user_name_idx').on(table.userId, table.name),
  ]
)

export const courses = sqliteTable(
  'courses',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    semesterId: text('semester_id')
      .notNull()
      .references(() => semesters.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    lecturer: text('lecturer'),
    color: text('color').notNull(),
  },
  (table) => [
    uniqueIndex('courses_semester_name_idx').on(table.semesterId, table.name),
    index('courses_semester_idx').on(table.semesterId),
  ]
)

export const tasks = sqliteTable(
  'tasks',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    courseId: text('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    dueAt: text('due_at').notNull(),
    priority: text('priority').notNull().default('medium'), // 'low' | 'medium' | 'high'
    status: text('status').notNull().default('todo'), // 'todo' | 'done'
    completedAt: text('completed_at'),
    remindedAt: text('reminded_at'),
    repeatRule: text('repeat_rule').notNull().default('none'), // 'none' | 'weekly'
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('tasks_user_status_due_idx').on(table.userId, table.status, table.dueAt),
    index('tasks_course_idx').on(table.courseId),
  ]
)

export const attachments = sqliteTable(
  'attachments',
  {
    id: text('id').primaryKey(),

    taskId: text('task_id')
      .notNull()
      .references(() => tasks.id, {
        onDelete: 'cascade',
      }),

    userId: text('user_id')
      .notNull()
      .references(() => users.id, {
        onDelete: 'cascade',
      }),

    r2Key: text('r2_key').notNull(),

    fileName: text('file_name').notNull(),

    mimeType: text('mime_type').notNull(),

    sizeBytes: integer('size_bytes').notNull(),

    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('attachments_task_idx').on(table.taskId),
  ]
)