import { CLASS_READERS, requireClassRole } from '@/lib/classes/guards'

export default async function TeacherClassPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { role } = await requireClassRole(id, CLASS_READERS)
  return (
    <div className="space-y-6">
      <p className="text-sm text-gray-600 print:hidden">
        {role === 'class_teacher' ? 'You are the class teacher of this class.' : 'You teach a subject in this class.'}
      </p>
    </div>
  )
}
