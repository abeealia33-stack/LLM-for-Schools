import { accountFromForm, personAccountSchema } from '@/lib/platform/validation'

export const teacherAccountSchema = personAccountSchema("Enter the teacher's name")

export function teacherAccountFromForm(fd: FormData): unknown {
  return accountFromForm(fd, 'teacher')
}
