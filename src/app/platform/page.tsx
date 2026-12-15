import Link from 'next/link'
import { requireSuperAdmin } from '@/lib/auth/guards'
import { createClient } from '@/lib/supabase/server'
import { dueFollowUps, listLeads, unseenLeadCount } from '@/lib/leads/leads'
import { parseLeadFilters } from '@/lib/leads/validation'
import { summarise } from '@/lib/leads/summary'
import { LEAD_STAGES, LOST_REASON_LABELS, STAGE_LABELS } from '@/lib/leads/stages'
import { StatTiles } from '@/components/platform/stat-tiles'

export default async function PlatformDashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const ctx = await requireSuperAdmin()
  const params = await searchParams
  const filters = parseLeadFilters(params)
  const supabase = await createClient()
  const today = new Date().toISOString().slice(0, 10)

  const [leads, due, unseen] = await Promise.all([
    listLeads(supabase, filters),
    dueFollowUps(supabase, today),
    unseenLeadCount(supabase),
  ])
  const stats = summarise(leads, new Date())

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Welcome back, {ctx.fullName}</h1>
        <Link href="/platform/leads" className="btn-primary">Open the pipeline</Link>
      </div>

      {unseen > 0 && (
        <p className="rounded-lg border border-blue-300 bg-blue-50 p-3" data-testid="unseen-leads">
          <Link href="/platform/leads" className="font-medium text-blue-800 underline">
            {unseen} new {unseen === 1 ? 'lead' : 'leads'} nobody has opened yet
          </Link>
        </p>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Due today</h2>
        {due.length === 0 ? (
          <p className="text-gray-600">Nothing to chase today.</p>
        ) : (
          <ul className="space-y-2" data-testid="due-today">
            {due.map((lead) => (
              <li key={lead.id} className="card flex flex-wrap items-center justify-between gap-3">
                <Link href={`/platform/leads/${lead.id}`} className="font-medium text-blue-700 underline">
                  {lead.schoolName}
                </Link>
                <span className={lead.nextFollowUpAt! < today ? 'text-sm text-red-700' : 'text-sm text-gray-600'}>
                  {lead.nextFollowUpAt! < today ? `Overdue since ${lead.nextFollowUpAt}` : 'Due today'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Pipeline</h2>
          {/* SA-16: the same date range the table view uses, so the two never disagree. */}
          <form className="flex flex-wrap items-end gap-2">
            <label className="block">
              <span className="text-xs text-gray-600">From</span>
              <input type="date" name="from" defaultValue={filters.from ?? ''} className="input mt-0" />
            </label>
            <label className="block">
              <span className="text-xs text-gray-600">To</span>
              <input type="date" name="to" defaultValue={filters.to ?? ''} className="input mt-0" />
            </label>
            <button type="submit" className="btn-secondary px-3 py-1.5 text-sm">Apply</button>
          </form>
        </div>

        <StatTiles
          stats={[
            { label: 'New this week', value: stats.newThisWeek },
            { label: 'New this month', value: stats.newThisMonth },
            { label: 'Win rate', value: stats.winRate === null ? '—' : `${Math.round(stats.winRate * 100)}%` },
            { label: 'Open leads', value: leads.filter((l) => l.stage !== 'won' && l.stage !== 'lost').length },
          ]}
        />

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="card">
            <h3 className="font-medium">By stage</h3>
            <ul className="mt-2 space-y-1 text-sm">
              {LEAD_STAGES.map((stage) => (
                <li key={stage} className="flex justify-between">
                  <span className="text-gray-600">{STAGE_LABELS[stage]}</span>
                  <span>{stats.byStage[stage]}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="card">
            <h3 className="font-medium">By form</h3>
            <ul className="mt-2 space-y-1 text-sm">
              <li className="flex justify-between"><span className="text-gray-600">Request a demo</span><span>{stats.bySource.demo}</span></li>
              <li className="flex justify-between"><span className="text-gray-600">Contact us</span><span>{stats.bySource.contact}</span></li>
            </ul>
          </div>
          <div className="card">
            <h3 className="font-medium">Why we lose</h3>
            {stats.topLostReasons.length === 0 ? (
              <p className="mt-2 text-sm text-gray-600">Nothing lost yet.</p>
            ) : (
              <ul className="mt-2 space-y-1 text-sm">
                {stats.topLostReasons.map(({ reason, count }) => (
                  <li key={reason} className="flex justify-between">
                    <span className="text-gray-600">{LOST_REASON_LABELS[reason]}</span>
                    <span>{count}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}
