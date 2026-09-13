import Link from 'next/link'
import { requireSchoolAdmin } from '@/lib/auth/guards'
import { createClient } from '@/lib/supabase/server'

export default async function AdminDashboard() {
  const { school } = await requireSchoolAdmin()
  const supabase = await createClient()

  const active = () =>
    supabase
      .from('memberships')
      .select('user_id', { count: 'exact', head: true })
      .eq('school_id', school.schoolId)
      .eq('active', true)

  const [admins, teachers, creators] = await Promise.all([
    active().eq('role', 'admin'),
    active().eq('role', 'teacher'),
    active().eq('role', 'teacher').eq('can_create_classes', true),
  ])
  for (const r of [admins, teachers, creators]) if (r.error) throw r.error

  const tiles = [
    { label: 'Teachers', value: teachers.count ?? 0, testId: 'tile-teachers' },
    { label: 'Can create classes', value: creators.count ?? 0, testId: 'tile-creators' },
    { label: 'Admins', value: admins.count ?? 0, testId: 'tile-admins' },
  ]

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {tiles.map((t) => (
          <div key={t.label} className="card text-center" data-testid={t.testId}>
            <div className="text-3xl font-semibold">{t.value}</div>
            <div className="text-sm text-gray-600">{t.label}</div>
          </div>
        ))}
      </section>
      <section className="flex flex-wrap gap-2">
        <Link href="/admin/teachers" className="btn-primary">Invite a teacher</Link>
        <Link href="/admin/settings" className="btn-secondary">School settings</Link>
      </section>
    </div>
  )
}
