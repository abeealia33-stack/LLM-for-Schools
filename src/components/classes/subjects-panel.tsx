import { createClient } from '@/lib/supabase/server'
import { schoolTeacherNames, type TeacherName } from '@/lib/classes/classes'
import { listSubjects } from '@/lib/classes/subjects'
import type { ClassRecord } from '@/lib/classes/access'
import { AddSubjectForm, RemoveSubjectButton } from './subject-forms'

export async function SubjectsPanel({ klass, canManage }: { klass: ClassRecord; canManage: boolean }) {
  const supabase = await createClient()
  const [subjects, teachers] = await Promise.all([
    listSubjects(supabase, klass),
    canManage ? schoolTeacherNames(supabase, klass.schoolId) : Promise.resolve<TeacherName[]>([]),
  ])

  return (
    <div className="space-y-6">
      {canManage && (
        <section className="space-y-2">
          <h2 className="font-medium">Assign a subject teacher</h2>
          <AddSubjectForm classId={klass.id} teachers={teachers} />
        </section>
      )}
      <section className="space-y-3">
        <h2 className="font-medium">Subjects ({subjects.length})</h2>
        {subjects.length === 0 ? (
          <p className="text-gray-600">No subjects yet.</p>
        ) : (
          <ul className="divide-y divide-gray-200 rounded-lg border border-gray-200 bg-white">
            {subjects.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 p-3" data-testid="subject-row">
                <div className="min-w-0">
                  <p className="font-medium">{s.subject}</p>
                  <p className="text-sm text-gray-600">{s.teacherName ?? 'Teacher no longer at the school'}</p>
                </div>
                {canManage && <RemoveSubjectButton classId={klass.id} subjectId={s.id} subject={s.subject} />}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
