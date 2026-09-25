import Link from 'next/link'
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

  // Already converted: sending them to the school beats creating a second one.
  if (lead?.schoolId) {
    return (
      <div className="max-w-xl space-y-3">
        <h1 className="text-2xl font-semibold">Already a school</h1>
        <p className="text-gray-700">“{lead.schoolName}” has already been created on ClassBoard.</p>
        <Link href={`/platform/schools/${lead.schoolId}`} className="btn-primary">Open the school</Link>
      </div>
    )
  }

  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-2xl font-semibold">New school</h1>
      {lead && (
        <p className="rounded-lg border border-green-300 bg-green-50 p-3 text-sm">
          Filled in from the lead for <strong>{lead.schoolName}</strong>. Check every field before creating.
        </p>
      )}
      <NewSchoolForm
        timeZones={timeZones}
        leadId={lead?.id ?? null}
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
