'use server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireSchoolAdmin } from '@/lib/auth/guards'
import { createAdminClient } from '@/lib/supabase/admin'
import { serverEnv } from '@/lib/env'
import { toFieldErrors } from '@/lib/platform/validation'
import { teacherAccountFromForm, teacherAccountSchema } from '@/lib/school/validation'
import {
  inviteTeacher, NotSchoolTeacherError, removeTeacher, resetTeacherPassword, setCanCreateClasses,
} from '@/lib/school/teachers'
import { AccountExistsError, ReservedEmailError } from '@/lib/accounts/create-account'
import { MemberExistsError, type MemberResult } from '@/lib/accounts/add-member'
import { CrossSchoolAccountError } from '@/lib/accounts/security'

export type InviteState = { errors: Record<string, string>; created: MemberResult | null }
export type TeacherRowState = { error: string | null; reset: { login: string; temporaryPassword: string } | null }

const uuid = z.uuid()

export async function inviteTeacherAction(_prev: InviteState, formData: FormData): Promise<InviteState> {
  const { school } = await requireSchoolAdmin()
  const parsed = teacherAccountSchema.safeParse(teacherAccountFromForm(formData))
  if (!parsed.success) return { errors: toFieldErrors(parsed.error), created: null }
  try {
    const created = await inviteTeacher(
      createAdminClient(),
      { id: school.schoolId, slug: school.schoolSlug },
      parsed.data,
      serverEnv().accountEmailDomain,
    )
    revalidatePath('/admin', 'layout')
    return { errors: {}, created }
  } catch (e) {
    if (e instanceof AccountExistsError || e instanceof ReservedEmailError || e instanceof MemberExistsError) {
      return { errors: { email: e.message }, created: null }
    }
    throw e
  }
}

export async function setCanCreateAction(userId: string, value: boolean, _fd: FormData): Promise<void> {
  const { school } = await requireSchoolAdmin()
  await setCanCreateClasses(createAdminClient(), school.schoolId, uuid.parse(userId), z.boolean().parse(value))
  revalidatePath('/admin', 'layout')
}

export async function removeTeacherAction(userId: string, _prev: TeacherRowState, _fd: FormData): Promise<TeacherRowState> {
  const { school } = await requireSchoolAdmin()
  try {
    await removeTeacher(createAdminClient(), school.schoolId, uuid.parse(userId))
    revalidatePath('/admin', 'layout')
    return { error: null, reset: null }
  } catch (e) {
    if (e instanceof NotSchoolTeacherError) return { error: e.message, reset: null }
    throw e
  }
}

export async function resetTeacherPasswordAction(
  userId: string,
  _prev: TeacherRowState,
  _fd: FormData,
): Promise<TeacherRowState> {
  const { school } = await requireSchoolAdmin()
  try {
    const reset = await resetTeacherPassword(createAdminClient(), school.schoolId, uuid.parse(userId))
    return { error: null, reset }
  } catch (e) {
    if (e instanceof NotSchoolTeacherError || e instanceof CrossSchoolAccountError) return { error: e.message, reset: null }
    throw e
  }
}
