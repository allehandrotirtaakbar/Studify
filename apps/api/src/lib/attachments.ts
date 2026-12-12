import { eq, type SQL } from 'drizzle-orm'
import type { createDb } from '../db'
import { attachments, courses, tasks } from '../db/schema'

// Ambil kunci R2 SEBELUM baris di D1 dihapus, karena cascade ikut menghapus metadatanya.
export async function findAttachmentKeys(db: ReturnType<typeof createDb>, where: SQL) {
  const rows = await db
    .select({ key: attachments.r2Key })
    .from(attachments)
    .innerJoin(tasks, eq(attachments.taskId, tasks.id))
    .innerJoin(courses, eq(tasks.courseId, courses.id))
    .where(where)
  return rows.map((row) => row.key)
}

export async function deleteObjects(bucket: R2Bucket, keys: string[]) {
  // R2 menerima maksimal 1000 kunci per panggilan
  for (let i = 0; i < keys.length; i += 1000) {
    await bucket.delete(keys.slice(i, i + 1000))
  }
}
