import { z } from 'zod'
import { optionalText } from '@/lib/platform/validation'

const blankToNullUuid = (message: string) =>
  z
    .string()
    .trim()
    .refine((v) => v === '' || z.uuid().safeParse(v).success, message)
    .transform((v) => (v === '' ? null : v))

export const classSchema = z.object({
  name: z.string().trim().min(1, 'Enter the class name').max(60, 'Use at most 60 characters'),
  classTeacherId: blankToNullUuid('Choose a teacher'),
})

export const subjectSchema = z.object({
  subject: z.string().trim().min(1, 'Enter the subject').max(60, 'Use at most 60 characters'),
  teacherId: z.string().trim().refine((v) => z.uuid().safeParse(v).success, 'Choose a teacher'),
})

export const studentSchema = z.object({
  fullName: z.string().trim().min(1, "Enter the student's name").max(120),
  rollNo: z.string().trim().min(1, 'Enter the roll number').max(20, 'Use at most 20 characters'),
  guardianName: optionalText(120),
  guardianPhone: optionalText(30),
})

export type ClassInput = z.infer<typeof classSchema>
export type SubjectInput = z.infer<typeof subjectSchema>
export type StudentInput = z.infer<typeof studentSchema>

const text = (fd: FormData, key: string) => String(fd.get(key) ?? '')

export function classFromForm(fd: FormData): unknown {
  return { name: text(fd, 'name'), classTeacherId: text(fd, 'classTeacherId') }
}

export function subjectFromForm(fd: FormData): unknown {
  return { subject: text(fd, 'subject'), teacherId: text(fd, 'teacherId') }
}

export function studentFromForm(fd: FormData): unknown {
  return {
    fullName: text(fd, 'fullName'),
    rollNo: text(fd, 'rollNo'),
    guardianName: text(fd, 'guardianName'),
    guardianPhone: text(fd, 'guardianPhone'),
  }
}
