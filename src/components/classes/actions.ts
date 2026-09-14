'use server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { CLASS_MANAGERS, requireClassRole } from '@/lib/classes/guards'
import { createAdminClient } from '@/lib/supabase/admin'
import { toFieldErrors } from '@/lib/platform/validation'
import { serverEnv } from '@/lib/env'
import { studentFromForm, studentSchema, subjectFromForm, subjectSchema } from '@/lib/classes/validation'
import { addStudent, RollNoTakenError, type StudentSlip } from '@/lib/students/add-student'
import {
  NoGuardianError, removeStudent, resetGuardianPassword, resetStudentPassword, StudentNotInClassError,
} from '@/lib/students/students'
import { CrossSchoolAccountError } from '@/lib/accounts/security'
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

export type AddStudentState = { errors: Record<string, string>; slips: StudentSlip[] }
export type StudentRowState = { error: string | null; reset: { login: string; temporaryPassword: string } | null }

export async function addStudentAction(classId: string, prev: AddStudentState, formData: FormData): Promise<AddStudentState> {
  const { klass, school } = await requireClassRole(classId, CLASS_MANAGERS)
  const parsed = studentSchema.safeParse(studentFromForm(formData))
  // Slips already on screen stay there; they are only displayed, never trusted
  if (!parsed.success) return { errors: toFieldErrors(parsed.error), slips: prev.slips }
  try {
    const slip = await addStudent(createAdminClient(), klass, school.schoolSlug, parsed.data, serverEnv().accountEmailDomain)
    revalidatePath('/', 'layout')
    return { errors: {}, slips: [...prev.slips, slip] }
  } catch (e) {
    if (e instanceof RollNoTakenError) return { errors: { rollNo: e.message }, slips: prev.slips }
    throw e
  }
}

const rowError = (e: unknown): StudentRowState | null =>
  e instanceof StudentNotInClassError || e instanceof NoGuardianError || e instanceof CrossSchoolAccountError
    ? { error: e.message, reset: null }
    : null

export async function removeStudentAction(
  classId: string, studentId: string, _prev: StudentRowState, _fd: FormData,
): Promise<StudentRowState> {
  const { klass } = await requireClassRole(classId, CLASS_MANAGERS)
  try {
    await removeStudent(createAdminClient(), klass.id, uuid.parse(studentId))
  } catch (e) {
    const known = rowError(e)
    if (known) return known
    throw e
  }
  revalidatePath('/', 'layout')
  return { error: null, reset: null }
}

export async function resetStudentPasswordAction(
  classId: string, studentId: string, _prev: StudentRowState, _fd: FormData,
): Promise<StudentRowState> {
  const { klass } = await requireClassRole(classId, CLASS_MANAGERS)
  try {
    return { error: null, reset: await resetStudentPassword(createAdminClient(), klass.id, uuid.parse(studentId)) }
  } catch (e) {
    const known = rowError(e)
    if (known) return known
    throw e
  }
}

export async function resetGuardianPasswordAction(
  classId: string, studentId: string, _prev: StudentRowState, _fd: FormData,
): Promise<StudentRowState> {
  const { klass } = await requireClassRole(classId, CLASS_MANAGERS)
  try {
    return { error: null, reset: await resetGuardianPassword(createAdminClient(), klass.id, uuid.parse(studentId)) }
  } catch (e) {
    const known = rowError(e)
    if (known) return known
    throw e
  }
}
