import { describe, expect, it } from 'vitest'
import { csvFilename, leadsToCsv } from '@/lib/leads/csv'
import type { Lead } from '@/lib/leads/leads'

const lead = (over: Partial<Lead> = {}): Lead => ({
  id: 'a1b2', schoolName: 'City School', contactName: 'Hina Khan', email: 'hina@example.edu',
  phone: '0300 1234567', city: 'Lahore', message: null, role: 'principal', studentCount: 600,
  stage: 'contacted', stageChangedAt: '2026-09-20T10:00:00Z', source: 'demo', seenAt: null,
  demoAt: null, nextFollowUpAt: null, lostReason: null, lostNote: null, schoolId: null,
  mergedInto: null, createdAt: '2026-09-18T10:00:00Z', ...over,
})

const now = new Date('2026-09-22T10:00:00Z')

describe('leadsToCsv', () => {
  it('starts with a header row naming every column', () => {
    const [header] = leadsToCsv([lead()], now).split('\r\n')
    expect(header).toBe(
      'School,Contact,Role,Phone,Email,City,Students,Source,Stage,Days in stage,Demo date,Next follow-up,Lost reason,Created',
    )
  })

  it('writes the lead in plain words, not database values', () => {
    const [, row] = leadsToCsv([lead()], now).split('\r\n')
    expect(row).toContain('Contacted')
    expect(row).toContain('2') // two days in stage
  })

  it('quotes a value containing a comma or a quote', () => {
    const csv = leadsToCsv([lead({ schoolName: 'Smith, Jones "Academy"' })], now)
    expect(csv).toContain('"Smith, Jones ""Academy"""')
  })

  it('neutralises a value a spreadsheet would run as a formula', () => {
    const csv = leadsToCsv([lead({ contactName: '=cmd|/c calc' })], now)
    expect(csv).toContain("'=cmd|/c calc")
    expect(csv).not.toMatch(/,=cmd/)
  })

  it('neutralises the other three formula openers too', () => {
    for (const opener of ['+', '-', '@']) {
      const csv = leadsToCsv([lead({ city: `${opener}SUM(A1)` })], now)
      expect(csv).toContain(`'${opener}SUM(A1)`)
    }
  })

  it('never exports internal ids', () => {
    expect(leadsToCsv([lead()], now)).not.toContain('a1b2')
  })

  it('leaves a blank cell where a lead has nothing', () => {
    const [, row] = leadsToCsv([lead({ email: null, city: null, studentCount: null })], now).split('\r\n')
    expect(row).toContain(',,')
  })

  it('returns just the header for no leads', () => {
    expect(leadsToCsv([], now).split('\r\n')).toHaveLength(1)
  })
})

describe('csvFilename', () => {
  it('dates the file so downloads do not overwrite each other', () => {
    expect(csvFilename('2026-09-22')).toBe('classboard-leads-2026-09-22.csv')
  })
})
