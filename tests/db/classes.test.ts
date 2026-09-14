import { afterAll, describe, expect, it } from 'vitest'
import {
  addMember, adminClient, cleanupTestData, createTestClass, createTestSchool, createTestStudent, createTestUser, signInAs,
} from './helpers'
import { classRoleFor } from '@/lib/classes/access'
import { ClassNameTakenError, createClass, listClasses, updateClass } from '@/lib/classes/classes'
import { addSubject, listSubjects, removeSubject, SubjectNotFoundError, SubjectTakenError } from '@/lib/classes/subjects'
import { NotSchoolTeacherError } from '@/lib/school/teachers'
import type { AccountContext, Role } from '@/lib/auth/home-path'

afterAll(cleanupTestData)

function ctx(userId: string, memberships: { schoolId: string; role: Role; status?: 'active' | 'suspended' }[]): AccountContext {
  return {
    userId, fullName: 'Test', isSuperAdmin: false, mustChangePassword: false,
    memberships: memberships.map((m) => ({
      schoolId: m.schoolId, schoolName: 'School', schoolSlug: 'school', schoolStatus: m.status ?? 'active',
      role: m.role, canCreateClasses: false,
    })),
  }
}

async function schoolWithTeachers() {
  const school = await createTestSchool()
  await adminClient().from('schools').update({ academic_year: '2026-27' }).eq('id', school.id)
  const admin = await createTestUser({ fullName: 'Admin' })
  const t1 = await createTestUser({ fullName: 'Bilal Teacher' })
  const t2 = await createTestUser({ fullName: 'Asma Teacher' })
  await addMember(school.id, admin.id, 'admin')
  await addMember(school.id, t1.id, 'teacher')
  await addMember(school.id, t2.id, 'teacher')
  return { school, admin, t1, t2 }
}

describe('createClass / updateClass', () => {
  it('creates a class with the school academic year and a class teacher', async () => {
    const { school, t1 } = await schoolWithTeachers()
    const id = await createClass(adminClient(), school.id, { name: 'Grade 7B', classTeacherId: t1.id })
    const { data } = await adminClient()
      .from('classes').select('school_id, name, academic_year, class_teacher_id, archived').eq('id', id).single()
    expect(data).toEqual({ school_id: school.id, name: 'Grade 7B', academic_year: '2026-27', class_teacher_id: t1.id, archived: false })
  })

  it('rejects duplicate names and class teachers who are not teachers here', async () => {
    const { school } = await schoolWithTeachers()
    await createClass(adminClient(), school.id, { name: 'Grade 7B', classTeacherId: null })
    await expect(createClass(adminClient(), school.id, { name: 'grade 7b', classTeacherId: null }))
      .rejects.toBeInstanceOf(ClassNameTakenError)

    const other = await schoolWithTeachers()
    await expect(createClass(adminClient(), school.id, { name: 'Grade 9', classTeacherId: other.t1.id }))
      .rejects.toBeInstanceOf(NotSchoolTeacherError)
  })

  it('renames a class and changes its class teacher', async () => {
    const { school, t1, t2 } = await schoolWithTeachers()
    const id = await createClass(adminClient(), school.id, { name: 'Grade 7B', classTeacherId: t1.id })
    await createClass(adminClient(), school.id, { name: 'Grade 8', classTeacherId: null })

    await updateClass(adminClient(), { id, schoolId: school.id }, { name: 'Grade 7 Blue', classTeacherId: t2.id })
    const { data } = await adminClient().from('classes').select('name, class_teacher_id').eq('id', id).single()
    expect(data).toEqual({ name: 'Grade 7 Blue', class_teacher_id: t2.id })

    await expect(updateClass(adminClient(), { id, schoolId: school.id }, { name: 'Grade 8', classTeacherId: null }))
      .rejects.toBeInstanceOf(ClassNameTakenError)
  })
})

