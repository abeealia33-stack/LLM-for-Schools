import { createClient } from '@/lib/supabase/server'
import { listClassStudents } from '@/lib/students/students'
import type { ClassRecord } from '@/lib/classes/access'
import { AddStudentForm, StudentRowActions } from './student-forms'

export async function StudentsPanel(props: { klass: ClassRecord; canManage: boolean; schoolName: string }) {
  const { klass, canManage, schoolName } = props
  const students = await listClassStudents(await createClient(), klass.id)

  return (
    <div className="space-y-6">
      {canManage && (
        <section className="space-y-2">
          <h2 className="font-medium print:hidden">Add a student</h2>
          <AddStudentForm classId={klass.id} schoolName={schoolName} />
        </section>
      )}
      <section className="space-y-3 print:hidden">
        <h2 className="font-medium">Students ({students.length})</h2>
        {students.length === 0 ? (
          <p className="text-gray-600">No students yet.</p>
        ) : (
          <ul className="space-y-3">
            {students.map((s) => (
              <li key={s.id} className="card space-y-3" data-testid="student-row">
                <div className="min-w-0 space-y-0.5">
                  <p className="font-medium">
                    <span className="text-gray-500">{s.rollNo}.</span> {s.fullName}
                  </p>
                  <p className="break-all text-sm text-gray-600">
                    Student login: <span className="font-mono">{s.login}</span>
                  </p>
                  {s.guardian && (
                    <p className="break-all text-sm text-gray-600">
                      Parent: {s.guardian.fullName} · <span className="font-mono">{s.guardian.login}</span>
                    </p>
                  )}
                </div>
                {canManage && <StudentRowActions classId={klass.id} student={s} schoolName={schoolName} />}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
