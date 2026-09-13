import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { generateTempPassword } from './temp-password'

export class CrossSchoolAccountError extends Error {
  constructor() {
    super('This account is also used at another school. Ask the platform owner to reset it.')
  }
}

export async function revokeSessions(admin: SupabaseClient, userId: string): Promise<void> {
  const { error } = await admin.rpc('admin_revoke_sessions', { p_user: userId })
  if (error) throw error
}

export async function resetPassword(
  admin: SupabaseClient,
  userId: string,
): Promise<{ login: string; temporaryPassword: string }> {
  const temporaryPassword = generateTempPassword()
  const { error } = await admin.auth.admin.updateUserById(userId, { password: temporaryPassword })
  if (error) throw error

  const { data: profile, error: pErr } = await admin
    .from('profiles')
    .update({ must_change_password: true })
    .eq('id', userId)
    .select('email, username')
    .single()
  if (pErr) throw pErr

  await revokeSessions(admin, userId)
  return { login: profile.email ?? profile.username, temporaryPassword }
}

export async function assertResettableBySchool(
  admin: SupabaseClient,
  userId: string,
  schoolId: string,
): Promise<void> {
  const [{ data: profile, error: pErr }, { data: memberships, error: mErr }] = await Promise.all([
    admin.from('profiles').select('is_super_admin').eq('id', userId).single(),
    admin.from('memberships').select('school_id').eq('user_id', userId).eq('active', true),
  ])
  if (pErr) throw pErr
  if (mErr) throw mErr
  if (profile.is_super_admin || memberships.some((m) => m.school_id !== schoolId)) {
    throw new CrossSchoolAccountError()
  }
}