describe('classRoleFor', () => {
  it('resolves admin, class teacher, subject teacher, or no access', async () => {
    const { school, admin, t1, t2 } = await schoolWithTeachers()
    const klass = await createTestClass(school.id, { classTeacherId: t1.id })
    const outsider = await createTestUser()
    await addMember(school.id, outsider.id, 'teacher')
    const a = adminClient()

    expect((await classRoleFor(a, ctx(admin.id, [{ schoolId: school.id, role: 'admin' }]), klass.id))?.role).toBe('admin')
    expect((await classRoleFor(a, ctx(t1.id, [{ schoolId: school.id, role: 'teacher' }]), klass.id))?.role).toBe('class_teacher')
    expect(await classRoleFor(a, ctx(t2.id, [{ schoolId: school.id, role: 'teacher' }]), klass.id)).toBeNull()

    await addSubject(a, { id: klass.id, schoolId: school.id }, { subject: 'Maths', teacherId: t2.id })
    const subjectRole = await classRoleFor(a, ctx(t2.id, [{ schoolId: school.id, role: 'teacher' }]), klass.id)
    expect(subjectRole).toMatchObject({ role: 'subject_teacher', klass: { id: klass.id, schoolId: school.id }, school: { schoolId: school.id } })

    const otherSchool = await createTestSchool()
    expect(await classRoleFor(a, ctx(admin.id, [{ schoolId: otherSchool.id, role: 'admin' }]), klass.id)).toBeNull()
    expect(await classRoleFor(a, ctx(admin.id, [{ schoolId: school.id, role: 'admin', status: 'suspended' }]), klass.id)).toBeNull()
    expect(await classRoleFor(a, ctx(admin.id, [{ schoolId: school.id, role: 'student' }]), klass.id)).toBeNull()
    expect(await classRoleFor(a, ctx(admin.id, [{ schoolId: school.id, role: 'admin' }]), '00000000-0000-4000-8000-000000000000')).toBeNull()
  })
})

describe('listClasses', () => {
  it('lists what RLS allows, with student counts, class teacher names and my subjects', async () => {
    const { school, admin, t1, t2 } = await schoolWithTeachers()
    const c7 = await createTestClass(school.id, { name: 'Grade 7B', classTeacherId: t1.id })
    const c10 = await createTestClass(school.id, { name: 'Grade 10' })
    await addSubject(adminClient(), { id: c10.id, schoolId: school.id }, { subject: 'Maths', teacherId: t1.id })
    await addSubject(adminClient(), { id: c10.id, schoolId: school.id }, { subject: 'Art', teacherId: t1.id })
    await createTestStudent(school.id, c7.id, { rollNo: '1' })
    await createTestStudent(school.id, c7.id, { rollNo: '2' })

    const asTeacher = await listClasses(await signInAs(t1), school.id, t1.id)
    expect(asTeacher).toEqual([
      { id: c7.id, name: 'Grade 7B', academicYear: null, classTeacherId: t1.id, classTeacherName: 'Bilal Teacher', studentCount: 2, mySubjects: [] },
      { id: c10.id, name: 'Grade 10', academicYear: null, classTeacherId: null, classTeacherName: null, studentCount: 0, mySubjects: ['Art', 'Maths'] },
    ])

    expect(await listClasses(await signInAs(t2), school.id, t2.id)).toEqual([])
    expect((await listClasses(await signInAs(admin), school.id, admin.id)).map((c) => c.name)).toEqual(['Grade 7B', 'Grade 10'])
  })
})

describe('subjects', () => {
  it('adds, lists and removes subjects with checks', async () => {
    const { school, t1, t2 } = await schoolWithTeachers()
    const klass = await createTestClass(school.id, { classTeacherId: t1.id })
    const k = { id: klass.id, schoolId: school.id }

    const mathsId = await addSubject(adminClient(), k, { subject: 'Maths', teacherId: t2.id })
    await addSubject(adminClient(), k, { subject: 'English', teacherId: t1.id })
    await expect(addSubject(adminClient(), k, { subject: 'maths', teacherId: t1.id })).rejects.toBeInstanceOf(SubjectTakenError)

    const outsider = (await schoolWithTeachers()).t1
    await expect(addSubject(adminClient(), k, { subject: 'Art', teacherId: outsider.id })).rejects.toBeInstanceOf(NotSchoolTeacherError)

    expect(await listSubjects(await signInAs(t1), k)).toEqual([
      { id: expect.any(String), subject: 'English', teacherId: t1.id, teacherName: 'Bilal Teacher' },
      { id: mathsId, subject: 'Maths', teacherId: t2.id, teacherName: 'Asma Teacher' },
    ])

    await removeSubject(adminClient(), klass.id, mathsId)
    await expect(removeSubject(adminClient(), klass.id, mathsId)).rejects.toBeInstanceOf(SubjectNotFoundError)
    expect((await listSubjects(await signInAs(t1), k)).map((s) => s.subject)).toEqual(['English'])
  })
})
