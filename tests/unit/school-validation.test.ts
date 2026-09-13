import { describe, expect, it } from 'vitest'
import { teacherAccountFromForm, teacherAccountSchema } from '@/lib/school/validation'
import { toFieldErrors } from '@/lib/platform/validation'

function form(values: Record<string, string>) {
  const fd = new FormData()
  for (const [k, v] of Object.entries(values)) fd.set(k, v)
  return fd
}

describe('teacherAccountSchema', () => {
  it('accepts a teacher without email and normalises blanks', () => {
    const r = teacherAccountSchema.safeParse(
      teacherAccountFromForm(form({ teacherFullName: ' Hina Khan ', teacherEmail: '', teacherPhone: '0300 1234567' })),
    )
    expect(r.data).toEqual({ fullName: 'Hina Khan', email: null, phone: '0300 1234567' })
  })

  it('asks for the teacher name and a valid email', () => {
    const r = teacherAccountSchema.safeParse(
      teacherAccountFromForm(form({ teacherFullName: '', teacherEmail: 'nope', teacherPhone: '' })),
    )
    expect(toFieldErrors(r.error!)).toEqual({ fullName: "Enter the teacher's name", email: 'Enter a valid email' })
  })
})
