import { afterAll, describe, expect, it } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import {
  addMember, adminClient, cleanupTestData, createTestClass, createTestSchool, createTestUser, signInAs,
} from './helpers'
import { addStudent, RollNoTakenError } from '@/lib/students/add-student'
import {
  listClassStudents, removeStudent, resetGuardianPassword, resetStudentPassword, StudentNotInClassError,
} from '@/lib/students/students'
import { resolveLoginEmail } from '@/lib/auth/login-identifier'

const DOMAIN = process.env.ACCOUNT_EMAIL_DOMAIN!
afterAll(cleanupTestData)

async function canSignIn(login: string, password: string) {
  const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false },
  })
  const { error } = await client.auth.signInWithPassword({ email: resolveLoginEmail(login, DOMAIN)!.email, password })
  return error === null
}

async function setup() {
  const school = await createTestSchool()
  const teacher = await createTestUser({ fullName: 'Class Teacher' })
  await addMember(school.id, teacher.id, 'teacher')
  const created = await createTestClass(school.id, { name: 'Grade 7B', classTeacherId: teacher.id })
  const klass = { id: created.id, schoolId: school.id, name: created.name }
  const add = (fullName: string, rollNo: string, guardian: { name?: string; phone?: string } = {}) =>
    addStudent(adminClient(), klass, school.slug, {
      fullName, rollNo, guardianName: guardian.name ?? null, guardianPhone: guardian.phone ?? null,
    }, DOMAIN)
  return { school, teacher, klass, add }
}

async function membershipActive(schoolId: string, userId: string) {
  const { data } = await adminClient().from('memberships').select('active').eq('school_id', schoolId).eq('user_id', userId).single()
  return data?.active
}

describe('addStudent', () => {
  it('creates a student and a guardian account, linked, with slip logins that work', async () => {
    const { school, klass, add } = await setup()
    const slip = await add('Ali Khan', '1')

    expect(slip).toMatchObject({
      rollNo: '1',
      className: 'Grade 7B',
      student: { fullName: 'Ali Khan', login: `ali.7b@${school.slug}` },
      guardian: { fullName: 'Guardian of Ali Khan', login: `ali.7b.parent@${school.slug}` },
    })
    expect(await canSignIn(slip.student.login, slip.student.temporaryPassword)).toBe(true)
    expect(await canSignIn(slip.guardian.login, slip.guardian.temporaryPassword)).toBe(true)

    const { data: student } = await adminClient()
      .from('students').select('school_id, class_id, user_id, full_name, roll_no, active').eq('id', slip.studentId).single()
    expect(student).toMatchObject({ school_id: school.id, class_id: klass.id, full_name: 'Ali Khan', roll_no: '1', active: true })

    const { data: link } = await adminClient()
      .from('guardian_students').select('guardian_user_id').eq('student_id', slip.studentId).single()
    const { data: roles } = await adminClient()
      .from('memberships').select('user_id, role').eq('school_id', school.id).in('user_id', [student!.user_id, link!.guardian_user_id])
    expect(new Set(roles!.map((r) => r.role))).toEqual(new Set(['student', 'guardian']))
  })

  it('uses the given guardian name and phone, and numbers repeated usernames', async () => {
    const { school, add } = await setup()
    await add('Ali Khan', '1')
    const second = await add('Ali Raza', '2', { name: 'Imran Raza', phone: '0300 1112223' })
    expect(second.student.login).toBe(`ali.7b2@${school.slug}`)
    expect(second.guardian).toMatchObject({ fullName: 'Imran Raza', login: `ali.7b.parent2@${school.slug}` })

    const { data } = await adminClient().from('profiles').select('phone').eq('username', second.guardian.login).single()
    expect(data?.phone).toBe('0300 1112223')
  })

  it('refuses a roll number already used in the class, without creating accounts', async () => {
    const { school, add } = await setup()
    await add('Sara Ahmed', 'A1')
    await expect(add('Sana Ahmed', 'a1')).rejects.toBeInstanceOf(RollNoTakenError)

    const { count } = await adminClient()
      .from('profiles').select('id', { count: 'exact', head: true }).like('username', `%@${school.slug}`)
    expect(count).toBe(2)
  })
})

describe('listClassStudents', () => {
  it('lists active students with guardian logins for the class teacher, sorted by roll number', async () => {
    const { teacher, klass, add } = await setup()
    const ten = await add('Zain Ali', '10')
    const two = await add('Hamza Ali', '2')

    const rows = await listClassStudents(await signInAs(teacher), klass.id)
    expect(rows.map((r) => [r.rollNo, r.fullName, r.login, r.guardian?.login])).toEqual([
      ['2', 'Hamza Ali', two.student.login, two.guardian.login],
      ['10', 'Zain Ali', ten.student.login, ten.guardian.login],
    ])
  })
})

describe('removeStudent', () => {
  it('deactivates the student, and the guardian once they have no other active child', async () => {
    const { school, klass, add } = await setup()
    const first = await add('Ali Khan', '1')
    const sibling = await add('Aisha Khan', '2')

    const guardianOf = async (studentId: string) =>
      (await adminClient().from('guardian_students').select('guardian_user_id').eq('student_id', studentId).single()).data!.guardian_user_id as string
    const userOf = async (studentId: string) =>
      (await adminClient().from('students').select('user_id').eq('id', studentId).single()).data!.user_id as string

    // Link the sibling to the first guardian, as Plan 4's sibling linking will
    const guardianId = await guardianOf(first.studentId)
    await adminClient().from('guardian_students').update({ guardian_user_id: guardianId }).eq('student_id', sibling.studentId)

    await removeStudent(adminClient(), klass.id, first.studentId)
    expect(await membershipActive(school.id, await userOf(first.studentId))).toBe(false)
    expect(await membershipActive(school.id, guardianId)).toBe(true)

    await removeStudent(adminClient(), klass.id, sibling.studentId)
    expect(await membershipActive(school.id, guardianId)).toBe(false)

    await expect(removeStudent(adminClient(), klass.id, first.studentId)).rejects.toBeInstanceOf(StudentNotInClassError)
    await expect(add('New Ali', '1')).resolves.toMatchObject({ rollNo: '1' })
  })
})

describe('password resets', () => {
  it('resets student and guardian passwords for students of the class only', async () => {
    const { school, add, klass } = await setup()
    const slip = await add('Ali Khan', '1')

    const student = await resetStudentPassword(adminClient(), klass.id, slip.studentId)
    expect(student.login).toBe(slip.student.login)
    expect(await canSignIn(student.login, student.temporaryPassword)).toBe(true)

    const guardian = await resetGuardianPassword(adminClient(), klass.id, slip.studentId)
    expect(guardian.login).toBe(slip.guardian.login)
    expect(await canSignIn(guardian.login, guardian.temporaryPassword)).toBe(true)

    const otherClass = await createTestClass(school.id)
    await expect(resetStudentPassword(adminClient(), otherClass.id, slip.studentId)).rejects.toBeInstanceOf(StudentNotInClassError)
  })
})
