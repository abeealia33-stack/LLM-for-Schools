import { afterAll, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import {
  addMember as addTestMember, adminClient, cleanupTestData, createTestSchool, createTestUser, signInAs, TEST_PREFIX,
} from './helpers'
import {
  inviteTeacher, listTeachers, NotSchoolTeacherError, removeTeacher, resetTeacherPassword, setCanCreateClasses,
} from '@/lib/school/teachers'
import { CrossSchoolAccountError } from '@/lib/accounts/security'

const DOMAIN = process.env.ACCOUNT_EMAIL_DOMAIN!
afterAll(cleanupTestData)

async function schoolWithAdmin() {
  const school = await createTestSchool()
  const admin = await createTestUser({ fullName: 'School Admin' })
  await addTestMember(school.id, admin.id, 'admin')
  return { school, adminSession: await signInAs(admin), adminUser: admin }
}

describe('teachers service', () => {
  it('invites a username teacher and lists them for the school admin via RLS', async () => {
    const { school, adminSession } = await schoolWithAdmin()
    const invited = await inviteTeacher(adminClient(), school, { fullName: 'Hina Khan', email: null, phone: '0300' }, DOMAIN)
    expect(invited.login).toBe(`hina.khan@${school.slug}`)

    expect(await listTeachers(adminSession, school.id)).toEqual([
      { userId: invited.userId, fullName: 'Hina Khan', login: `hina.khan@${school.slug}`, phone: '0300', canCreateClasses: false },
    ])
  })

  it('toggles can-create-classes and removes a teacher', async () => {
    const { school, adminSession } = await schoolWithAdmin()
    const t = await inviteTeacher(adminClient(), school, { fullName: 'Asad Ali', email: null, phone: null }, DOMAIN)

    await setCanCreateClasses(adminClient(), school.id, t.userId, true)
    expect((await listTeachers(adminSession, school.id))[0].canCreateClasses).toBe(true)

    await removeTeacher(adminClient(), school.id, t.userId)
    expect(await listTeachers(adminSession, school.id)).toEqual([])
    await expect(setCanCreateClasses(adminClient(), school.id, t.userId, true)).rejects.toBeInstanceOf(NotSchoolTeacherError)
  })

  it('refuses targets that are not active teachers of this school', async () => {
    const { school, adminUser } = await schoolWithAdmin()
    const other = await createTestSchool()
    const outsider = await inviteTeacher(adminClient(), other, { fullName: 'Outsider', email: null, phone: null }, DOMAIN)

    await expect(removeTeacher(adminClient(), school.id, outsider.userId)).rejects.toBeInstanceOf(NotSchoolTeacherError)
    await expect(resetTeacherPassword(adminClient(), school.id, adminUser.id)).rejects.toBeInstanceOf(NotSchoolTeacherError)
  })

  it('resets a teacher used only here, but not one shared with another school', async () => {
    const { school } = await schoolWithAdmin()
    const solo = await inviteTeacher(adminClient(), school, { fullName: 'Solo Teacher', email: null, phone: null }, DOMAIN)
    const reset = await resetTeacherPassword(adminClient(), school.id, solo.userId)
    expect(reset.login).toBe(solo.login)

    const email = `${TEST_PREFIX}${randomUUID().slice(0, 8)}@school.test`
    const shared = await inviteTeacher(adminClient(), school, { fullName: 'Shared', email, phone: null }, DOMAIN)
    await inviteTeacher(adminClient(), await createTestSchool(), { fullName: 'Shared', email, phone: null }, DOMAIN)
    await expect(resetTeacherPassword(adminClient(), school.id, shared.userId)).rejects.toBeInstanceOf(CrossSchoolAccountError)
  })
})
