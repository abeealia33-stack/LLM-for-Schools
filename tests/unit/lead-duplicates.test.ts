import { describe, expect, it } from 'vitest'
import { normalisePhone } from '@/lib/leads/duplicates'

describe('normalisePhone', () => {
  it('ignores spaces, dashes and brackets', () => {
    expect(normalisePhone('0300 123-4567')).toBe(normalisePhone('(0300)1234567'))
  })

  it('matches the same number written with and without a country code', () => {
    expect(normalisePhone('+92 300 1234567')).toBe(normalisePhone('0300 1234567'))
  })

  it('returns null for something too short to be a phone number', () => {
    expect(normalisePhone('123')).toBeNull()
    expect(normalisePhone('')).toBeNull()
    expect(normalisePhone(null)).toBeNull()
  })
})
