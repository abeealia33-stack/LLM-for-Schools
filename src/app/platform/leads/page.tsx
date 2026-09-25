import Link from 'next/link'
import { requireSuperAdmin } from '@/lib/auth/guards'
import { createClient } from '@/lib/supabase/server'
import { listLeads } from '@/lib/leads/leads'
import { parseLeadFilters } from '@/lib/leads/validation'
import { PipelineBoard } from '@/components/platform/pipeline-board'
import { LeadFiltersBar } from '@/components/platform/lead-filters'
import { LeadsTable } from '@/components/platform/leads-table'

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireSuperAdmin()
  const params = await searchParams
  const filters = parseLeadFilters(params)
  const leads = await listLeads(await createClient(), filters)

  // The export follows whatever the table is showing, so it carries the same query string.
  const query = new URLSearchParams(
    Object.entries(params).flatMap(([k, v]) => (typeof v === 'string' && v ? [[k, v] as [string, string]] : [])),
  ).toString()

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Pipeline</h1>
        <div className="flex flex-wrap gap-2">
          {filters.view === 'table' ? (
            <>
              <Link href="/platform/leads" className="btn-secondary">Board view</Link>
              <a href={`/platform/leads/export?${query}`} className="btn-secondary" data-testid="export-csv">
                Export CSV
              </a>
            </>
          ) : (
            <Link href="/platform/leads?view=table" className="btn-secondary">Table view</Link>
          )}
        </div>
      </div>

      {filters.view === 'table' && <LeadFiltersBar filters={filters} />}

      {leads.length === 0 ? (
        <p className="text-gray-600">
          {filters.view === 'table' && query
            ? 'No leads match these filters.'
            : 'No leads yet. They arrive from the form on the website.'}
        </p>
      ) : filters.view === 'table' ? (
        <LeadsTable leads={leads} />
      ) : (
        <PipelineBoard leads={leads} />
      )}
    </div>
  )
}
