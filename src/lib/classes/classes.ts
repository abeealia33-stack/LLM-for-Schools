import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { assertActiveTeacher } from '@/lib/school/teachers'
import type { ClassInput } from './validation'

export class ClassNameTakenError extends Error {
  constructor(name: string) {
    super(`A class named "${name}" already exists`)
  }
}

export type TeacherName = { userId: string; fullName: string }

export type ClassSummary = {
  id: string
  name: string
  academicYear: string | null
  classTeacherId: string | null
  classTeacherName: string | null
  studentCount: number
  mySubjects: string[]
}

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })

/** Active teachers of the school; empty unless the caller is an admin or teacher there. */
export async function schoolTeacherNames(supabase: SupabaseClient, schoolId: string): Promise<TeacherName[]> {
  const { data, error } = await supabase.rpc('school_teachers', { p_school: schoolId })
  if (error) throw error
  return (data as { user_id: string; full_name: string }[]).map((r) => ({ userId: r.user_id, fullName: r.full_name }))
}

export async function createClass(admin: SupabaseClient, schoolId: string, input: ClassInput): Promise<string> {
  if (input.classTeacherId) await assertActiveTeacher(admin, schoolId, input.classTeacherId)
  const { data: school, error: sErr } = await admin.from('schools').select('academic_year').eq('id', schoolId).single()
  if (sErr) throw sErr

  const { data, error } = await admin
    .from('classes')
    .insert({
      school_id: schoolId,
      name: input.name,
      class_teacher_id: input.classTeacherId,
      academic_year: school.academic_year,
    })
    .select('id')
    .single()
  if (error) {
    if (error.code === '23505') throw new ClassNameTakenError(input.name)
    throw error
  }
  return data.id
}

export async function updateClass(
  admin: SupabaseClient,
  klass: { id: string; schoolId: string },
  input: ClassInput,
): Promise<void> {
  if (input.classTeacherId) await assertActiveTeacher(admin, klass.schoolId, input.classTeacherId)
  const { error } = await admin
    .from('classes')
    .update({ name: input.name, class_teacher_id: input.classTeacherId })
    .eq('id', klass.id)
    .eq('school_id', klass.schoolId)
  if (error) {
    if (error.code === '23505') throw new ClassNameTakenError(input.name)
    throw error
  }
}

/** Reads with the caller's session, so RLS returns only the classes they may see. */
export async function listClasses(supabase: SupabaseClient, schoolId: string, userId: string): Promise<ClassSummary[]> {
  const { data: classes, error } = await supabase
    .from('classes')
    .select('id, name, academic_year, class_teacher_id')
    .eq('school_id', schoolId)
    .eq('archived', false)
  if (error) throw error
  if (classes.length === 0) return []

  const classIds = classes.map((c) => c.id as string)
  const [counts, mySubjects, teachers] = await Promise.all([
    Promise.all(
      classIds.map(async (id) => {
        const { count, error: cErr } = await supabase
          .from('students')
          .select('id', { count: 'exact', head: true })
          .eq('class_id', id)
          .eq('active', true)
        if (cErr) throw cErr
        return [id, count ?? 0] as const
      }),
    ),
    supabase.from('class_subjects').select('class_id, subject').in('class_id', classIds).eq('teacher_id', userId),
    schoolTeacherNames(supabase, schoolId),
  ])
  if (mySubjects.error) throw mySubjects.error

  const countById = new Map(counts)
  const teacherById = new Map(teachers.map((t) => [t.userId, t.fullName]))
  return classes
    .map((c) => ({
      id: c.id as string,
      name: c.name as string,
      academicYear: c.academic_year as string | null,
      classTeacherId: c.class_teacher_id as string | null,
      classTeacherName: c.class_teacher_id ? (teacherById.get(c.class_teacher_id) ?? null) : null,
      studentCount: countById.get(c.id) ?? 0,
      mySubjects: mySubjects.data
        .filter((s) => s.class_id === c.id)
        .map((s) => s.subject as string)
        .sort(byName),
    }))
    .sort((a, b) => byName(a.name, b.name))
}
