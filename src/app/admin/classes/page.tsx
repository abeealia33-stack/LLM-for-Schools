import { requireSchoolAdmin } from '@/lib/auth/guards'
import { createClient } from '@/lib/supabase/server'
import { listClasses, schoolTeacherNames } from '@/lib/classes/classes'
import { ClassCards } from '@/components/classes/class-cards'
import { CreateClassForm } from '@/components/classes/create-class-form'
import { createClassAction } from './actions'

export default async function AdminClassesPage() {
  const { ctx, school } = await requireSchoolAdmin()
  const supabase = await createClient()
  const [classes, teachers] = await Promise.all([
    listClasses(supabase, school.schoolId, ctx.userId),
    schoolTeacherNames(supabase, school.schoolId),
  ])

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Classes</h1>
      <section className="space-y-2">
        <h2 className="font-medium">Create a class</h2>
        <CreateClassForm action={createClassAction} teachers={teachers} />
      </section>
      <section className="space-y-3">
        <h2 className="font-medium">All classes ({classes.length})</h2>
        <ClassCards classes={classes} basePath="/admin/classes" emptyText="No classes yet." />
      </section>
    </div>
  )
}
