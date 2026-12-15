import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { addMember, type MemberResult } from '@/lib/accounts/add-member'
import { assertResettableBySchool, resetPassword } from '@/lib/accounts/security'
import type { PersonAccountInput } from '@/lib/platform/validation'

export type TeacherRow = {
  userId: string
  fullName: string
  login: string
  phone: string | null
  canCreateClasses: boolean
}

export class NotSchoolTeacherError extends Error {
  constructor() {
    super('That person is not a teacher in this school')
  }
}

export async function assertActiveTeacher(admin: SupabaseClient, schoolId: string, userId: string): Promise<void> {
  const { data, error } = await admin
    .from('memberships')
    .select('active')
    .eq('school_id', schoolId)
    .eq('user_id', userId)
    .eq('role', 'teacher')
    .maybeSingle()
  if (error) throw error
  if (!data?.active) throw new NotSchoolTeacherError()
}

/** Reads with the caller's session, so RLS limits it to schools they administer. */
export async function listTeachers(supabase: SupabaseClient, schoolId: string): Promise<TeacherRow[]> {
  const { data: members, error } = await supabase
    .from('memberships')
    .select('user_id, can_create_classes')
    .eq('school_id', schoolId)
    .eq('role', 'teacher')
    .eq('active', true)
  if (error) throw error
  if (members.length === 0) return []

  const { data: profiles, error: pErr } = await supabase
    .from('profiles')
    .select('id, full_name, email, username, phone')
    .in('id', members.map((m) => m.user_id))
  if (pErr) throw pErr

  const byId = new Map(profiles.map((p) => [p.id, p]))
  return members
    .flatMap((m) => {
      const p = byId.get(m.user_id)
      if (!p) return []
      return [{
        userId: m.user_id as string,
        fullName: p.full_name as string,
        login: (p.email ?? p.username) as string,
        phone: p.phone as string | null,
        canCreateClasses: m.can_create_classes as boolean,
      }]
    })
    .sort((a, b) => a.fullName.localeCompare(b.fullName))
}

export async function inviteTeacher(
  admin: SupabaseClient,
  school: { id: string; slug: string },
  input: PersonAccountInput,
  accountDomain: string,
): Promise<MemberResult> {
  return addMember(
    admin,
    { ...input, schoolId: school.id, schoolSlug: school.slug, role: 'teacher', usernameBase: input.fullName },
    accountDomain,
  )
}

export async function setCanCreateClasses(admin: SupabaseClient, schoolId: string, userId: string, value: boolean) {
  await assertActiveTeacher(admin, schoolId, userId)
  const { error } = await admin
    .from('memberships')
    .update({ can_create_classes: value })
    .eq('school_id', schoolId)
    .eq('user_id', userId)
  if (error) throw error
}

export async function removeTeacher(admin: SupabaseClient, schoolId: string, userId: string) {
  await assertActiveTeacher(admin, schoolId, userId)
  const { error } = await admin
    .from('memberships')
    .update({ active: false, can_create_classes: false })
    .eq('school_id', schoolId)
    .eq('user_id', userId)
  if (error) throw error
}

export async function resetTeacherPassword(
  admin: SupabaseClient,
  schoolId: string,
  userId: string,
): Promise<{ login: string; temporaryPassword: string }> {
  await assertActiveTeacher(admin, schoolId, userId)
  await assertResettableBySchool(admin, userId, schoolId)
  return resetPassword(admin, userId)
}
