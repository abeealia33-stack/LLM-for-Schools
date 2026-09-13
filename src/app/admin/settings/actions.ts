'use server'
import { revalidatePath } from 'next/cache'
import { requireSchoolAdmin } from '@/lib/auth/guards'
import { createAdminClient } from '@/lib/supabase/admin'
import { toFieldErrors } from '@/lib/platform/validation'
import { schoolSettingsFromForm, schoolSettingsSchema } from '@/lib/school/validation'
import { InvalidLogoError, updateSchoolSettings, uploadSchoolLogo } from '@/lib/school/settings'

export type SettingsState = { errors: Record<string, string>; saved: boolean }

export async function saveSettingsAction(_prev: SettingsState, formData: FormData): Promise<SettingsState> {
  const { school } = await requireSchoolAdmin()
  const parsed = schoolSettingsSchema.safeParse(schoolSettingsFromForm(formData))
  if (!parsed.success) return { errors: toFieldErrors(parsed.error), saved: false }

  const admin = createAdminClient()
  const logo = formData.get('logo')
  if (logo instanceof File && logo.size > 0) {
    try {
      await uploadSchoolLogo(admin, school.schoolId, logo)
    } catch (e) {
      if (e instanceof InvalidLogoError) return { errors: { logo: e.message }, saved: false }
      throw e
    }
  }
  await updateSchoolSettings(admin, school.schoolId, parsed.data)

  revalidatePath('/', 'layout')
  return { errors: {}, saved: true }
}
