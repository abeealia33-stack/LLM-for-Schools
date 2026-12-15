import Link from 'next/link'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { requireSuperAdmin } from '@/lib/auth/guards'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { leadById, markLeadSeen } from '@/lib/leads/leads'
import { leadTimeline } from '@/lib/leads/events'
import { findDuplicates } from '@/lib/leads/duplicates'
import { isOpenStage, LOST_REASON_LABELS } from '@/lib/leads/stages'
import { StageBadge } from '@/components/platform/stage-badge'
import { ContactButtons } from '@/components/platform/contact-buttons'
import { MoveStageForm } from '@/components/platform/move-stage-form'
import { LeadTimeline } from '@/components/platform/lead-timeline'
import { DuplicateBanner, EditLeadForm, FollowUpForm, NoteForm } from '@/components/platform/lead-forms'

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSuperAdmin()
  const { id } = await params
  if (!z.uuid().safeParse(id).success) notFound()

  const supabase = await createClient()
  const lead = await leadById(supabase, id)
  if (!lead) notFound()

  // Opening the lead is what "someone has looked at it" means; this clears the nav badge.
  await markLeadSeen(createAdminClient(), id)

  const [events, duplicates] = await Promise.all([
    leadTimeline(supabase, id),
    findDuplicates(supabase, lead),
  ])

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Link href="/platform/leads" className="text-sm text-blue-700 underline">← Pipeline</Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold">{lead.schoolName}</h1>
          <StageBadge stage={lead.stage} />
        </div>
        <p className="text-sm text-gray-600">
          {lead.contactName}
          {lead.role && <> · {lead.role}</>}
          {lead.city && <> · {lead.city}</>}
          {lead.studentCount !== null && <> · about {lead.studentCount} students</>}
        </p>
      </div>

      {duplicates.length > 0 && <DuplicateBanner leadId={lead.id} matches={duplicates} />}

      {lead.schoolId && (
        <p className="rounded-lg border border-green-300 bg-green-50 p-3 text-sm" data-testid="lead-school-link">
          This lead became a school —{' '}
          <Link href={`/platform/schools/${lead.schoolId}`} className="text-blue-700 underline">
            open it
          </Link>
          .
        </p>
      )}

      <ContactButtons lead={lead} />

      <section className="grid gap-4 sm:grid-cols-2">
        <div className="card space-y-2">
          <h2 className="font-semibold">Move this lead</h2>
          <MoveStageForm leadId={lead.id} from={lead.stage} />
          {lead.stage === 'lost' && lead.lostReason && (
            <p className="text-sm text-gray-600">
              Lost: {LOST_REASON_LABELS[lead.lostReason]}
              {lead.lostNote && <> — {lead.lostNote}</>}
            </p>
          )}
          {lead.demoAt && (
            <p className="text-sm text-gray-600">
              Demo: {new Date(lead.demoAt).toLocaleString('en-GB')}
            </p>
          )}
        </div>
        <div className="card">
          {/* SA-12: only a lead still in play can be chased. */}
          {isOpenStage(lead.stage) ? (
            <FollowUpForm leadId={lead.id} current={lead.nextFollowUpAt} />
          ) : (
            <p className="text-sm text-gray-600">This lead is closed, so there is nothing to follow up.</p>
          )}
        </div>
      </section>

      {lead.message && (
        <section className="card">
          <h2 className="font-semibold">What they wrote</h2>
          <p className="mt-1 max-w-prose whitespace-pre-line text-sm text-gray-700">{lead.message}</p>
        </section>
      )}

      <EditLeadForm lead={lead} />

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">History</h2>
        <NoteForm leadId={lead.id} />
        <LeadTimeline events={events} />
      </section>
    </div>
  )
}
