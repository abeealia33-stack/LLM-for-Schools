import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { assertResettableBySchool, resetPassword } from '@/lib/accounts/security'

export type StudentRow = {
  id: string
  userId: string
  fullName: string
  rollNo: string
  login: string
  guardian: { userId: string; fullName: string; login: string } | null
}

export class StudentNotInClassError extends Error {
  constructor() {
    super('That student is not in this class')
  }
}

export class NoGuardianError extends Error {
  constructor() {
    super('This student has no guardian account')
  }
}

/** Reads with the caller's session (RLS: admins and teachers of the class). */
export async function listClassStudents(supabase: SupabaseClient, classId: string): Promise<StudentRow[]> {
  const { data: students, error } = await supabase
    .from('students')
    .select('id, user_id, full_name, roll_no')
    .eq('class_id', classId)
    .eq('active', true)
  if (error) throw error
  if (students.length === 0) return []

  const { data: links, error: lErr } = await supabase
    .from('guardian_students')
    .select('student_id, guardian_user_id')
    .in('student_id', students.map((s) => s.id))
  if (lErr) throw lErr

  const userIds = [...new Set([...students.map((s) => s.user_id), ...links.map((l) => l.guardian_user_id)])]
  const { data: profiles, error: pErr } = await supabase
    .from('profiles')
    .select('id, full_name, email, username')
    .in('id', userIds)
  if (pErr) throw pErr

  const profileById = new Map(profiles.map((p) => [p.id as string, p]))
  const guardianByStudent = new Map(links.map((l) => [l.student_id as string, l.guardian_user_id as string]))
  const loginOf = (id: string) => {
    const p = profileById.get(id)
    return p ? ((p.email ?? p.username) as string) : ''
  }

  return students
    .map((s) => {
      const guardianId = guardianByStudent.get(s.id)
      const guardianProfile = guardianId ? profileById.get(guardianId) : undefined
      return {
        id: s.id as string,
        userId: s.user_id as string,
        fullName: s.full_name as string,
        rollNo: s.roll_no as string,
        login: loginOf(s.user_id),
        guardian: guardianId && guardianProfile
          ? { userId: guardianId, fullName: guardianProfile.full_name as string, login: loginOf(guardianId) }
          : null,
      }
    })
    .sort((a, b) => a.rollNo.localeCompare(b.rollNo, undefined, { numeric: true, sensitivity: 'base' }))
}

async function activeStudentInClass(admin: SupabaseClient, classId: string, studentId: string) {
  const { data, error } = await admin
    .from('students')
    .select('user_id, school_id')
    .eq('id', studentId)
    .eq('class_id', classId)
    .eq('active', true)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new StudentNotInClassError()

  const { data: link, error: lErr } = await admin
    .from('guardian_students')
    .select('guardian_user_id')
    .eq('student_id', studentId)
    .maybeSingle()
  if (lErr) throw lErr
  return {
    userId: data.user_id as string,
    schoolId: data.school_id as string,
    guardianUserId: (link?.guardian_user_id as string | undefined) ?? null,
  }
}

async function deactivateMembership(admin: SupabaseClient, schoolId: string, userId: string) {
  const { error } = await admin.from('memberships').update({ active: false }).eq('school_id', schoolId).eq('user_id', userId)
  if (error) throw error
}

export async function removeStudent(admin: SupabaseClient, classId: string, studentId: string): Promise<void> {
  const student = await activeStudentInClass(admin, classId, studentId)

  const { error } = await admin.from('students').update({ active: false }).eq('id', studentId)
  if (error) throw error
  await deactivateMembership(admin, student.schoolId, student.userId)

  if (student.guardianUserId) {
    const { data: links, error: lErr } = await admin
      .from('guardian_students')
      .select('student_id')
      .eq('guardian_user_id', student.guardianUserId)
    if (lErr) throw lErr
    const otherIds = links.map((l) => l.student_id as string).filter((id) => id !== studentId)

    let hasActiveChild = false
    if (otherIds.length > 0) {
      const { count, error: cErr } = await admin
        .from('students')
        .select('id', { count: 'exact', head: true })
        .in('id', otherIds)
        .eq('active', true)
      if (cErr) throw cErr
      hasActiveChild = (count ?? 0) > 0
    }
    // A guardian with no remaining active child cannot log in (spec §9)
    if (!hasActiveChild) await deactivateMembership(admin, student.schoolId, student.guardianUserId)
  }
}

export async function resetStudentPassword(
  admin: SupabaseClient,
  classId: string,
  studentId: string,
): Promise<{ login: string; temporaryPassword: string }> {
  const student = await activeStudentInClass(admin, classId, studentId)
  await assertResettableBySchool(admin, student.userId, student.schoolId)
  return resetPassword(admin, student.userId)
}

export async function resetGuardianPassword(
  admin: SupabaseClient,
  classId: string,
  studentId: string,
): Promise<{ login: string; temporaryPassword: string }> {
  const student = await activeStudentInClass(admin, classId, studentId)
  if (!student.guardianUserId) throw new NoGuardianError()
  await assertResettableBySchool(admin, student.guardianUserId, student.schoolId)
  return resetPassword(admin, student.guardianUserId)
}
