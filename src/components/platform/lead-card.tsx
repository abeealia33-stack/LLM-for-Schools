import Link from 'next/link'
import type { Lead } from '@/lib/leads/leads'
import { daysInStage } from '@/lib/leads/stages'
import { MoveStageForm } from './move-stage-form'

export function LeadCard({ lead }: { lead: Lead }) {
  const days = daysInStage(lead.stageChangedAt)
  return (
    <article className="card space-y-2" data-testid="lead-card">
      <div className="flex items-start justify-between gap-2">
        <Link href={`/platform/leads/${lead.id}`} className="font-medium text-blue-700 underline">
          {lead.schoolName}
        </Link>
        {lead.seenAt === null && (
          <span className="rounded-full bg-blue-600 px-2 py-0.5 text-xs text-white">New</span>
        )}
      </div>
      <p className="text-sm text-gray-700">{lead.contactName}</p>
      <p className="text-sm text-gray-600">
        {lead.city ?? 'City not given'}
        {lead.studentCount !== null && <> · {lead.studentCount} students</>}
      </p>
      <p className="text-xs text-gray-500">
        {days === 0 ? 'Moved today' : `${days} day${days === 1 ? '' : 's'} in this stage`}
      </p>
      <MoveStageForm leadId={lead.id} from={lead.stage} />
    </article>
  )
}
