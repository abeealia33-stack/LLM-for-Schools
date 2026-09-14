import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  addMember, adminClient, anonClient, cleanupTestData, createTestClass, createTestSchool, createTestStudent,
  createTestUser, signInAs, type TestUser,
} from './helpers'

let s1: { id: string }, s2: { id: string }, suspended: { id: string }
let c7b: { id: string }, c8: { id: string }, cS2: { id: string }, cSusp: { id: string }
let classTeacher: TestUser, subjectTeacher: TestUser, otherTeacher: TestUser, guardian: TestUser
let studentA: { user: TestUser; studentId: string }, studentB: { user: TestUser; studentId: string }
let studentC: { user: TestUser; studentId: string }
let subjectId: string
const c: Record<string, SupabaseClient> = {}

beforeAll(async () => {
  s1 = await createTestSchool()
  s2 = await createTestSchool()
  suspended = await createTestSchool({ status: 'suspended' })

  const admin1 = await createTestUser({ fullName: 'Admin One' })
  const admin2 = await createTestUser({ fullName: 'Admin Two' })
  classTeacher = await createTestUser({ fullName: 'Class Teacher' })
  subjectTeacher = await createTestUser({ fullName: 'Subject Teacher' })
  otherTeacher = await createTestUser({ fullName: 'Other Teacher' })
  guardian = await createTestUser({ fullName: 'Guardian' })
  const suspTeacher = await createTestUser({ fullName: 'Suspended Teacher' })
  await addMember(s1.id, admin1.id, 'admin')
  await addMember(s2.id, admin2.id, 'admin')
  await addMember(s1.id, classTeacher.id, 'teacher')
  await addMember(s1.id, subjectTeacher.id, 'teacher')
  await addMember(s1.id, otherTeacher.id, 'teacher')
  await addMember(s1.id, guardian.id, 'guardian')
  await addMember(suspended.id, suspTeacher.id, 'teacher')

  c7b = await createTestClass(s1.id, { name: 'Grade 7B', classTeacherId: classTeacher.id })
  c8 = await createTestClass(s1.id, { name: 'Grade 8' })
  cS2 = await createTestClass(s2.id)
  cSusp = await createTestClass(suspended.id, { classTeacherId: suspTeacher.id })

  const { data: subject, error } = await adminClient()
    .from('class_subjects')
    .insert({ school_id: s1.id, class_id: c7b.id, subject: 'Maths', teacher_id: subjectTeacher.id })
    .select('id')
    .single()
  if (error) throw error
  subjectId = subject.id

  studentA = await createTestStudent(s1.id, c7b.id, { rollNo: '1', guardianId: guardian.id })
  studentB = await createTestStudent(s1.id, c7b.id, { rollNo: '2' })
  studentC = await createTestStudent(s1.id, c8.id, { rollNo: '1' })

  c.admin1 = await signInAs(admin1)
  c.admin2 = await signInAs(admin2)
  c.classTeacher = await signInAs(classTeacher)
  c.subjectTeacher = await signInAs(subjectTeacher)
  c.otherTeacher = await signInAs(otherTeacher)
  c.guardian = await signInAs(guardian)
  c.studentA = await signInAs(studentA.user)
  c.suspTeacher = await signInAs(suspTeacher)
})

afterAll(cleanupTestData)

async function readIds(client: SupabaseClient, table: string, key = 'id', ids?: string[]) {
  let q = client.from(table).select(key)
  if (ids) q = q.in(key, ids)
  const { data, error } = await q
  if (error) throw error
  return ((data ?? []) as unknown as Record<string, string>[]).map((r) => r[key]).sort()
}

describe('classes RLS', () => {
  it('shows each role only the classes they may read', async () => {
    const all = [c7b.id, c8.id, cS2.id, cSusp.id]
    expect(await readIds(c.admin1, 'classes', 'id', all)).toEqual([c7b.id, c8.id].sort())
    expect(await readIds(c.admin2, 'classes', 'id', all)).toEqual([cS2.id])
    expect(await readIds(c.classTeacher, 'classes', 'id', all)).toEqual([c7b.id])
    expect(await readIds(c.subjectTeacher, 'classes', 'id', all)).toEqual([c7b.id])
    expect(await readIds(c.otherTeacher, 'classes', 'id', all)).toEqual([])
    expect(await readIds(c.studentA, 'classes', 'id', all)).toEqual([c7b.id])
    expect(await readIds(c.guardian, 'classes', 'id', all)).toEqual([c7b.id])
    expect(await readIds(c.suspTeacher, 'classes', 'id', all)).toEqual([])
  })

  it('shows class subjects to readers of the class only', async () => {
    expect(await readIds(c.subjectTeacher, 'class_subjects')).toEqual([subjectId])
    expect(await readIds(c.guardian, 'class_subjects')).toEqual([subjectId])
    expect(await readIds(c.otherTeacher, 'class_subjects')).toEqual([])
    expect(await readIds(c.admin2, 'class_subjects', 'id', [subjectId])).toEqual([])
  })
})

