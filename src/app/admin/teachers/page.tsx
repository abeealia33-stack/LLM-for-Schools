import { requireSchoolAdmin } from '@/lib/auth/guards'
import { createClient } from '@/lib/supabase/server'
import { listTeachers } from '@/lib/school/teachers'
import { CanCreateToggle, InviteTeacherForm, TeacherRowActions } from './teacher-forms'

export default async function TeachersPage() {
  const { school } = await requireSchoolAdmin()
  const teachers = await listTeachers(await createClient(), school.schoolId)

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Teachers</h1>

      <section className="space-y-2">
        <h2 className="font-medium">Invite a teacher</h2>
        <InviteTeacherForm schoolName={school.schoolName} />
      </section>

      <section className="space-y-3">
        <h2 className="font-medium">All teachers ({teachers.length})</h2>
        {teachers.length === 0 ? (
          <p className="text-gray-600">No teachers yet.</p>
        ) : (
          <ul className="space-y-3">
            {teachers.map((t) => (
              <li key={t.userId} className="card space-y-3" data-testid="teacher-row">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium">{t.fullName}</p>
                    <p className="break-all text-sm text-gray-600">
                      <span className="font-mono">{t.login}</span>
                      {t.phone && <> · {t.phone}</>}
                    </p>
                  </div>
                  <CanCreateToggle userId={t.userId} value={t.canCreateClasses} />
                </div>
                <TeacherRowActions userId={t.userId} fullName={t.fullName} schoolName={school.schoolName} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
