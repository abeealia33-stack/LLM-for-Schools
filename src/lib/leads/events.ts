import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { LeadStage } from './stages'

export type LeadEventKind = 'created' | 'note' | 'stage' | 'edit' | 'merge'

export type LeadEvent = {
  id: string
  kind: LeadEventKind
  body: string | null
  fromStage: LeadStage | null
  toStage: LeadStage | null
  actorName: string | null
  createdAt: string
}

export async function leadTimeline(supabase: SupabaseClient, leadId: string): Promise<LeadEvent[]> {
  const { data, error } = await supabase
    .from('lead_events')
    .select('id, kind, body, from_stage, to_stage, created_at, actor:profiles(full_name)')
    .eq('lead_id', leadId)
    .order('created_at', { ascending: false })
  if (error) throw error

  return (data as Record<string, unknown>[]).map((r) => {
    const actor = r.actor as { full_name: string } | null
    return {
      id: r.id as string,
      kind: r.kind as LeadEventKind,
      body: r.body as string | null,
      fromStage: r.from_stage as LeadStage | null,
      toStage: r.to_stage as LeadStage | null,
      actorName: actor?.full_name ?? null,
      createdAt: r.created_at as string,
    }
  })
}

export async function addNote(
  admin: SupabaseClient,
  leadId: string,
  actorId: string,
  body: string,
): Promise<void> {
  const { error } = await admin
    .from('lead_events')
    .insert({ lead_id: leadId, actor_id: actorId, kind: 'note', body })
  if (error) throw error
}
