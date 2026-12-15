'use client'
import Link from 'next/link'
import { useActionState, useState } from 'react'
import { moveStageAction, type MoveState } from '@/app/platform/leads/actions'
import { allowedTargets, LOST_REASON_LABELS, LOST_REASONS, STAGE_LABELS, type LeadStage } from '@/lib/leads/stages'
import { SubmitButton } from '@/components/submit-button'

const initial: MoveState = { error: null, wonLeadId: null }

/**
 * A select and a button rather than drag-and-drop: it works on a phone, by keyboard and
 * without JavaScript, and every move still goes through the one server action.
 */
export function MoveStageForm({ leadId, from }: { leadId: string; from: LeadStage }) {
  const [state, action] = useActionState(moveStageAction.bind(null, leadId), initial)
  const [to, setTo] = useState<LeadStage | ''>('')

  if (state.wonLeadId) {
    return (
      <Link href={`/platform/schools/new?lead=${state.wonLeadId}`} className="btn-primary px-3 py-1.5 text-sm">
        Create school
      </Link>
    )
  }

  return (
    <form action={action} className="space-y-2">
      <label className="block">
        <span className="sr-only">Move to stage</span>
        <select
          name="to"
          value={to}
          onChange={(e) => setTo(e.target.value as LeadStage)}
          className="input mt-0 py-1.5 text-sm"
        >
          <option value="">Move to…</option>
          {allowedTargets(from).map((stage) => (
            <option key={stage} value={stage}>{STAGE_LABELS[stage]}</option>
          ))}
        </select>
      </label>

      {/* SA-12 and SA-13: two stages need more before they will commit. */}
      {to === 'demo_scheduled' && (
        <label className="block">
          <span className="text-xs text-gray-600">Demo date and time</span>
          <input type="datetime-local" name="demoAt" required className="input mt-0 py-1.5 text-sm" />
        </label>
      )}
      {to === 'lost' && (
        <>
          <label className="block">
            <span className="text-xs text-gray-600">Why was it lost?</span>
            <select name="lostReason" required className="input mt-0 py-1.5 text-sm">
              <option value="">Choose a reason</option>
              {LOST_REASONS.map((reason) => (
                <option key={reason} value={reason}>{LOST_REASON_LABELS[reason]}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-gray-600">Note (required for “Other”)</span>
            <input name="lostNote" className="input mt-0 py-1.5 text-sm" />
          </label>
        </>
      )}

      {to !== '' && (
        <SubmitButton pendingText="Moving…" className="btn-secondary px-3 py-1.5 text-sm">Move</SubmitButton>
      )}
      {state.error && <p className="field-error">{state.error}</p>}
    </form>
  )
}
