import { CLASS_READERS, requireClassRole } from '@/lib/classes/guards'
import { SubjectsPanel } from '@/components/classes/subjects-panel'

export default async function TeacherClassSubjectsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { klass, role } = await requireClassRole(id, CLASS_READERS)
  return <SubjectsPanel klass={klass} canManage={role === 'class_teacher'} />
}
