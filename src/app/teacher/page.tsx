import { requireMember } from '@/lib/auth/guards'
import { createClient } from '@/lib/supabase/server'
import { listClasses } from '@/lib/classes/classes'
import { ClassCards } from '@/components/classes/class-cards'
import { CreateClassForm } from '@/components/classes/create-class-form'
import { createOwnClassAction } from './actions'

export default async function MyClassesPage() {
  const { ctx, memberships } = await requireMember(['teacher'])
  const school = memberships[0]
  const classes = await listClasses(await createClient(), school.schoolId, ctx.userId)

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">My classes</h1>
      <ClassCards
        classes={classes}
        basePath="/teacher/classes"
        userId={ctx.userId}
        emptyText={
          school.canCreateClasses
            ? 'You have no classes yet. Create your first class below.'
            : 'You have no classes yet. Your school admin will add you to a class.'
        }
      />
      {school.canCreateClasses && (
        <section className="space-y-2">
          <h2 className="font-medium">Create a class</h2>
          <p className="text-sm text-gray-600">You will be its class teacher.</p>
          <CreateClassForm action={createOwnClassAction} />
        </section>
      )}
    </div>
  )
}
