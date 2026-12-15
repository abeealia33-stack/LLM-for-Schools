'use client'
import { useActionState } from 'react'
import { SubmitButton } from '@/components/submit-button'
import { CredentialsCard } from '@/components/credentials-card'
import type { StudentRow } from '@/lib/students/students'
import {
  addStudentAction, removeStudentAction, resetGuardianPasswordAction, resetStudentPasswordAction,
  type AddStudentState, type StudentRowState,
} from './actions'
import { LoginSlips } from './login-slips'

const emptyRow: StudentRowState = { error: null, reset: null }

export function AddStudentForm({ classId, schoolName }: { classId: string; schoolName: string }) {
  const [state, action] = useActionState<AddStudentState, FormData>(
    addStudentAction.bind(null, classId),
    { errors: {}, slips: [] },
  )
  const e = state.errors

  return (
    <div className="space-y-4">
      <LoginSlips schoolName={schoolName} slips={state.slips} />
      <form action={action} className="card grid gap-3 sm:grid-cols-2 print:hidden">
        <label className="block">
          <span className="text-sm font-medium">Student name</span>
          <input name="fullName" required className="input" />
          {e.fullName && <p className="field-error">{e.fullName}</p>}
        </label>
        <label className="block">
          <span className="text-sm font-medium">Roll number</span>
          <input name="rollNo" required className="input" />
          {e.rollNo && <p className="field-error">{e.rollNo}</p>}
        </label>
        <label className="block">
          <span className="text-sm font-medium">Parent name (optional)</span>
          <input name="guardianName" className="input" />
          {e.guardianName && <p className="field-error">{e.guardianName}</p>}
        </label>
        <label className="block">
          <span className="text-sm font-medium">Parent phone (optional)</span>
          <input name="guardianPhone" type="tel" className="input" />
          {e.guardianPhone && <p className="field-error">{e.guardianPhone}</p>}
        </label>
        <p className="text-xs text-gray-500 sm:col-span-2">A student login and a parent login are created.</p>
        <div className="sm:col-span-2">
          <SubmitButton pendingText="Adding…" className="btn-primary">Add student</SubmitButton>
        </div>
      </form>
    </div>
  )
}

function ConfirmButton(props: {
  action: (formData: FormData) => void
  confirmText: string
  label: string
  pendingText: string
}) {
  return (
    <form
      action={props.action}
      onSubmit={(e) => {
        if (!confirm(props.confirmText)) e.preventDefault()
      }}
    >
      <SubmitButton pendingText={props.pendingText} className="btn-secondary">{props.label}</SubmitButton>
    </form>
  )
}

export function StudentRowActions(props: { classId: string; student: StudentRow; schoolName: string }) {
  const { student } = props
  const [studentReset, resetStudent] = useActionState<StudentRowState, FormData>(
    resetStudentPasswordAction.bind(null, props.classId, student.id), emptyRow,
  )
  const [guardianReset, resetGuardian] = useActionState<StudentRowState, FormData>(
    resetGuardianPasswordAction.bind(null, props.classId, student.id), emptyRow,
  )
  const [removal, remove] = useActionState<StudentRowState, FormData>(
    removeStudentAction.bind(null, props.classId, student.id), emptyRow,
  )
  const error = studentReset.error ?? guardianReset.error ?? removal.error

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <ConfirmButton
          action={resetStudent}
          confirmText={`Reset the password for ${student.fullName}? They will be signed out everywhere.`}
          label="Reset student password"
          pendingText="Resetting…"
        />
        {student.guardian && (
          <ConfirmButton
            action={resetGuardian}
            confirmText={`Reset the password for ${student.guardian.fullName}? They will be signed out everywhere.`}
            label="Reset parent password"
            pendingText="Resetting…"
          />
        )}
        <ConfirmButton
          action={remove}
          confirmText={`Remove ${student.fullName} from this class? Their parent loses access if no other child is linked.`}
          label="Remove"
          pendingText="Removing…"
        />
      </div>
      {error && <p className="field-error">{error}</p>}
      {studentReset.reset && (
        <CredentialsCard schoolName={props.schoolName} fullName={student.fullName} {...studentReset.reset} />
      )}
      {guardianReset.reset && student.guardian && (
        <CredentialsCard schoolName={props.schoolName} fullName={student.guardian.fullName} {...guardianReset.reset} />
      )}
    </div>
  )
}
