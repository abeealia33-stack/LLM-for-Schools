import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { bestEffort } from '@/lib/accounts/best-effort'
import { addMember, type MemberResult } from '@/lib/accounts/add-member'
import { resetPassword } from '@/lib/accounts/security'
import type { AdminAccountInput, NewSchoolInput } from './validation'

export class SlugTakenError extends Error {
  constructor(slug: string) {
    super(`The address "${slug}" is already used by another school`)
  }
}
export class LastAdminError extends Error {
  constructor() {
    super('A school must keep at least one admin. Add a new admin first.')
  }
}
export class NotSchoolAdminError extends Error {
  constructor() {
    super('That person is not an admin of this school')
  }
}

export async function createSchoolWithAdmin(
  admin: SupabaseClient,
  input: NewSchoolInput,
  accountDomain: string,
  leadId?: string,
): Promise<{ schoolId: string; credentials: MemberResult }> {
  const { data: school, error } = await admin
    .from('schools')
    .insert({
      name: input.name,
      slug: input.slug,
      city: input.city,
      contact_name: input.contactName,
      contact_phone: input.contactPhone,
      time_zone: input.timeZone,
    })
    .select('id')
    .single()
  if (error) {
    if (error.code === '23505') throw new SlugTakenError(input.slug)
    throw error
  }

  try {
    const credentials = await addMember(
      admin,
      { ...input.admin, schoolId: school.id, schoolSlug: input.slug, role: 'admin', usernameBase: 'admin' },
      accountDomain,
    )
    // SA-14: the lead and the school each link to the other from here on.
    if (leadId) {
      const { error: lErr } = await admin
        .from('leads')
        .update({ school_id: school.id })
        .eq('id', leadId)
      if (lErr) throw lErr
    }
    return { schoolId: school.id, credentials }
  } catch (e) {
    // addMember removes any account it created; the membership cascades with the school
    await bestEffort(`delete school ${school.id}`, () => admin.from('schools').delete().eq('id', school.id))
    throw e
  }
}

export async function addSchoolAdmin(
  admin: SupabaseClient,
  schoolId: string,
  input: AdminAccountInput,
  accountDomain: string,
): Promise<MemberResult> {
  const { data: school, error } = await admin.from('schools').select('slug').eq('id', schoolId).single()
  if (error) throw error
  return addMember(
    admin,
    { ...input, schoolId, schoolSlug: school.slug, role: 'admin', usernameBase: 'admin' },
    accountDomain,
  )
}

async function activeAdminIds(admin: SupabaseClient, schoolId: string): Promise<string[]> {
  const { data, error } = await admin
    .from('memberships')
    .select('user_id')
    .eq('school_id', schoolId)
    .eq('role', 'admin')
    .eq('active', true)
  if (error) throw error
  return data.map((r) => r.user_id)
}

export async function removeSchoolAdmin(admin: SupabaseClient, schoolId: string, userId: string) {
  const ids = await activeAdminIds(admin, schoolId)
  if (!ids.includes(userId)) throw new NotSchoolAdminError()
  if (ids.length <= 1) throw new LastAdminError()
  const { error } = await admin
    .from('memberships')
    .update({ active: false })
    .eq('school_id', schoolId)
    .eq('user_id', userId)
  if (error) throw error
}

export async function resetSchoolAdminPassword(
  admin: SupabaseClient,
  schoolId: string,
  userId: string,
): Promise<{ login: string; temporaryPassword: string }> {
  if (!(await activeAdminIds(admin, schoolId)).includes(userId)) throw new NotSchoolAdminError()
  return resetPassword(admin, userId)
}

export async function setSchoolStatus(
  admin: SupabaseClient,
  schoolId: string,
  status: 'active' | 'suspended',
) {
  const { error } = await admin.from('schools').update({ status }).eq('id', schoolId)
  if (error) throw error
}
