'use client'
import { useActionState } from 'react'
import {
  addNoteAction, editLeadAction, mergeLeadsAction, setFollowUpAction, type LeadFormState,
} from '@/app/platform/leads/actions'
import { SubmitButton } from '@/components/submit-button'
import type { Lead } from '@/lib/leads/leads'
import type { DuplicateMatch } from '@/lib/leads/duplicates'

const initial: LeadFormState = { errors: {}, done: false }

export function NoteForm({ leadId }: { leadId: string }) {
  const [state, action] = useActionState(addNoteAction.bind(null, leadId), initial)
  return (
    <form action={action} className="space-y-2" data-testid="note-form">
      <label className="block">
        <span className="text-sm font-medium">Add a note</span>
        <textarea
          name="body"
          rows={3}
          className="input"
          placeholder="Called, principal wants a demo next week"
          // The key resets the box after a successful save without a controlled value.
          key={state.done ? 'saved' : 'editing'}
        />
      </label>
      {state.errors.body && <p className="field-error">{state.errors.body}</p>}
      <SubmitButton pendingText="Saving…" className="btn-secondary px-3 py-1.5 text-sm">Save note</SubmitButton>
    </form>
  )
}

export function FollowUpForm({ leadId, current }: { leadId: string; current: string | null }) {
  const [state, action] = useActionState(setFollowUpAction.bind(null, leadId), initial)
  return (
    <form action={action} className="flex flex-wrap items-end gap-2" data-testid="follow-up-form">
      <label className="block">
        <span className="text-sm font-medium">Next follow-up</span>
        <input type="date" name="date" defaultValue={current ?? ''} className="input" />
      </label>
      <SubmitButton pendingText="Saving…" className="btn-secondary px-3 py-1.5 text-sm">Save</SubmitButton>
      {state.errors.date && <p className="field-error">{state.errors.date}</p>}
    </form>
  )
}

export function EditLeadForm({ lead }: { lead: Lead }) {
  const [state, action] = useActionState(editLeadAction.bind(null, lead.id), initial)
  return (
    <details className="card">
      <summary className="cursor-pointer font-medium">Edit details</summary>
      <form action={action} className="mt-3 grid gap-3 sm:grid-cols-2" data-testid="edit-lead-form">
        {[
          ['schoolName', 'School name', lead.schoolName],
          ['contactName', 'Contact name', lead.contactName],
          ['email', 'Email', lead.email ?? ''],
          ['phone', 'Phone', lead.phone ?? ''],
          ['city', 'City', lead.city ?? ''],
        ].map(([name, label, value]) => (
          <label key={name} className="block">
            <span className="text-sm font-medium">{label}</span>
            <input name={name} defaultValue={value} className="input" />
            {state.errors[name] && <p className="field-error">{state.errors[name]}</p>}
          </label>
        ))}
        <label className="block">
          <span className="text-sm font-medium">Role</span>
          <select name="role" defaultValue={lead.role ?? ''} className="input">
            <option value="">Not given</option>
            <option value="principal">Principal</option>
            <option value="owner">Owner</option>
            <option value="admin">Administrator</option>
            <option value="other">Something else</option>
          </select>
        </label>
        <label className="block">
          <span className="text-sm font-medium">Students</span>
          <input
            name="studentCount"
            type="number"
            defaultValue={lead.studentCount ?? ''}
            className="input"
          />
          {state.errors.studentCount && <p className="field-error">{state.errors.studentCount}</p>}
        </label>
        <div className="sm:col-span-2">
          <SubmitButton pendingText="Saving…" className="btn-primary">Save changes</SubmitButton>
        </div>
      </form>
    </details>
  )
}

export function DuplicateBanner({ leadId, matches }: { leadId: string; matches: DuplicateMatch[] }) {
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-4" data-testid="duplicate-banner">
      <p className="font-medium text-amber-900">Possible duplicate</p>
      <ul className="mt-2 space-y-2 text-sm">
        {matches.map((match) => (
          <li key={`${match.kind}-${match.id}`} className="flex flex-wrap items-center gap-2">
            <a
              href={match.kind === 'lead' ? `/platform/leads/${match.id}` : `/platform/schools/${match.id}`}
              className="text-blue-700 underline"
            >
              {match.name}
            </a>
            <span className="text-gray-600">({match.kind === 'lead' ? 'lead' : 'existing school'})</span>
            {match.kind === 'lead' && <MergeButton winnerId={leadId} loserId={match.id} />}
          </li>
        ))}
      </ul>
    </div>
  )
}

function MergeButton({ winnerId, loserId }: { winnerId: string; loserId: string }) {
  const [state, action] = useActionState(mergeLeadsAction.bind(null, winnerId, loserId), initial)
  return (
    <form action={action}>
      <SubmitButton pendingText="Merging…" className="btn-secondary px-2 py-1 text-xs">
        Merge into this lead
      </SubmitButton>
      {state.errors.merge && <p className="field-error">{state.errors.merge}</p>}
    </form>
  )
}
