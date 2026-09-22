'use server'
import { createAdminClient } from '@/lib/supabase/admin'
import { toFieldErrors } from '@/lib/platform/validation'
import { demoRequestFromForm, demoRequestSchema } from '@/lib/marketing/validation'
import { recordDemoRequest } from '@/lib/marketing/demo-requests'
// A 'use server' module may only export async functions, so the form's state lives in lib.
import type { DemoRequestState } from '@/lib/marketing/form-state'

/**
 * The only public write path into demo_requests: visitors are anonymous, so the table has no
 * insert policy and this action validates first, then writes with the secret key.
 */
export async function requestDemoAction(
  _prev: DemoRequestState,
  formData: FormData,
): Promise<DemoRequestState> {
  const raw = demoRequestFromForm(formData) as Record<string, string>
  const values = {
    schoolName: raw.schoolName,
    contactName: raw.contactName,
    email: raw.email,
    phone: raw.phone,
    city: raw.city,
    message: raw.message,
  }

  const parsed = demoRequestSchema.safeParse(raw)
  if (!parsed.success) return { errors: toFieldErrors(parsed.error), values, sent: null }

  // Bots fill the hidden field in; tell them nothing and store nothing.
  if (parsed.data.website !== '') return { errors: {}, values: {}, sent: { schoolName: parsed.data.schoolName } }

  await recordDemoRequest(createAdminClient(), parsed.data)
  return { errors: {}, values: {}, sent: { schoolName: parsed.data.schoolName } }
}
