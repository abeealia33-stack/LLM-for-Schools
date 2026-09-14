import type { TeacherName } from '@/lib/classes/classes'

export function TeacherSelect(props: {
  name: string
  label: string
  teachers: TeacherName[]
  emptyLabel: string
  defaultValue?: string
  error?: string
}) {
  return (
    <label className="block">
      <span className="text-sm font-medium">{props.label}</span>
      <select name={props.name} defaultValue={props.defaultValue ?? ''} className="input">
        <option value="">{props.emptyLabel}</option>
        {props.teachers.map((t) => (
          <option key={t.userId} value={t.userId}>{t.fullName}</option>
        ))}
      </select>
      {props.error && <p className="field-error">{props.error}</p>}
    </label>
  )
}
