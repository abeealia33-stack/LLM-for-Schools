import { requireClassRole } from '@/lib/classes/guards'
import { createClient } from '@/lib/supabase/server'
import { schoolTeacherNames } from '@/lib/classes/classes'
import { StudentsPanel } from '@/components/classes/students-panel'
import { EditClassForm } from './edit-class-form'

export default async function AdminClassPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { klass, school } = await requireClassRole(id, ['admin'])
  const teachers = await schoolTeacherNames(await createClient(), klass.schoolId)

  return (
    <div className="space-y-6">
      <details className="card print:hidden">
        <summary className="cursor-pointer font-medium">Edit class</summary>
        <EditClassForm klass={klass} teachers={teachers} />
      </details>
      <StudentsPanel klass={klass} canManage schoolName={school.schoolName} />
    </div>
  )
}
