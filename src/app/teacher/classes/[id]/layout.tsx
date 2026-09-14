import { CLASS_READERS, requireClassRole } from '@/lib/classes/guards'
import { ClassHeader } from '@/components/classes/class-header'

export default async function TeacherClassLayout(props: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await props.params
  const { klass } = await requireClassRole(id, CLASS_READERS)
  return (
    <div className="space-y-6">
      <ClassHeader klass={klass} basePath={`/teacher/classes/${klass.id}`} backHref="/teacher" backLabel="My classes" />
      {props.children}
    </div>
  )
}
