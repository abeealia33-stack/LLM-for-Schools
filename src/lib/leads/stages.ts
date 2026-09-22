// Pure vocabulary, deliberately free of server imports: the board, the cards and the
// filter controls are client components and all need these names.

export const LEAD_STAGES = [
  'new', 'contacted', 'demo_scheduled', 'demo_done', 'proposal_sent', 'won', 'lost',
] as const
export type LeadStage = (typeof LEAD_STAGES)[number]

export const STAGE_LABELS: Record<LeadStage, string> = {
  new: 'New',
  contacted: 'Contacted',
  demo_scheduled: 'Demo scheduled',
  demo_done: 'Demo done',
  proposal_sent: 'Proposal sent',
  won: 'Won',
  lost: 'Lost',
}

export const STAGE_CLASSES: Record<LeadStage, string> = {
  new: 'bg-blue-50 text-blue-700 ring-blue-600/20',
  contacted: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20',
  demo_scheduled: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  demo_done: 'bg-orange-50 text-orange-800 ring-orange-600/20',
  proposal_sent: 'bg-purple-50 text-purple-700 ring-purple-600/20',
  won: 'bg-green-50 text-green-800 ring-green-600/20',
  lost: 'bg-gray-100 text-gray-600 ring-gray-500/20',
}

export const LOST_REASONS = [
  'price', 'competitor', 'timing', 'no_response', 'not_a_fit', 'other',
] as const
export type LostReason = (typeof LOST_REASONS)[number]

export const LOST_REASON_LABELS: Record<LostReason, string> = {
  price: 'Price',
  competitor: 'Chose a competitor',
  timing: 'Not the right time',
  no_response: 'No response',
  not_a_fit: 'Not a fit',
  other: 'Other',
}

const CLOSED: LeadStage[] = ['won', 'lost']

export function isOpenStage(stage: LeadStage): boolean {
  return !CLOSED.includes(stage)
}

/** Any stage may move to any other: a lost lead can be reopened (SA-13). */
export function allowedTargets(from: LeadStage): LeadStage[] {
  return LEAD_STAGES.filter((s) => s !== from)
}

/**
 * Whole days, not elapsed hours: a lead moved at 23:00 yesterday has been in its stage
 * for "1 day" this morning, which is how a person reading the board counts.
 */
export function daysInStage(stageChangedAt: string, now: Date = new Date()): number {
  const startOfDay = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
  const days = (startOfDay(now) - startOfDay(new Date(stageChangedAt))) / 86_400_000
  return Math.max(0, Math.round(days))
}
