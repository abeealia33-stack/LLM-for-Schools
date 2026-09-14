import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { assertActiveTeacher } from '@/lib/school/teachers'
import { schoolTeacherNames } from './classes'
import type { SubjectInput } from './validation'

export class SubjectTakenError extends Error {
  constructor(subject: string) {
    super(`This class already has ${subject}`)
  }
}

export class SubjectNotFoundError extends Error {
  constructor() {
    super('That subject was not found in this class')
  }
}

export type SubjectRow = { id: string; subject: string; teacherId: string; teacherName: string | null }

/** Reads with the caller's session (RLS). */
export async function listSubjects(
  supabase: SupabaseClient,
  klass: { id: string; schoolId: string },
): Promise<SubjectRow[]> {
  const [{ data, error }, teachers] = await Promise.all([
    supabase.from('class_subjects').select('id, subject, teacher_id').eq('class_id', klass.id),
    schoolTeacherNames(supabase, klass.schoolId),
  ])
  if (error) throw error
  const names = new Map(teachers.map((t) => [t.userId, t.fullName]))
  return data
    .map((r) => ({
      id: r.id as string,
      subject: r.subject as string,
      teacherId: r.teacher_id as string,
      teacherName: names.get(r.teacher_id) ?? null,
    }))
    .sort((a, b) => a.subject.localeCompare(b.subject, undefined, { sensitivity: 'base' }))
}

export async function addSubject(
  admin: SupabaseClient,
  klass: { id: string; schoolId: string },
  input: SubjectInput,
): Promise<string> {
  await assertActiveTeacher(admin, klass.schoolId, input.teacherId)
  const { data, error } = await admin
    .from('class_subjects')
    .insert({ school_id: klass.schoolId, class_id: klass.id, subject: input.subject, teacher_id: input.teacherId })
    .select('id')
    .single()
  if (error) {
    if (error.code === '23505') throw new SubjectTakenError(input.subject)
    throw error
  }
  return data.id
}

export async function removeSubject(admin: SupabaseClient, classId: string, subjectId: string): Promise<void> {
  const { data, error } = await admin
    .from('class_subjects')
    .delete()
    .eq('id', subjectId)
    .eq('class_id', classId)
    .select('id')
  if (error) throw error
  if (data.length === 0) throw new SubjectNotFoundError()
}
