'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireSchoolAdmin } from '@/lib/auth/guards'
import { requireClassRole } from '@/lib/classes/guards'
import { createAdminClient } from '@/lib/supabase/admin'
import { toFieldErrors } from '@/lib/platform/validation'
import { classFromForm, classSchema } from '@/lib/classes/validation'
import { ClassNameTakenError, createClass, updateClass } from '@/lib/classes/classes'
import { NotSchoolTeacherError } from '@/lib/school/teachers'
import type { FormState } from '@/components/classes/form-state'

function knownClassError(e: unknown): FormState | null {
  if (e instanceof ClassNameTakenError) return { errors: { name: e.message }, ok: false }
  if (e instanceof NotSchoolTeacherError) return { errors: { classTeacherId: e.message }, ok: false }
  return null
}

export async function createClassAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { school } = await requireSchoolAdmin()
  const parsed = classSchema.safeParse(classFromForm(formData))
  if (!parsed.success) return { errors: toFieldErrors(parsed.error), ok: false }

  let classId: string
  try {
    classId = await createClass(createAdminClient(), school.schoolId, parsed.data)
  } catch (e) {
    const known = knownClassError(e)
    if (known) return known
    throw e
  }
  revalidatePath('/', 'layout')
  redirect(`/admin/classes/${classId}`)
}

export async function updateClassAction(classId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { klass } = await requireClassRole(classId, ['admin'])
  const parsed = classSchema.safeParse(classFromForm(formData))
  if (!parsed.success) return { errors: toFieldErrors(parsed.error), ok: false }
  try {
    await updateClass(createAdminClient(), klass, parsed.data)
  } catch (e) {
    const known = knownClassError(e)
    if (known) return known
    throw e
  }
  revalidatePath('/', 'layout')
  return { errors: {}, ok: true }
}
