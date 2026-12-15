import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Role } from '@/lib/auth/home-path'
import { bestEffort } from './best-effort'
import { AccountExistsError, assertNotReservedEmail, createAccount } from './create-account'

export type MemberResult = {
  userId: string
  fullName: string
  login: string
  /** null when an existing account was linked; they keep their current password */
  temporaryPassword: string | null
  linked: boolean
}

const ROLE_LABEL: Record<Role, string> = {
  admin: 'an admin',
  teacher: 'a teacher',
  student: 'a student',
  guardian: 'a guardian',
}

export class MemberExistsError extends Error {
  constructor(role: Role) {
    super(`This person is already ${ROLE_LABEL[role]} in this school`)
  }
}

export async function addMember(
  admin: SupabaseClient,
  input: {
    schoolId: string
    schoolSlug: string
    role: Role
    fullName: string
    email: string | null
    phone: string | null
    usernameBase: string
  },
  accountDomain: string,
): Promise<MemberResult> {
  if (input.email) {
    assertNotReservedEmail(input.email, accountDomain)
    const { data: existing, error } = await admin
      .from('profiles')
      .select('id, full_name, is_super_admin')
      .eq('email', input.email)
      .maybeSingle()
    if (error) throw error

    if (existing) {
      if (existing.is_super_admin) throw new AccountExistsError(input.email)
      const { data: membership, error: mErr } = await admin
        .from('memberships')
        .select('role, active')
        .eq('school_id', input.schoolId)
        .eq('user_id', existing.id)
        .maybeSingle()
      if (mErr) throw mErr
      if (membership?.active) throw new MemberExistsError(membership.role)

      const { error: writeErr } = membership
        ? await admin
            .from('memberships')
            .update({ role: input.role, active: true, can_create_classes: false })
            .eq('school_id', input.schoolId)
            .eq('user_id', existing.id)
        : await admin
            .from('memberships')
            .insert({ school_id: input.schoolId, user_id: existing.id, role: input.role })
      if (writeErr) throw writeErr

      return { userId: existing.id, fullName: existing.full_name, login: input.email, temporaryPassword: null, linked: true }
    }
  }

  const credentials = await createAccount(
    admin,
    {
      fullName: input.fullName,
      email: input.email,
      phone: input.phone,
      usernameBase: input.usernameBase,
      schoolSlug: input.schoolSlug,
    },
    accountDomain,
  )
  const { error: mErr } = await admin
    .from('memberships')
    .insert({ school_id: input.schoolId, user_id: credentials.userId, role: input.role })
  if (mErr) {
    const userId = credentials.userId
    await bestEffort(`delete auth user ${userId}`, () => admin.auth.admin.deleteUser(userId))
    throw mErr
  }
  return { ...credentials, linked: false }
}
