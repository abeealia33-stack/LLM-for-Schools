'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireMember } from '@/lib/auth/guards'
import { createAdminClient } from '@/lib/supabase/admin'
import { toFieldErrors } from '@/lib/platform/validation'
import { classFromForm, classSchema } from '@/lib/classes/validation'
import { ClassNameTakenError, createClass } from '@/lib/classes/classes'
import type { FormState } from '@/components/classes/form-state'

export async function createOwnClassAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { ctx, memberships } = await requireMember(['teacher'])
  const school = memberships[0]
  if (!school.canCreateClasses) {
    return { errors: { name: 'Ask your school admin for permission to create classes.' }, ok: false }
  }
  const parsed = classSchema.safeParse(classFromForm(formData))
  if (!parsed.success) return { errors: toFieldErrors(parsed.error), ok: false }

  let classId: string
  try {
    // The creating teacher is always the class teacher; any submitted classTeacherId is ignored
    classId = await createClass(createAdminClient(), school.schoolId, { name: parsed.data.name, classTeacherId: ctx.userId })
  } catch (e) {
    if (e instanceof ClassNameTakenError) return { errors: { name: e.message }, ok: false }
    throw e
  }
  revalidatePath('/', 'layout')
  redirect(`/teacher/classes/${classId}`)
}
