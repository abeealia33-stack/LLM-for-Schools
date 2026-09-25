import { z } from 'zod'
import { requireSuperAdmin } from '@/lib/auth/guards'
import { createClient } from '@/lib/supabase/server'
import { leadById } from '@/lib/leads/leads'
import { NewSchoolForm } from './form'

export default async function NewSchoolPage({
  searchParams,
}: {
  searchParams: Promise<{ lead?: string }>
}) {
  await requireSuperAdmin()
  const { lead: leadParam } = await searchParams
  // Computed on the server so the client renders the same list (no hydration mismatch)
  const timeZones = Intl.supportedValuesOf('timeZone')

  const leadId = leadParam && z.uuid().safeParse(leadParam).success ? leadParam : null
  const lead = leadId ? await leadById(await createClient(), leadId) : null

  // Already converted: the form offers the school instead of a second one. The check lives
  // in the form, not here, so that creating a school does not unmount the card showing its
  // temporary password — this page re-renders the moment the action returns.
  const existingSchool =
    lead?.schoolId ? { id: lead.schoolId, name: lead.schoolName } : null

  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-2xl font-semibold">{existingSchool ? 'Already a school' : 'New school'}</h1>
      {lead && !existingSchool && (
        <p className="rounded-lg border border-green-300 bg-green-50 p-3 text-sm">
          Filled in from the lead for <strong>{lead.schoolName}</strong>. Check every field before creating.
        </p>
      )}
      <NewSchoolForm
        timeZones={timeZones}
        leadId={lead?.id ?? null}
        existingSchool={existingSchool}
        prefill={
          lead
            ? {
                name: lead.schoolName,
                city: lead.city ?? '',
                contactName: lead.contactName,
                contactPhone: lead.phone ?? '',
                adminFullName: lead.contactName,
                adminEmail: lead.email ?? '',
                adminPhone: lead.phone ?? '',
              }
            : {}
        }
      />
    </div>
  )
}
