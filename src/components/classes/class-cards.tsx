import Link from 'next/link'
import type { ClassSummary } from '@/lib/classes/classes'

export function ClassCards(props: {
  classes: ClassSummary[]
  basePath: string
  emptyText: string
  /** When set, each card shows how this teacher is involved in the class */
  userId?: string
}) {
  if (props.classes.length === 0) return <p className="text-gray-600">{props.emptyText}</p>
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {props.classes.map((c) => {
        const involvement = [c.classTeacherId === props.userId ? 'Class teacher' : null, ...c.mySubjects]
          .filter((v): v is string => v !== null)
        return (
          <li key={c.id}>
            <Link href={`${props.basePath}/${c.id}`} className="card block hover:border-blue-400" data-testid="class-card">
              <p className="font-semibold">{c.name}</p>
              <p className="text-sm text-gray-600">
                {c.studentCount} {c.studentCount === 1 ? 'student' : 'students'} · {c.classTeacherName ?? 'No class teacher'}
              </p>
              {props.userId && involvement.length > 0 && (
                <p className="mt-1 text-xs font-medium text-blue-700">{involvement.join(' · ')}</p>
              )}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
