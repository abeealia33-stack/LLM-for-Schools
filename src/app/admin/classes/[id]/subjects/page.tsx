import { requireClassRole } from '@/lib/classes/guards'
import { SubjectsPanel } from '@/components/classes/subjects-panel'

export default async function AdminClassSubjectsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { klass } = await requireClassRole(id, ['admin'])
  return <SubjectsPanel klass={klass} canManage />
}
