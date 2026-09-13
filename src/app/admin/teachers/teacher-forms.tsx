'use client'
import { useActionState } from 'react'
import {
  inviteTeacherAction, removeTeacherAction, resetTeacherPasswordAction, setCanCreateAction,
  type InviteState, type TeacherRowState,
} from './actions'
import { SubmitButton } from '@/components/submit-button'
import { CredentialsCard } from '@/components/credentials-card'

const emptyRow: TeacherRowState = { error: null, reset: null }

export function InviteTeacherForm({ schoolName }: { schoolName: string }) {
  const [state, action] = useActionState<InviteState, FormData>(inviteTeacherAction, { errors: {}, created: null })
  return (
    <div className="space-y-3">
      {state.created && <CredentialsCard schoolName={schoolName} {...state.created} />}
      <form action={action} className="card grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className="text-sm font-medium">Teacher name</span>
          <input name="teacherFullName" required className="input" />
          {state.errors.fullName && <p className="field-error">{state.errors.fullName}</p>}
        </label>
        <label className="block">
          <span className="text-sm font-medium">Email (optional)</span>
          <input name="teacherEmail" type="email" className="input" />
          {state.errors.email && <p className="field-error">{state.errors.email}</p>}
        </label>
        <label className="block">
          <span className="text-sm font-medium">Phone (optional)</span>
          <input name="teacherPhone" type="tel" className="input" />
        </label>
        <p className="text-xs text-gray-500 sm:col-span-3">
          Without an email, a username like hina.khan@school-address is created.
        </p>
        <div className="sm:col-span-3">
          <SubmitButton pendingText="Inviting…" className="btn-primary">Invite teacher</SubmitButton>
        </div>
      </form>
    </div>
  )
}

export function CanCreateToggle({ userId, value }: { userId: string; value: boolean }) {
  return (
    <form action={setCanCreateAction.bind(null, userId, !value)}>
      <button
        type="submit"
        role="switch"
        aria-checked={value}
        aria-label="Can create classes"
        className="flex items-center gap-2 text-sm"
      >
        <span className={`relative h-6 w-11 rounded-full transition ${value ? 'bg-blue-600' : 'bg-gray-300'}`}>
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${value ? 'left-5' : 'left-0.5'}`} />
        </span>
        Can create classes
      </button>
    </form>
  )
}

export function TeacherRowActions(props: { userId: string; fullName: string; schoolName: string }) {
  const [removeState, removeAction] = useActionState<TeacherRowState, FormData>(
    removeTeacherAction.bind(null, props.userId),
    emptyRow,
  )
  const [resetState, resetAction] = useActionState<TeacherRowState, FormData>(
    resetTeacherPasswordAction.bind(null, props.userId),
    emptyRow,
  )
  const error = removeState.error ?? resetState.error

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <form
          action={resetAction}
          onSubmit={(e) => {
            if (!confirm(`Reset the password for ${props.fullName}? They will be signed out everywhere.`)) e.preventDefault()
          }}
        >
          <SubmitButton pendingText="Resetting…" className="btn-secondary">Reset password</SubmitButton>
        </form>
        <form
          action={removeAction}
          onSubmit={(e) => {
            if (!confirm(`Remove ${props.fullName} from this school?`)) e.preventDefault()
          }}
        >
          <SubmitButton pendingText="Removing…" className="btn-secondary">Remove</SubmitButton>
        </form>
      </div>
      {error && <p className="field-error">{error}</p>}
      {resetState.reset && (
        <CredentialsCard schoolName={props.schoolName} fullName={props.fullName} {...resetState.reset} />
      )}
    </div>
  )
}
