import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { LeadCaptureInput, LeadEditInput, LeadFilters, MoveInput } from './validation'
import type { LeadStage, LostReason } from './stages'

export type Lead = {
  id: string
  schoolName: string
  contactName: string
  email: string | null
  phone: string | null
  city: string | null
  message: string | null
  role: 'principal' | 'owner' | 'admin' | 'other' | null
  studentCount: number | null
  stage: LeadStage
  stageChangedAt: string
  source: 'demo' | 'contact'
  seenAt: string | null
  demoAt: string | null
  nextFollowUpAt: string | null
  lostReason: LostReason | null
  lostNote: string | null
  schoolId: string | null
  mergedInto: string | null
  createdAt: string
}

// One string literal, not a concatenation: the Supabase client parses this at the type
// level, and a built-up string comes back as GenericStringError instead of rows.
const COLUMNS =
  'id, school_name, contact_name, email, phone, city, message, role, student_count, stage, stage_changed_at, source, seen_at, demo_at, next_follow_up_at, lost_reason, lost_note, school_id, merged_into, created_at'

type Row = Record<string, unknown>

function toLead(r: Row): Lead {
  return {
    id: r.id as string,
    schoolName: r.school_name as string,
    contactName: r.contact_name as string,
    email: r.email as string | null,
    phone: r.phone as string | null,
    city: r.city as string | null,
    message: r.message as string | null,
    role: r.role as Lead['role'],
    studentCount: r.student_count as number | null,
    stage: r.stage as LeadStage,
    stageChangedAt: r.stage_changed_at as string,
    source: r.source as Lead['source'],
    seenAt: r.seen_at as string | null,
    demoAt: r.demo_at as string | null,
    nextFollowUpAt: r.next_follow_up_at as string | null,
    lostReason: r.lost_reason as LostReason | null,
    lostNote: r.lost_note as string | null,
    schoolId: r.school_id as string | null,
    mergedInto: r.merged_into as string | null,
    createdAt: r.created_at as string,
  }
}

export class LeadNotFoundError extends Error {
  constructor() {
    super('That lead no longer exists')
  }
}
export class SameStageError extends Error {
  constructor() {
    super('The lead is already in that stage')
  }
}

/** Writes with the secret key: visitors are anonymous and the table has no insert policy. */
export async function createLead(
  admin: SupabaseClient,
  input: Omit<LeadCaptureInput, 'website'>,
  ipHash: string | null,
): Promise<string> {
  const { data, error } = await admin
    .from('leads')
    .insert({
      school_name: input.schoolName,
      contact_name: input.contactName,
      email: input.email,
      phone: input.phone,
      city: input.city,
      message: input.message,
      role: input.role,
      student_count: input.studentCount,
      ip_hash: ipHash,
    })
    .select('id')
    .single()
  if (error) throw error

  // The timeline starts where the lead does. No actor: a visitor made it.
  const { error: eErr } = await admin
    .from('lead_events')
    .insert({ lead_id: data.id, kind: 'created', actor_id: null })
  if (eErr) throw eErr
  return data.id as string
}

const THROTTLE_LIMIT = 5
const THROTTLE_WINDOW_MS = 60 * 60 * 1000

/** SA-08 spam protection. A submission with no usable IP is never throttled. */
export async function tooManyFromIp(
  admin: SupabaseClient,
  ipHash: string | null,
  now: Date = new Date(),
): Promise<boolean> {
  if (!ipHash) return false
  const since = new Date(now.getTime() - THROTTLE_WINDOW_MS).toISOString()
  const { count, error } = await admin
    .from('leads')
    .select('id', { count: 'exact', head: true })
    .eq('ip_hash', ipHash)
    .gte('created_at', since)
  if (error) throw error
  return (count ?? 0) >= THROTTLE_LIMIT
}

/** Reads with the caller's session (RLS: super admin only). */
export async function listLeads(supabase: SupabaseClient, filters: LeadFilters): Promise<Lead[]> {
  let query = supabase.from('leads').select(COLUMNS).is('merged_into', null)

  if (filters.q) {
    const term = `%${filters.q}%`
    query = query.or(`school_name.ilike.${term},contact_name.ilike.${term},phone.ilike.${term}`)
  }
  if (filters.stage) query = query.eq('stage', filters.stage)
  if (filters.city) query = query.ilike('city', filters.city)
  if (filters.source) query = query.eq('source', filters.source)
  if (filters.from) query = query.gte('created_at', `${filters.from}T00:00:00Z`)
  if (filters.to) query = query.lte('created_at', `${filters.to}T23:59:59Z`)

  const { data, error } = await query.order('created_at', { ascending: false })
  if (error) throw error
  return (data as Row[]).map(toLead)
}

