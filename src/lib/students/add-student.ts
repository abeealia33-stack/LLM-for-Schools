import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { addMember, type MemberResult } from '@/lib/accounts/add-member'
import { bestEffort } from '@/lib/accounts/best-effort'
import { guardianUsernameBase, studentUsernameBase } from '@/lib/accounts/credentials'
import type { StudentInput } from '@/lib/classes/validation'

export type SlipAccount = { fullName: string; login: string; temporaryPassword: string }

export type StudentSlip = {
  studentId: string
  rollNo: string
  className: string
  student: SlipAccount
  guardian: SlipAccount
}

export class RollNoTakenError extends Error {
  constructor(rollNo: string) {
    super(`Roll number ${rollNo} is already used in this class`)
  }
}

function issued(r: MemberResult): SlipAccount {
  // Accounts without an email are always new, so a temporary password is always issued
  if (r.temporaryPassword === null) throw new Error(`Expected a new account for ${r.login}`)
  return { fullName: r.fullName, login: r.login, temporaryPassword: r.temporaryPassword }
}

export async function assertRollNoFree(admin: SupabaseClient, classId: string, rollNo: string): Promise<void> {
  const { data, error } = await admin.from('students').select('roll_no').eq('class_id', classId).eq('active', true)
  if (error) throw error
  if (data.some((s) => String(s.roll_no).toLowerCase() === rollNo.toLowerCase())) throw new RollNoTakenError(rollNo)
}

export async function addStudent(
  admin: SupabaseClient,
  klass: { id: string; schoolId: string; name: string },
  schoolSlug: string,
  input: StudentInput,
  accountDomain: string,
): Promise<StudentSlip> {
  await assertRollNoFree(admin, klass.id, input.rollNo)
  const base = studentUsernameBase(input.fullName, klass.name)
  const createdUserIds: string[] = []

  try {
    const studentAccount = await addMember(
      admin,
      {
        schoolId: klass.schoolId, schoolSlug, role: 'student',
        fullName: input.fullName, email: null, phone: null, usernameBase: base,
      },
      accountDomain,
    )
    createdUserIds.push(studentAccount.userId)

    const guardianAccount = await addMember(
      admin,
      {
        schoolId: klass.schoolId, schoolSlug, role: 'guardian',
        fullName: input.guardianName ?? `Guardian of ${input.fullName}`,
        email: null, phone: input.guardianPhone, usernameBase: guardianUsernameBase(base),
      },
      accountDomain,
    )
    createdUserIds.push(guardianAccount.userId)

    const { data: row, error } = await admin
      .from('students')
      .insert({
        school_id: klass.schoolId,
        class_id: klass.id,
        user_id: studentAccount.userId,
        full_name: input.fullName,
        roll_no: input.rollNo,
      })
      .select('id')
      .single()
    if (error) {
      if (error.code === '23505') throw new RollNoTakenError(input.rollNo)
      throw error
    }

    const { error: linkErr } = await admin
      .from('guardian_students')
      .insert({ school_id: klass.schoolId, guardian_user_id: guardianAccount.userId, student_id: row.id })
    if (linkErr) throw linkErr

    return {
      studentId: row.id,
      rollNo: input.rollNo,
      className: klass.name,
      student: issued(studentAccount),
      guardian: issued(guardianAccount),
    }
  } catch (e) {
    // Deleting the auth users cascades to profiles, memberships, the student row and the guardian link
    for (const userId of createdUserIds) {
      await bestEffort(`delete auth user ${userId}`, () => admin.auth.admin.deleteUser(userId))
    }
    throw e
  }
}
