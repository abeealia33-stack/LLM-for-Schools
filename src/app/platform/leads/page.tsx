import Link from 'next/link'
import { requireSuperAdmin } from '@/lib/auth/guards'
import { createClient } from '@/lib/supabase/server'
import { listLeads } from '@/lib/leads/leads'
import { parseLeadFilters } from '@/lib/leads/validation'
import { PipelineBoard } from '@/components/platform/pipeline-board'

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireSuperAdmin()
  const filters = parseLeadFilters(await searchParams)
  const leads = await listLeads(await createClient(), filters)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Pipeline</h1>
        <Link href="/platform/leads?view=table" className="btn-secondary">Table view</Link>
      </div>
      {leads.length === 0 ? (
        <p className="text-gray-600">No leads yet. They arrive from the form on the website.</p>
      ) : (
        <PipelineBoard leads={leads} />
      )}
    </div>
  )
}
