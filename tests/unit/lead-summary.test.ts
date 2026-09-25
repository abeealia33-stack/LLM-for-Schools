import { describe, expect, it } from 'vitest'
import { summarise } from '@/lib/leads/summary'
import type { Lead } from '@/lib/leads/leads'

const lead = (over: Partial<Lead> = {}): Lead => ({
  id: 'x', schoolName: 'S', contactName: 'C', email: null, phone: '03001234567', city: null,
  message: null, role: null, studentCount: null, stage: 'new',
  stageChangedAt: '2026-09-22T10:00:00Z', source: 'demo', seenAt: null, demoAt: null,
  nextFollowUpAt: null, lostReason: null, lostNote: null, schoolId: null, mergedInto: null,
  createdAt: '2026-09-22T10:00:00Z', ...over,
})

const now = new Date('2026-09-22T12:00:00Z')

describe('summarise', () => {
  it('counts new leads in the last seven and thirty days', () => {
    const s = summarise(
      [
        lead({ createdAt: '2026-09-20T10:00:00Z' }),
        lead({ createdAt: '2026-09-10T10:00:00Z' }),
        lead({ createdAt: '2026-07-01T10:00:00Z' }),
      ],
      now,
    )
    expect(s.newThisWeek).toBe(1)
    expect(s.newThisMonth).toBe(2)
  })

  it('counts every stage, including the empty ones', () => {
    const s = summarise([lead({ stage: 'won' }), lead({ stage: 'won' })], now)
    expect(s.byStage.won).toBe(2)
    expect(s.byStage.proposal_sent).toBe(0)
  })

  it('works out the win rate from won against won plus lost', () => {
    const s = summarise(
      [
        lead({ stage: 'won' }),
        lead({ stage: 'won' }),
        lead({ stage: 'lost', lostReason: 'price' }),
        lead({ stage: 'contacted' }),
      ],
      now,
    )
    expect(s.winRate).toBe(0.67)
  })

  it('reports no win rate at all rather than zero when nothing has closed', () => {
    expect(summarise([lead({ stage: 'contacted' })], now).winRate).toBeNull()
  })

  it('counts leads per form', () => {
    const s = summarise([lead(), lead({ source: 'contact' }), lead()], now)
    expect(s.bySource).toEqual({ demo: 2, contact: 1 })
  })

  it('ranks the lost reasons, most common first', () => {
    const s = summarise(
      [
        lead({ stage: 'lost', lostReason: 'price' }),
        lead({ stage: 'lost', lostReason: 'price' }),
        lead({ stage: 'lost', lostReason: 'timing' }),
      ],
      now,
    )
    expect(s.topLostReasons[0]).toEqual({ reason: 'price', count: 2 })
    expect(s.topLostReasons).toHaveLength(2)
  })

  it('handles an empty pipeline without dividing by zero', () => {
    const s = summarise([], now)
    expect(s).toMatchObject({ newThisWeek: 0, newThisMonth: 0, winRate: null, topLostReasons: [] })
  })
})
