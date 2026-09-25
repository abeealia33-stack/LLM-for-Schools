import type { Lead } from '@/lib/leads/leads'
import { LEAD_STAGES, STAGE_LABELS } from '@/lib/leads/stages'
import { LeadCard } from './lead-card'

export function PipelineBoard({ leads }: { leads: Lead[] }) {
  return (
    // One horizontally scrolling row of columns: seven stages never fit a phone screen,
    // and scrolling beats collapsing a stage out of sight.
    <div className="-mx-4 overflow-x-auto px-4 pb-2">
      <div className="flex min-w-max gap-4">
        {LEAD_STAGES.map((stage) => {
          const column = leads.filter((l) => l.stage === stage)
          return (
            <section key={stage} className="w-72 shrink-0" aria-label={STAGE_LABELS[stage]}>
              <h2 className="mb-2 flex items-baseline justify-between text-sm font-semibold">
                {STAGE_LABELS[stage]}
                <span className="text-gray-500">{column.length}</span>
              </h2>
              <div className="space-y-3">
                {column.map((lead) => (
                  <LeadCard key={lead.id} lead={lead} />
                ))}
                {column.length === 0 && (
                  <p className="rounded-lg border border-dashed border-gray-300 p-3 text-sm text-gray-500">
                    Nothing here
                  </p>
                )}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
