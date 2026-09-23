'use server'
import { headers } from 'next/headers'
import { createAdminClient } from '@/lib/supabase/admin'
import { toFieldErrors } from '@/lib/platform/validation'
import { leadCaptureFromForm, leadCaptureSchema } from '@/lib/leads/validation'
import { createLead, tooManyFromIp } from '@/lib/leads/leads'
import { notifyNewLead } from '@/lib/leads/notify'
import { hashIp } from '@/lib/leads/ip'
// A 'use server' module may only export async functions, so the form's state lives in lib.
import type { DemoRequestState } from '@/lib/marketing/form-state'

/**
 * The only public write path into leads: visitors are anonymous, so the table has no
 * insert policy and this action validates first, then writes with the secret key.
 */
export async function requestDemoAction(
  _prev: DemoRequestState,
  formData: FormData,
): Promise<DemoRequestState> {
  const raw = leadCaptureFromForm(formData) as Record<string, string>
  const values = {
    schoolName: raw.schoolName, contactName: raw.contactName, email: raw.email, phone: raw.phone,
    city: raw.city, message: raw.message, role: raw.role, studentCount: raw.studentCount,
  }

  const parsed = leadCaptureSchema.safeParse(raw)
  if (!parsed.success) return { errors: toFieldErrors(parsed.error), values, sent: null }

  const sent = { errors: {}, values: {}, sent: { schoolName: parsed.data.schoolName } }

  // Bots fill the hidden field in; tell them nothing and store nothing.
  if (parsed.data.website !== '') return sent

  const admin = createAdminClient()
  const ipHash = hashIp((await headers()).get('x-forwarded-for'))
  // A flood from one address gets the same reply as the honeypot: it learns nothing either way.
  if (await tooManyFromIp(admin, ipHash)) return sent

  const { website: _website, ...lead } = parsed.data
  const id = await createLead(admin, lead, ipHash)
  await notifyNewLead({ id, schoolName: lead.schoolName })
  return sent
}