describe('students RLS', () => {
  it('shows students to admins, teachers of the class, the student and their guardian', async () => {
    const all = [studentA.studentId, studentB.studentId, studentC.studentId]
    expect(await readIds(c.admin1, 'students', 'id', all)).toEqual([...all].sort())
    expect(await readIds(c.admin2, 'students', 'id', all)).toEqual([])
    expect(await readIds(c.classTeacher, 'students', 'id', all)).toEqual([studentA.studentId, studentB.studentId].sort())
    expect(await readIds(c.subjectTeacher, 'students', 'id', all)).toEqual([studentA.studentId, studentB.studentId].sort())
    expect(await readIds(c.otherTeacher, 'students', 'id', all)).toEqual([])
    expect(await readIds(c.studentA, 'students', 'id', all)).toEqual([studentA.studentId])
    expect(await readIds(c.guardian, 'students', 'id', all)).toEqual([studentA.studentId])
  })

  it('shows guardian links to admins, teachers of the class and the guardian', async () => {
    expect(await readIds(c.guardian, 'guardian_students', 'student_id')).toEqual([studentA.studentId])
    expect(await readIds(c.classTeacher, 'guardian_students', 'student_id')).toEqual([studentA.studentId])
    expect(await readIds(c.admin1, 'guardian_students', 'student_id', [studentA.studentId])).toEqual([studentA.studentId])
    expect(await readIds(c.otherTeacher, 'guardian_students', 'student_id')).toEqual([])
    expect(await readIds(c.studentA, 'guardian_students', 'student_id')).toEqual([])
  })

  it('lets teachers of a class read its student and guardian profiles, but not colleagues', async () => {
    const targets = [studentA.user.id, guardian.id, otherTeacher.id]
    expect(await readIds(c.classTeacher, 'profiles', 'id', targets)).toEqual([studentA.user.id, guardian.id].sort())
    expect(await readIds(c.otherTeacher, 'profiles', 'id', targets)).toEqual([otherTeacher.id])
  })
})

describe('school_teachers()', () => {
  it('returns active teacher names to admins and teachers of that school only', async () => {
    const names = async (client: SupabaseClient) => {
      const { data, error } = await client.rpc('school_teachers', { p_school: s1.id })
      if (error) throw error
      return (data as { full_name: string }[]).map((r) => r.full_name)
    }
    expect(await names(c.classTeacher)).toEqual(['Class Teacher', 'Other Teacher', 'Subject Teacher'])
    expect(await names(c.admin1)).toHaveLength(3)
    expect(await names(c.admin2)).toEqual([])
    expect(await names(c.studentA)).toEqual([])
    expect((await anonClient().rpc('school_teachers', { p_school: s1.id })).error).not.toBeNull()
  })
})

describe('write denial', () => {
  it('signed-in users cannot write classes, subjects, students or guardian links', async () => {
    expect((await c.admin1.from('classes').insert({ school_id: s1.id, name: 'Hack' })).error).not.toBeNull()
    expect((await c.classTeacher.from('class_subjects').insert({
      school_id: s1.id, class_id: c7b.id, subject: 'Hack', teacher_id: classTeacher.id,
    })).error).not.toBeNull()
    expect((await c.classTeacher.from('students').update({ roll_no: '99' }).eq('id', studentA.studentId).select()).data ?? []).toEqual([])
    expect((await c.guardian.from('guardian_students').delete().eq('student_id', studentA.studentId).select()).data ?? []).toEqual([])
  })

  it('a subject or student must belong to a class of the same school', async () => {
    const { error } = await adminClient()
      .from('class_subjects')
      .insert({ school_id: s2.id, class_id: c7b.id, subject: 'Cross', teacher_id: classTeacher.id })
    expect(error?.code).toBe('23503')
  })

  it('enforces unique class names, subjects and roll numbers case-insensitively', async () => {
    expect((await adminClient().from('classes').insert({ school_id: s1.id, name: 'grade 7b' })).error?.code).toBe('23505')
    expect((await adminClient().from('class_subjects').insert({
      school_id: s1.id, class_id: c7b.id, subject: 'MATHS', teacher_id: classTeacher.id,
    })).error?.code).toBe('23505')
    await expect(createTestStudent(s1.id, c7b.id, { rollNo: '1' })).rejects.toMatchObject({ code: '23505' })
  })
})
