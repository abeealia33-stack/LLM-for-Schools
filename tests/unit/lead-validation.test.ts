import { describe, expect, it } from 'vitest'
import { leadCaptureSchema, moveSchema, parseLeadFilters } from '@/lib/leads/validation'

const capture = (over: Record<string, unknown> = {}) => ({
  schoolName: 'City School', contactName: 'Hina Khan', email: '', phone: '0300 1234567',
  city: 'Lahore', message: '', role: '', studentCount: '', website: '', ...over,
})

describe('leadCaptureSchema', () => {
  it('accepts the optional role and student count', () => {
    const parsed = leadCaptureSchema.parse(capture({ role: 'principal', studentCount: '600' }))
    expect(parsed.role).toBe('principal')
    expect(parsed.studentCount).toBe(600)
  })

  it('treats a blank role and student count as not given', () => {
    const parsed = leadCaptureSchema.parse(capture())
    expect(parsed.role).toBeNull()
    expect(parsed.studentCount).toBeNull()
  })

  it('refuses a student count that is not a positive number', () => {
    expect(leadCaptureSchema.safeParse(capture({ studentCount: 'lots' })).success).toBe(false)
    expect(leadCaptureSchema.safeParse(capture({ studentCount: '0' })).success).toBe(false)
  })

  it('refuses a role that is not one of the listed ones', () => {
    expect(leadCaptureSchema.safeParse(capture({ role: 'caretaker' })).success).toBe(false)
  })

  it('still requires an email or a phone number', () => {
    expect(leadCaptureSchema.safeParse(capture({ phone: '', email: '' })).success).toBe(false)
  })
})

describe('moveSchema', () => {
  it('requires a demo date when scheduling a demo', () => {
    expect(moveSchema.safeParse({ to: 'demo_scheduled', demoAt: '' }).success).toBe(false)
    expect(moveSchema.safeParse({ to: 'demo_scheduled', demoAt: '2026-10-01T10:30' }).success).toBe(true)
  })

  it('requires a reason when marking a lead lost', () => {
    expect(moveSchema.safeParse({ to: 'lost' }).success).toBe(false)
    expect(moveSchema.safeParse({ to: 'lost', lostReason: 'price' }).success).toBe(true)
  })

  it('requires a note when the reason is other', () => {
    expect(moveSchema.safeParse({ to: 'lost', lostReason: 'other' }).success).toBe(false)
    const withNote = { to: 'lost', lostReason: 'other', lostNote: 'Merged with another school' }
    expect(moveSchema.safeParse(withNote).success).toBe(true)
  })

  it('needs nothing extra for the other stages', () => {
    expect(moveSchema.safeParse({ to: 'won' }).success).toBe(true)
    expect(moveSchema.safeParse({ to: 'contacted' }).success).toBe(true)
  })

  it('refuses a stage that is not in the pipeline', () => {
    expect(moveSchema.safeParse({ to: 'invoiced' }).success).toBe(false)
  })
})

describe('parseLeadFilters', () => {
  it('defaults to the board with nothing filtered', () => {
    expect(parseLeadFilters({})).toEqual({
      view: 'board', q: '', stage: null, city: '', source: null, from: null, to: null,
    })
  })

  it('reads the table view with its filters', () => {
    const f = parseLeadFilters({ view: 'table', q: 'khan', stage: 'won', city: 'Lahore', source: 'demo' })
    expect(f.view).toBe('table')
    expect(f.q).toBe('khan')
    expect(f.stage).toBe('won')
    expect(f.source).toBe('demo')
  })

  it('ignores a stage or source that is not in the pipeline instead of failing', () => {
    expect(parseLeadFilters({ stage: 'invoiced' }).stage).toBeNull()
    expect(parseLeadFilters({ source: 'carrier-pigeon' }).source).toBeNull()
  })

  it('swaps a reversed date range so it still returns rows', () => {
    const f = parseLeadFilters({ from: '2026-09-30', to: '2026-09-01' })
    expect(f.from).toBe('2026-09-01')
    expect(f.to).toBe('2026-09-30')
  })

  it('ignores a date that is not a date', () => {
    expect(parseLeadFilters({ from: 'yesterday' }).from).toBeNull()
  })
})
