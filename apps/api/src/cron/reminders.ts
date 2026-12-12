import { and, asc, eq, gt, inArray, isNull } from 'drizzle-orm'
import { createDb } from '../db'
import { courses, tasks, users } from '../db/schema'

export interface ReminderEnv {
  DB: D1Database
  RESEND_API_KEY: string
}

// Judul tugas diketik pengguna, jadi harus di-escape sebelum masuk HTML
function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

const formatWib = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'full',
  timeStyle: 'short',
  timeZone: 'Asia/Jakarta',
})

export async function sendReminders(env: ReminderEnv) {
  const db = createDb(env.DB)
  const now = Date.now()

  const rows = await db
    .select({
      taskId: tasks.id,
      title: tasks.title,
      dueAt: tasks.dueAt,
      courseName: courses.name,
      userId: users.id,
      email: users.email,
      name: users.name,
      remindDays: users.remindDays,
    })
    .from(tasks)
    .innerJoin(users, eq(tasks.userId, users.id))
    .innerJoin(courses, eq(tasks.courseId, courses.id))
    .where(
      and(
        eq(tasks.status, 'todo'),
        isNull(tasks.remindedAt),
        gt(tasks.dueAt, new Date(now).toISOString())
      )
    )
    .orderBy(asc(tasks.dueAt))

  // Saring sesuai jendela tiap pengguna, lalu kelompokkan: satu email per orang
  const perUser = new Map<string, typeof rows>()
  for (const row of rows) {
    if (Date.parse(row.dueAt) > now + row.remindDays * 24 * 60 * 60 * 1000) continue
    const list = perUser.get(row.userId) ?? []
    list.push(row)
    perUser.set(row.userId, list)
  }

  let sent = 0
  let failed = 0

  for (const list of perUser.values()) {
    const first = list[0]!
    const items = list
      .map(
        (t) =>
          `<li><b>${escapeHtml(t.title)}</b> (${escapeHtml(t.courseName)})<br>${formatWib.format(new Date(t.dueAt))} WIB</li>`
      )
      .join('')

    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: 'Studify <onboarding@resend.dev>',
          to: [first.email],
          subject: `Pengingat: ${list.length} tugas mendekati tenggat`,
          html: `<p>Halo ${escapeHtml(first.name)},</p><p>Jangan lupa tugas ini:</p><ul>${items}</ul>`,
        }),
      })
      if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`)

      // Ditandai hanya kalau terkirim, supaya yang gagal dicoba lagi besok.
      // D1 membatasi jumlah parameter per query, jadi dipecah per 50.
      const sentAt = new Date().toISOString()
      const ids = list.map((t) => t.taskId)
      for (let i = 0; i < ids.length; i += 50) {
        await db
          .update(tasks)
          .set({ remindedAt: sentAt })
          .where(inArray(tasks.id, ids.slice(i, i + 50)))
      }
      sent += 1
    } catch (error) {
      failed += 1
      console.error(`Gagal mengirim pengingat untuk user ${first.userId}:`, error)
    }
  }

  console.log(`Pengingat: ${sent} email terkirim, ${failed} gagal`)
}
