import { z } from 'zod'
import { accountFromForm, isTimeZone, optionalText, personAccountSchema } from '@/lib/platform/validation'

export const teacherAccountSchema = personAccountSchema("Enter the teacher's name")

export function teacherAccountFromForm(fd: FormData): unknown {
  return accountFromForm(fd, 'teacher')
}

export const schoolSettingsSchema = z.object({
  name: z.string().trim().min(2, 'Enter the school name').max(120),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Choose a colour'),
  timeZone: z.string().refine(isTimeZone, 'Choose a valid time zone'),
  academicYear: optionalText(20),
})

export type SchoolSettingsInput = z.infer<typeof schoolSettingsSchema>

export function schoolSettingsFromForm(fd: FormData): unknown {
  const text = (key: string) => String(fd.get(key) ?? '')
  return {
    name: text('name'),
    brandColor: text('brandColor'),
    timeZone: text('timeZone'),
    academicYear: text('academicYear'),
  }
}
