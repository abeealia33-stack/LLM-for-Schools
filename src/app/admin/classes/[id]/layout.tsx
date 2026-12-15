import { requireClassRole } from '@/lib/classes/guards'
import { ClassHeader } from '@/components/classes/class-header'

export default async function AdminClassLayout(props: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await props.params
  const { klass } = await requireClassRole(id, ['admin'])
  return (
    <div className="space-y-6">
      <ClassHeader klass={klass} basePath={`/admin/classes/${klass.id}`} backHref="/admin/classes" backLabel="Classes" />
      {props.children}
    </div>
  )
}
