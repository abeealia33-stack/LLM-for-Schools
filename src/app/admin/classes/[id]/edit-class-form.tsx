'use client'
import { useActionState } from 'react'
import { SubmitButton } from '@/components/submit-button'
import { TeacherSelect } from '@/components/classes/teacher-select'
import { initialFormState, type FormState } from '@/components/classes/form-state'
import type { ClassRecord } from '@/lib/classes/access'
import type { TeacherName } from '@/lib/classes/classes'
import { updateClassAction } from '../actions'

export function EditClassForm({ klass, teachers }: { klass: ClassRecord; teachers: TeacherName[] }) {
  const [state, action] = useActionState<FormState, FormData>(updateClassAction.bind(null, klass.id), initialFormState)
  return (
    <form action={action} className="mt-3 grid gap-3 sm:grid-cols-3">
      <label className="block">
        <span className="text-sm font-medium">Class name</span>
        <input name="name" required defaultValue={klass.name} className="input" />
        {state.errors.name && <p className="field-error">{state.errors.name}</p>}
      </label>
      <TeacherSelect
        name="classTeacherId"
        label="Class teacher"
        teachers={teachers}
        emptyLabel="No class teacher"
        defaultValue={klass.classTeacherId ?? ''}
        error={state.errors.classTeacherId}
      />
      <div className="flex items-end gap-3">
        <SubmitButton pendingText="Saving…" className="btn-primary">Save class</SubmitButton>
        {state.ok && <span className="text-sm text-green-700">Saved.</span>}
      </div>
    </form>
  )
}
