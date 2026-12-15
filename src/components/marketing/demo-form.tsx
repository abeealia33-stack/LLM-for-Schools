'use client'
import { useActionState } from 'react'
import { requestDemoAction } from '@/app/(site)/actions'
import { initialDemoRequestState, type DemoRequestState } from '@/lib/marketing/form-state'
import { SubmitButton } from '@/components/submit-button'

function Field({
  label,
  name,
  error,
  defaultValue,
  type = 'text',
  hint,
  wide,
}: {
  label: string
  name: string
  error?: string
  defaultValue?: string
  type?: string
  hint?: string
  wide?: boolean
}) {
  // Hints and errors are described, not labelled: keeping them out of the <label> keeps each
  // field's accessible name to just its label.
  const hintId = hint ? `${name}-hint` : undefined
  const errorId = error ? `${name}-error` : undefined
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined

  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <label className="block">
        <span className="text-sm text-paper-mute">{label}</span>
        <input
          name={name}
          type={type}
          defaultValue={defaultValue}
          className="input-ink"
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
        />
      </label>
      {hint && (
        <p id={hintId} className="mt-1 text-xs text-paper-mute/70">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="mt-1 text-sm text-marigold" data-testid={`error-${name}`}>
          {error}
        </p>
      )}
    </div>
  )
}

export function DemoForm() {
  const [state, action] = useActionState<DemoRequestState, FormData>(requestDemoAction, initialDemoRequestState)

  if (state.sent) {
    return (
      <div className="rounded-2xl border border-marigold/40 bg-ink-deep/60 p-8" data-testid="demo-sent">
        <h3 className="font-display text-3xl">Request received</h3>
        <p className="mt-3 max-w-prose text-paper-mute">
          We have your details for {state.sent.schoolName} and will get in touch to arrange a walkthrough with
          your own classes and teachers.
        </p>
      </div>
    )
  }

  return (
    <form action={action} className="grid gap-5 sm:grid-cols-2" data-testid="demo-form" noValidate>
      <Field label="School name" name="schoolName" error={state.errors.schoolName} defaultValue={state.values.schoolName} />
      <Field label="Your name" name="contactName" error={state.errors.contactName} defaultValue={state.values.contactName} />
      <Field
        label="Email"
        name="email"
        type="email"
        error={state.errors.email}
        defaultValue={state.values.email}
        hint="An email or a phone number — whichever suits you."
      />
      <Field label="Phone" name="phone" type="tel" error={state.errors.phone} defaultValue={state.values.phone} />
      <Field label="City" name="city" error={state.errors.city} defaultValue={state.values.city} />
      <label className="block">
        <span className="text-sm text-paper-mute">Your role</span>
        <select name="role" defaultValue={state.values.role ?? ''} className="input-ink">
          <option value="">Prefer not to say</option>
          <option value="principal">Principal</option>
          <option value="owner">Owner</option>
          <option value="admin">Administrator</option>
          <option value="other">Something else</option>
        </select>
      </label>
      <Field
        label="Roughly how many students"
        name="studentCount"
        type="number"
        error={state.errors.studentCount}
        defaultValue={state.values.studentCount}
      />
      <label className="block sm:col-span-2">
        <span className="text-sm text-paper-mute">Anything we should know</span>
        <textarea
          name="message"
          rows={4}
          defaultValue={state.values.message}
          className="input-ink resize-y"
          placeholder="How many students and classes, and when you would like to start."
        />
        {state.errors.message && <p className="mt-1 text-sm text-marigold">{state.errors.message}</p>}
      </label>

      {/* Honeypot: hidden from people, irresistible to bots. */}
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="absolute left-[-9999px] h-px w-px opacity-0"
      />

      <div className="sm:col-span-2">
        <SubmitButton pendingText="Sending…" className="btn-marigold w-full sm:w-auto">
          Request a demo
        </SubmitButton>
      </div>
    </form>
  )
}
