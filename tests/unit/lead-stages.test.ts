import { describe, expect, it } from 'vitest'
import { allowedTargets, daysInStage, isOpenStage, LEAD_STAGES, STAGE_LABELS } from '@/lib/leads/stages'

describe('stage vocabulary', () => {
  it('lists the seven stages in pipeline order', () => {
    expect(LEAD_STAGES).toEqual([
      'new', 'contacted', 'demo_scheduled', 'demo_done', 'proposal_sent', 'won', 'lost',
    ])
  })

  it('labels every stage in plain words', () => {
    expect(STAGE_LABELS.demo_scheduled).toBe('Demo scheduled')
    for (const stage of LEAD_STAGES) expect(STAGE_LABELS[stage]).toBeTruthy()
  })

  it('treats won and lost as closed and everything else as open', () => {
    expect(isOpenStage('new')).toBe(true)
    expect(isOpenStage('proposal_sent')).toBe(true)
    expect(isOpenStage('won')).toBe(false)
    expect(isOpenStage('lost')).toBe(false)
  })
})

describe('allowedTargets', () => {
  it('offers every stage except the one the lead is already in', () => {
    expect(allowedTargets('new')).not.toContain('new')
    expect(allowedTargets('new')).toHaveLength(6)
  })

  it('allows reopening a lost lead', () => {
    expect(allowedTargets('lost')).toContain('contacted')
  })
})

describe('daysInStage', () => {
  const at = (iso: string) => new Date(iso)

  it('counts a lead moved today as zero days', () => {
    expect(daysInStage('2026-09-22T08:00:00Z', at('2026-09-22T23:00:00Z'))).toBe(0)
  })

  it('counts whole days, not elapsed hours', () => {
    expect(daysInStage('2026-09-21T23:00:00Z', at('2026-09-22T01:00:00Z'))).toBe(1)
  })

  it('counts correctly across a month boundary', () => {
    expect(daysInStage('2026-08-30T10:00:00Z', at('2026-09-02T10:00:00Z'))).toBe(3)
  })

  it('never returns a negative number for a clock skewed into the future', () => {
    expect(daysInStage('2026-09-25T10:00:00Z', at('2026-09-22T10:00:00Z'))).toBe(0)
  })
})
