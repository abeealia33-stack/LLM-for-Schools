import type { Lead } from './leads'
import { LEAD_STAGES, type LeadStage, type LostReason } from './stages'

export type PipelineSummary = {
  newThisWeek: number
  newThisMonth: number
  byStage: Record<LeadStage, number>
  /** null when nothing has closed yet — "no rate" reads honestly, "0%" does not. */
  winRate: number | null
  bySource: { demo: number; contact: number }
  topLostReasons: { reason: LostReason; count: number }[]
}

const DAY_MS = 86_400_000

/**
 * Pure, over leads the caller has already filtered: the date-range filter belongs to
 * listLeads, so the dashboard and the table can never disagree about which leads count.
 */
export function summarise(leads: Lead[], now: Date): PipelineSummary {
  const since = (days: number) => new Date(now.getTime() - days * DAY_MS)
  const createdAfter = (d: Date) => leads.filter((l) => new Date(l.createdAt) >= d).length

  const byStage = Object.fromEntries(LEAD_STAGES.map((s) => [s, 0])) as Record<LeadStage, number>
  const bySource = { demo: 0, contact: 0 }
  const lostCounts = new Map<LostReason, number>()

  for (const l of leads) {
    byStage[l.stage] += 1
    bySource[l.source] += 1
    if (l.stage === 'lost' && l.lostReason) {
      lostCounts.set(l.lostReason, (lostCounts.get(l.lostReason) ?? 0) + 1)
    }
  }

  const closed = byStage.won + byStage.lost

  return {
    newThisWeek: createdAfter(since(7)),
    newThisMonth: createdAfter(since(30)),
    byStage,
    winRate: closed === 0 ? null : Math.round((byStage.won / closed) * 100) / 100,
    bySource,
    topLostReasons: [...lostCounts.entries()]
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count),
  }
}
