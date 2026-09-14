import 'server-only'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { requireAccount } from '@/lib/auth/guards'
import { createAdminClient } from '@/lib/supabase/admin'
import { classRoleFor, type ClassRole } from './access'

export const CLASS_MANAGERS: ClassRole[] = ['admin', 'class_teacher']
export const CLASS_READERS: ClassRole[] = ['admin', 'class_teacher', 'subject_teacher']

/** Guards class pages and actions. Unknown classes and classes the account may not use are a 404. */
export async function requireClassRole(classId: string, roles: ClassRole[]) {
  const ctx = await requireAccount()
  if (!z.uuid().safeParse(classId).success) notFound()
  const access = await classRoleFor(createAdminClient(), ctx, classId)
  if (!access || !roles.includes(access.role)) notFound()
  return { ctx, ...access }
}
