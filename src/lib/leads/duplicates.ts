import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { leadById, type Lead } from './leads'

export class SelfMergeError extends Error {
  constructor() {
    super('A lead cannot be merged into itself')
  }
}

/**
 * Two people typing the same school's number rarely type it the same way. Comparing the
 * last 10 digits makes "+92 300 1234567" and "0300 123-4567" the same number, which is
 * what a person means by "we already have them".
 */
export function normalisePhone(value: string | null): string | null {
  if (!value) return null
  const digits = value.replace(/\D/g, '')
  return digits.length >= 7 ? digits.slice(-10) : null
}

export type DuplicateMatch = { kind: 'lead' | 'school'; id: string; name: string }

export async function findDuplicates(supabase: SupabaseClient, lead: Lead): Promise<DuplicateMatch[]> {
  const phone = normalisePhone(lead.phone)
  const matches: DuplicateMatch[] = []

  const { data: leads, error } = await supabase
    .from('leads')
    .select('id, school_name, email, phone')
    .neq('id', lead.id)
    .is('merged_into', null)
  if (error) throw error

  for (const other of leads as Record<string, unknown>[]) {
    const sameEmail = lead.email !== null && other.email === lead.email
    const samePhone = phone !== null && normalisePhone(other.phone as string | null) === phone
    if (sameEmail || samePhone) {
      matches.push({ kind: 'lead', id: other.id as string, name: other.school_name as string })
    }
  }

  // schools has no contact email column, so a school can only ever match by phone.
  if (phone) {
    const { data: schools, error: sErr } = await supabase
      .from('schools')
      .select('id, name, contact_phone')
      .not('contact_phone', 'is', null)
    if (sErr) throw sErr
    for (const s of schools as Record<string, unknown>[]) {
      if (normalisePhone(s.contact_phone as string | null) === phone) {
        matches.push({ kind: 'school', id: s.id as string, name: s.name as string })
      }
    }
  }

  return matches
}

/**
 * Keeps both histories, as SA-15 asks: the loser's events are re-pointed at the winner
 * rather than copied, and the winner fills any blank of its own from the loser.
 */
export async function mergeLeads(
  admin: SupabaseClient,
  winnerId: string,
  loserId: string,
  actorId: string,
): Promise<void> {
  if (winnerId === loserId) throw new SelfMergeError()
  const winner = await leadById(admin, winnerId)
  const loser = await leadById(admin, loserId)
  if (!winner || !loser) throw new Error('Both leads must exist to merge them')

  const { error } = await admin
    .from('leads')
    .update({
      email: winner.email ?? loser.email,
      phone: winner.phone ?? loser.phone,
      city: winner.city ?? loser.city,
      message: winner.message ?? loser.message,
      role: winner.role ?? loser.role,
      student_count: winner.studentCount ?? loser.studentCount,
    })
    .eq('id', winnerId)
  if (error) throw error

  const { error: eErr } = await admin
    .from('lead_events')
    .update({ lead_id: winnerId })
    .eq('lead_id', loserId)
  if (eErr) throw eErr

  const { error: mErr } = await admin.from('leads').update({ merged_into: winnerId }).eq('id', loserId)
  if (mErr) throw mErr

  const { error: nErr } = await admin.from('lead_events').insert({
    lead_id: winnerId,
    actor_id: actorId,
    kind: 'merge',
    body: `Merged in "${loser.schoolName}"`,
  })
  if (nErr) throw nErr
}
