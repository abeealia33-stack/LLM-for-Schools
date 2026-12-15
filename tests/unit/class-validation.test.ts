import { describe, expect, it } from 'vitest'
import {
  classFromForm, classSchema, studentFromForm, studentSchema, subjectFromForm, subjectSchema,
} from '@/lib/classes/validation'
import { toFieldErrors } from '@/lib/platform/validation'

function form(values: Record<string, string>) {
  const fd = new FormData()
  for (const [k, v] of Object.entries(values)) fd.set(k, v)
  return fd
}
const UUID = '5f0c7d8e-2b1a-4c3d-9e8f-0a1b2c3d4e5f'

describe('classSchema', () => {
  it('trims the name and turns a blank class teacher into null', () => {
    const r = classSchema.safeParse(classFromForm(form({ name: ' Grade 7B ', classTeacherId: '' })))
    expect(r.data).toEqual({ name: 'Grade 7B', classTeacherId: null })
    expect(classSchema.safeParse(classFromForm(form({ name: 'Grade 8', classTeacherId: UUID }))).data)
      .toEqual({ name: 'Grade 8', classTeacherId: UUID })
  })

  it('asks for a name and a valid teacher', () => {
    const r = classSchema.safeParse(classFromForm(form({ name: ' ', classTeacherId: 'nope' })))
    expect(toFieldErrors(r.error!)).toEqual({ name: 'Enter the class name', classTeacherId: 'Choose a teacher' })
  })
})

describe('subjectSchema', () => {
  it('requires a subject and a teacher', () => {
    const r = subjectSchema.safeParse(subjectFromForm(form({ subject: '', teacherId: '' })))
    expect(toFieldErrors(r.error!)).toEqual({ subject: 'Enter the subject', teacherId: 'Choose a teacher' })
    expect(subjectSchema.safeParse(subjectFromForm(form({ subject: ' Maths ', teacherId: UUID }))).data)
      .toEqual({ subject: 'Maths', teacherId: UUID })
  })
})

describe('studentSchema', () => {
  it('requires name and roll number; guardian details are optional', () => {
    const ok = studentSchema.safeParse(
      studentFromForm(form({ fullName: ' Ali Khan ', rollNo: ' 07 ', guardianName: '', guardianPhone: '' })),
    )
    expect(ok.data).toEqual({ fullName: 'Ali Khan', rollNo: '07', guardianName: null, guardianPhone: null })

    const bad = studentSchema.safeParse(
      studentFromForm(form({ fullName: '', rollNo: '', guardianName: 'Imran Khan', guardianPhone: '0300' })),
    )
    expect(toFieldErrors(bad.error!)).toEqual({ fullName: "Enter the student's name", rollNo: 'Enter the roll number' })
  })
})
