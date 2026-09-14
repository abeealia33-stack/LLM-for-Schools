'use server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { CLASS_MANAGERS, requireClassRole } from '@/lib/classes/guards'
import { createAdminClient } from '@/lib/supabase/admin'
import { toFieldErrors } from '@/lib/platform/validation'
import { subjectFromForm, subjectSchema } from '@/lib/classes/validation'
import { addSubject, removeSubject, SubjectNotFoundError, SubjectTakenError } from '@/lib/classes/subjects'
import { NotSchoolTeacherError } from '@/lib/school/teachers'
import type { FormState } from './form-state'

const uuid = z.uuid()

export async function addSubjectAction(classId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { klass } = await requireClassRole(classId, CLASS_MANAGERS)
  const parsed = subjectSchema.safeParse(subjectFromForm(formData))
  if (!parsed.success) return { errors: toFieldErrors(parsed.error), ok: false }
  try {
    await addSubject(createAdminClient(), klass, parsed.data)
  } catch (e) {
    if (e instanceof SubjectTakenError) return { errors: { subject: e.message }, ok: false }
    if (e instanceof NotSchoolTeacherError) return { errors: { teacherId: e.message }, ok: false }
    throw e
  }
  revalidatePath('/', 'layout')
  return { errors: {}, ok: true }
}

export async function removeSubjectAction(classId: string, subjectId: string, _fd: FormData): Promise<void> {
  const { klass } = await requireClassRole(classId, CLASS_MANAGERS)
  try {
    await removeSubject(createAdminClient(), klass.id, uuid.parse(subjectId))
  } catch (e) {
    // Already removed (e.g. a double click): nothing left to do
    if (!(e instanceof SubjectNotFoundError)) throw e
  }
  revalidatePath('/', 'layout')
}
