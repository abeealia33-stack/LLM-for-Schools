'use client'
import { useActionState } from 'react'
import { SubmitButton } from '@/components/submit-button'
import type { TeacherName } from '@/lib/classes/classes'
import { initialFormState, type FormState } from './form-state'
import { TeacherSelect } from './teacher-select'

export function CreateClassForm(props: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>
  /** Admins pick a class teacher; teachers become the class teacher themselves */
  teachers?: TeacherName[]
}) {
  const [state, action] = useActionState(props.action, initialFormState)
  return (
    <form action={action} className="card grid gap-3 sm:grid-cols-3">
      <label className="block">
        <span className="text-sm font-medium">Class name</span>
        <input name="name" required placeholder="Grade 7B" className="input" />
        {state.errors.name && <p className="field-error">{state.errors.name}</p>}
      </label>
      {props.teachers && (
        <TeacherSelect
          name="classTeacherId"
          label="Class teacher (optional)"
          teachers={props.teachers}
          emptyLabel="No class teacher yet"
          error={state.errors.classTeacherId}
        />
      )}
      <div className="flex items-end">
        <SubmitButton pendingText="Creating…" className="btn-primary">Create class</SubmitButton>
      </div>
    </form>
  )
}
