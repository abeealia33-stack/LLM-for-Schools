import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { DemoRequestInput } from './validation'

export type DemoRequestRow = {
  id: string
  schoolName: string
  contactName: string
  email: string | null
  phone: string | null
  city: string | null
  message: string | null
  status: 'new' | 'contacted'
  createdAt: string
}

/** Writes with the secret key: visitors are anonymous and the table has no insert policy. */
export async function recordDemoRequest(admin: SupabaseClient, input: DemoRequestInput): Promise<string> {
  const { data, error } = await admin
    .from('demo_requests')
    .insert({
      school_name: input.schoolName,
      contact_name: input.contactName,
      email: input.email,
      phone: input.phone,
      city: input.city,
      message: input.message,
    })
    .select('id')
    .single()
  if (error) throw error
  return data.id as string
}

/** Reads with the caller's session (RLS: super admin only). */
export async function listDemoRequests(supabase: SupabaseClient, limit = 50): Promise<DemoRequestRow[]> {
  const { data, error } = await supabase
    .from('demo_requests')
    .select('id, school_name, contact_name, email, phone, city, message, status, created_at')
    .order('status', { ascending: false }) // descending puts 'new' ahead of 'contacted'
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return data.map((r) => ({
    id: r.id as string,
    schoolName: r.school_name as string,
    contactName: r.contact_name as string,
    email: r.email as string | null,
    phone: r.phone as string | null,
    city: r.city as string | null,
    message: r.message as string | null,
    status: r.status as 'new' | 'contacted',
    createdAt: r.created_at as string,
  }))
}

export async function markDemoRequestContacted(admin: SupabaseClient, id: string): Promise<void> {
  const { error } = await admin.from('demo_requests').update({ status: 'contacted' }).eq('id', id)
  if (error) throw error
}
