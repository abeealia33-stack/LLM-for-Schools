import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { schoolTeacherNames } from '@/lib/classes/classes'
import type { ClassRecord } from '@/lib/classes/access'
import { SectionNav } from '@/components/section-nav'

export async function ClassHeader(props: { klass: ClassRecord; basePath: string; backHref: string; backLabel: string }) {
  const { klass } = props
  const teachers = klass.classTeacherId ? await schoolTeacherNames(await createClient(), klass.schoolId) : []
  const classTeacher = teachers.find((t) => t.userId === klass.classTeacherId)?.fullName

  return (
    <div className="space-y-3 print:hidden">
      <Link href={props.backHref} className="text-sm text-blue-700 underline">← {props.backLabel}</Link>
      <div>
        <h1 className="text-2xl font-semibold" data-testid="class-name">{klass.name}</h1>
        <p className="text-sm text-gray-600">
          Class teacher: {classTeacher ?? 'none'}
          {klass.academicYear && <> · {klass.academicYear}</>}
        </p>
      </div>
      <div className="border-b border-gray-200">
        <SectionNav
          label="Class sections"
          links={[
            { href: props.basePath, label: 'Students', exact: true },
            { href: `${props.basePath}/subjects`, label: 'Subjects & teachers' },
          ]}
        />
      </div>
    </div>
  )
}
