'use client'
import { useActionState } from 'react'
import { SubmitButton } from '@/components/submit-button'
import type { TeacherName } from '@/lib/classes/classes'
import { addSubjectAction, removeSubjectAction } from './actions'
import { initialFormState, type FormState } from './form-state'
import { TeacherSelect } from './teacher-select'

export function AddSubjectForm({ classId, teachers }: { classId: string; teachers: TeacherName[] }) {
  const [state, action] = useActionState<FormState, FormData>(addSubjectAction.bind(null, classId), initialFormState)
  return (
    <form action={action} className="card grid gap-3 sm:grid-cols-3">
      <label className="block">
        <span className="text-sm font-medium">Subject</span>
        <input name="subject" required placeholder="Maths" className="input" />
        {state.errors.subject && <p className="field-error">{state.errors.subject}</p>}
      </label>
      <TeacherSelect name="teacherId" label="Teacher" teachers={teachers} emptyLabel="Choose a teacher" error={state.errors.teacherId} />
      <div className="flex items-end">
        <SubmitButton pendingText="Assigning…" className="btn-primary">Assign subject</SubmitButton>
      </div>
    </form>
  )
}

export function RemoveSubjectButton(props: { classId: string; subjectId: string; subject: string }) {
  return (
    <form
      action={removeSubjectAction.bind(null, props.classId, props.subjectId)}
      onSubmit={(e) => {
        if (!confirm(`Remove ${props.subject} from this class?`)) e.preventDefault()
      }}
    >
      <SubmitButton pendingText="Removing…" className="btn-secondary">Remove</SubmitButton>
    </form>
  )
}
