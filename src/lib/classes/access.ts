import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { AccountContext, Membership } from '@/lib/auth/home-path'

export type ClassRole = 'admin' | 'class_teacher' | 'subject_teacher'

export type ClassRecord = {
  id: string
  schoolId: string
  name: string
  academicYear: string | null
  classTeacherId: string | null
  archived: boolean
}

/**
 * How the signed-in account may act on a class, decided from the class row (loaded with the secret key)
 * and the account's active memberships. Returns null when they have no access.
 */
export async function classRoleFor(
  admin: SupabaseClient,
  ctx: AccountContext,
  classId: string,
): Promise<{ klass: ClassRecord; role: ClassRole; school: Membership } | null> {
  const { data, error } = await admin
    .from('classes')
    .select('id, school_id, name, academic_year, class_teacher_id, archived')
    .eq('id', classId)
    .maybeSingle()
  if (error) throw error
  if (!data) return null

  const klass: ClassRecord = {
    id: data.id,
    schoolId: data.school_id,
    name: data.name,
    academicYear: data.academic_year,
    classTeacherId: data.class_teacher_id,
    archived: data.archived,
  }
  const school = ctx.memberships.find((m) => m.schoolId === klass.schoolId && m.schoolStatus === 'active')
  if (!school) return null
  if (school.role === 'admin') return { klass, role: 'admin', school }
  if (school.role !== 'teacher') return null
  if (klass.classTeacherId === ctx.userId) return { klass, role: 'class_teacher', school }

  const { data: subjects, error: sErr } = await admin
    .from('class_subjects')
    .select('id')
    .eq('class_id', classId)
    .eq('teacher_id', ctx.userId)
    .limit(1)
  if (sErr) throw sErr
  return subjects.length > 0 ? { klass, role: 'subject_teacher', school } : null
}
