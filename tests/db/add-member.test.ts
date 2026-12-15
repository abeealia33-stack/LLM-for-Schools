import { afterAll, describe, expect, it } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import { adminClient, cleanupTestData, createTestSchool, createTestUser, signInAs, TEST_PREFIX } from './helpers'
import { addMember, MemberExistsError } from '@/lib/accounts/add-member'
import { AccountExistsError, ReservedEmailError } from '@/lib/accounts/create-account'
import { CrossSchoolAccountError, assertResettableBySchool, resetPassword } from '@/lib/accounts/security'

const DOMAIN = process.env.ACCOUNT_EMAIL_DOMAIN!
afterAll(cleanupTestData)

const email = () => `${TEST_PREFIX}${randomUUID().slice(0, 8)}@school.test`
const person = (over: Partial<{ email: string | null; fullName: string }> = {}) => ({
  fullName: 'Hina Khan', email: null as string | null, phone: null, usernameBase: 'hina', ...over,
})

async function canSignIn(authEmail: string, password: string) {
  const c = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false },
  })
  return (await c.auth.signInWithPassword({ email: authEmail, password })).error === null
}

describe('addMember', () => {
  it('creates a new account with a temporary password when the email is unknown', async () => {
    const school = await createTestSchool()
    const e = email()
    const r = await addMember(adminClient(), { schoolId: school.id, schoolSlug: school.slug, role: 'teacher', ...person({ email: e }) }, DOMAIN)
    expect(r).toMatchObject({ login: e, linked: false })
    expect(r.temporaryPassword).toEqual(expect.any(String))
    expect(await canSignIn(e, r.temporaryPassword!)).toBe(true)
  })

  it('creates a username account when no email is given', async () => {
    const school = await createTestSchool()
    const r = await addMember(adminClient(), { schoolId: school.id, schoolSlug: school.slug, role: 'teacher', ...person() }, DOMAIN)
    expect(r).toMatchObject({ login: `hina@${school.slug}`, linked: false })
  })

  it('links an existing account into a second school without a new password', async () => {
    const a = await createTestSchool()
    const b = await createTestSchool()
    const e = email()
    const first = await addMember(adminClient(), { schoolId: a.id, schoolSlug: a.slug, role: 'teacher', ...person({ email: e }) }, DOMAIN)

    const second = await addMember(adminClient(), { schoolId: b.id, schoolSlug: b.slug, role: 'admin', ...person({ email: e, fullName: 'Ignored' }) }, DOMAIN)
    expect(second).toEqual({ userId: first.userId, fullName: 'Hina Khan', login: e, temporaryPassword: null, linked: true })

    const { data } = await adminClient().from('memberships').select('school_id, role, active').eq('user_id', first.userId)
    expect(data).toHaveLength(2)
    expect(await canSignIn(e, first.temporaryPassword!)).toBe(true) // password unchanged
  })

  it('reactivates a removed member with the new role', async () => {
    const school = await createTestSchool()
    const e = email()
    const r = await addMember(adminClient(), { schoolId: school.id, schoolSlug: school.slug, role: 'teacher', ...person({ email: e }) }, DOMAIN)
    await adminClient().from('memberships').update({ active: false, can_create_classes: true }).eq('school_id', school.id).eq('user_id', r.userId)

    const again = await addMember(adminClient(), { schoolId: school.id, schoolSlug: school.slug, role: 'admin', ...person({ email: e }) }, DOMAIN)
    expect(again.linked).toBe(true)
    const { data } = await adminClient().from('memberships').select('role, active, can_create_classes').eq('school_id', school.id).eq('user_id', r.userId).single()
    expect(data).toEqual({ role: 'admin', active: true, can_create_classes: false })
  })

  it('refuses an active member, a super admin email, and reserved emails', async () => {
    const school = await createTestSchool()
    const e = email()
    await addMember(adminClient(), { schoolId: school.id, schoolSlug: school.slug, role: 'teacher', ...person({ email: e }) }, DOMAIN)
    await expect(addMember(adminClient(), { schoolId: school.id, schoolSlug: school.slug, role: 'teacher', ...person({ email: e }) }, DOMAIN))
      .rejects.toBeInstanceOf(MemberExistsError)

    const boss = await createTestUser({ superAdmin: true })
    await expect(addMember(adminClient(), { schoolId: school.id, schoolSlug: school.slug, role: 'teacher', ...person({ email: boss.email }) }, DOMAIN))
      .rejects.toBeInstanceOf(AccountExistsError)

    await expect(addMember(adminClient(), { schoolId: school.id, schoolSlug: school.slug, role: 'teacher', ...person({ email: `x@${DOMAIN}` }) }, DOMAIN))
      .rejects.toBeInstanceOf(ReservedEmailError)
  })
})

describe('resetPassword / assertResettableBySchool', () => {
  it('sets a new temporary password, forces a change, and revokes sessions', async () => {
    const school = await createTestSchool()
    const e = email()
    const r = await addMember(adminClient(), { schoolId: school.id, schoolSlug: school.slug, role: 'teacher', ...person({ email: e }) }, DOMAIN)
    const session = await signInAs({ id: r.userId, email: e, password: r.temporaryPassword! })
    await adminClient().from('profiles').update({ must_change_password: false }).eq('id', r.userId)

    const reset = await resetPassword(adminClient(), r.userId)
    expect(reset.login).toBe(e)
    expect(await canSignIn(e, reset.temporaryPassword)).toBe(true)
    expect((await session.auth.refreshSession()).error).not.toBeNull()
    const { data } = await adminClient().from('profiles').select('must_change_password').eq('id', r.userId).single()
    expect(data?.must_change_password).toBe(true)
  })

  it('allows only accounts used solely in this school', async () => {
    const a = await createTestSchool()
    const b = await createTestSchool()
    const e = email()
    const r = await addMember(adminClient(), { schoolId: a.id, schoolSlug: a.slug, role: 'teacher', ...person({ email: e }) }, DOMAIN)
    await expect(assertResettableBySchool(adminClient(), r.userId, a.id)).resolves.toBeUndefined()

    await addMember(adminClient(), { schoolId: b.id, schoolSlug: b.slug, role: 'teacher', ...person({ email: e }) }, DOMAIN)
    await expect(assertResettableBySchool(adminClient(), r.userId, a.id)).rejects.toBeInstanceOf(CrossSchoolAccountError)
  })
})
