import { CLASS_READERS, requireClassRole } from '@/lib/classes/guards'
import { StudentsPanel } from '@/components/classes/students-panel'

export default async function TeacherClassPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { klass, role, school } = await requireClassRole(id, CLASS_READERS)
  return (
    <div className="space-y-6">
      <p className="text-sm text-gray-600 print:hidden">
        {role === 'class_teacher' ? 'You are the class teacher of this class.' : 'You teach a subject in this class.'}
      </p>
      <StudentsPanel klass={klass} canManage={role === 'class_teacher'} schoolName={school.schoolName} />
    </div>
  )
}