export async function leadById(supabase: SupabaseClient, id: string): Promise<Lead | null> {
  const { data, error } = await supabase.from('leads').select(COLUMNS).eq('id', id).maybeSingle()
  if (error) throw error
  return data ? toLead(data as Row) : null
}

/** First open wins: "seen" is when someone first looked, not the last time they did. */
export async function markLeadSeen(admin: SupabaseClient, id: string): Promise<void> {
  const { error } = await admin
    .from('leads')
    .update({ seen_at: new Date().toISOString() })
    .eq('id', id)
    .is('seen_at', null)
  if (error) throw error
}

export async function unseenLeadCount(supabase: SupabaseClient): Promise<number> {
  const { count, error } = await supabase
    .from('leads')
    .select('id', { count: 'exact', head: true })
    .is('seen_at', null)
    .is('merged_into', null)
  if (error) throw error
  return count ?? 0
}

const FIELD_LABELS: Record<keyof LeadEditInput, string> = {
  schoolName: 'school name',
  contactName: 'contact name',
  email: 'email',
  phone: 'phone',
  city: 'city',
  role: 'role',
  studentCount: 'student count',
}

export async function editLead(
  admin: SupabaseClient,
  id: string,
  actorId: string,
  input: LeadEditInput,
): Promise<void> {
  const before = await leadById(admin, id)
  if (!before) throw new LeadNotFoundError()

  const changed = (Object.keys(FIELD_LABELS) as (keyof LeadEditInput)[]).filter(
    (key) => input[key] !== before[key],
  )
  if (changed.length === 0) return

  const { error } = await admin
    .from('leads')
    .update({
      school_name: input.schoolName,
      contact_name: input.contactName,
      email: input.email,
      phone: input.phone,
      city: input.city,
      role: input.role,
      student_count: input.studentCount,
    })
    .eq('id', id)
  if (error) throw error

  const { error: eErr } = await admin.from('lead_events').insert({
    lead_id: id,
    actor_id: actorId,
    kind: 'edit',
    body: `Edited ${changed.map((k) => FIELD_LABELS[k]).join(', ')}`,
  })
  if (eErr) throw eErr
}

export async function setFollowUp(
  admin: SupabaseClient,
  id: string,
  actorId: string,
  date: string | null,
): Promise<void> {
  const { error } = await admin.from('leads').update({ next_follow_up_at: date }).eq('id', id)
  if (error) throw error
  const { error: eErr } = await admin.from('lead_events').insert({
    lead_id: id,
    actor_id: actorId,
    kind: 'note',
    body: date ? `Follow-up set for ${date}` : 'Follow-up cleared',
  })
  if (eErr) throw eErr
}

/** SA-12's "Due today": overdue first, then today's. Closed leads are never chased. */
export async function dueFollowUps(supabase: SupabaseClient, today: string): Promise<Lead[]> {
  const { data, error } = await supabase
    .from('leads')
    .select(COLUMNS)
    .is('merged_into', null)
    .not('next_follow_up_at', 'is', null)
    .lte('next_follow_up_at', today)
    .not('stage', 'in', '("won","lost")')
    .order('next_follow_up_at', { ascending: true })
  if (error) throw error
  return (data as Row[]).map(toLead)
}

/**
 * The ONLY writer of leads.stage anywhere in the app. Board card, table row and lead page
 * all come through here, which is why adding drag-and-drop later is a UI change only.
 *
 * Writes the stage and exactly one event together. The DB checks in the migration are the
 * backstop for the three stages needing more information; the zod schema is the message.
 */
export async function moveLeadStage(
  admin: SupabaseClient,
  leadId: string,
  actorId: string,
  input: MoveInput,
): Promise<void> {
  const lead = await leadById(admin, leadId)
  if (!lead) throw new LeadNotFoundError()
  if (lead.stage === input.to) throw new SameStageError()

  const losing = input.to === 'lost'
  const lostSuffix = input.lostNote ? ` — ${input.lostNote}` : ''
  const { error } = await admin
    .from('leads')
    .update({
      stage: input.to,
      stage_changed_at: new Date().toISOString(),
      // Scheduling keeps the new date; every other move leaves the old one alone.
      ...(input.to === 'demo_scheduled' ? { demo_at: new Date(input.demoAt).toISOString() } : {}),
      // Reopening a lost lead must not leave its old reason behind (SA-13).
      lost_reason: losing ? (input.lostReason as LostReason) : null,
      lost_note: losing && input.lostNote !== '' ? input.lostNote : null,
    })
    .eq('id', leadId)
  if (error) throw error

  const { error: eErr } = await admin.from('lead_events').insert({
    lead_id: leadId,
    actor_id: actorId,
    kind: 'stage',
    from_stage: lead.stage,
    to_stage: input.to,
    body: losing ? `Lost: ${input.lostReason}${lostSuffix}` : null,
  })
  if (eErr) throw eErr
}
