import { describe, expect, it } from 'vitest'
import { demoRequestFromForm, demoRequestSchema } from '@/lib/marketing/validation'
import { toFieldErrors } from '@/lib/platform/validation'

function form(values: Record<string, string>) {
  const fd = new FormData()
  for (const [k, v] of Object.entries(values)) fd.set(k, v)
  return fd
}

const valid = {
  schoolName: ' City School ',
  contactName: ' Hina Khan ',
  email: ' Hina@CitySchool.edu ',
  phone: '',
  city: '',
  message: '',
  website: '',
}

describe('demoRequestSchema', () => {
  it('accepts a request with an email and normalises blanks to null', () => {
    const r = demoRequestSchema.safeParse(demoRequestFromForm(form(valid)))
    expect(r.data).toEqual({
      schoolName: 'City School',
      contactName: 'Hina Khan',
      email: 'hina@cityschool.edu',
      phone: null,
      city: null,
      message: null,
      website: '',
    })
  })

  it('accepts a request with only a phone number', () => {
    const r = demoRequestSchema.safeParse(demoRequestFromForm(form({ ...valid, email: '', phone: '0300 1234567' })))
    expect(r.data?.phone).toBe('0300 1234567')
    expect(r.data?.email).toBeNull()
  })

  it('asks for the school name, contact name and a way to reply', () => {
    const r = demoRequestSchema.safeParse(
      demoRequestFromForm(form({ ...valid, schoolName: '', contactName: '', email: '', phone: '' })),
    )
    expect(toFieldErrors(r.error!)).toEqual({
      schoolName: 'Enter the school name',
      contactName: 'Enter your name',
      email: 'Enter an email or a phone number',
    })
  })

  it('rejects an email that is not an email', () => {
    const r = demoRequestSchema.safeParse(demoRequestFromForm(form({ ...valid, email: 'nope' })))
    expect(toFieldErrors(r.error!)).toEqual({ email: 'Enter a valid email' })
  })

  it('caps the message length', () => {
    const r = demoRequestSchema.safeParse(demoRequestFromForm(form({ ...valid, message: 'x'.repeat(1001) })))
    expect(toFieldErrors(r.error!)).toEqual({ message: 'Use at most 1000 characters' })
  })

  it('keeps the honeypot value so the action can drop bots', () => {
    const r = demoRequestSchema.safeParse(demoRequestFromForm(form({ ...valid, website: 'http://spam.example' })))
    expect(r.data?.website).toBe('http://spam.example')
  })
})
