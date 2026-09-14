import { requireMember } from '@/lib/auth/guards'
import { getSchoolBranding } from '@/lib/school/branding'
import { SchoolHeader } from '@/components/school-header'
import { SectionNav, type NavLink } from '@/components/section-nav'

const LINKS: NavLink[] = [{ href: '/teacher', label: 'My classes' }]

export default async function TeacherLayout({ children }: { children: React.ReactNode }) {
  const { ctx, memberships } = await requireMember(['teacher'])
  // Multi-school teachers use their first school, as school admins do (no switcher yet)
  const branding = await getSchoolBranding(memberships[0].schoolId)

  return (
    <div className="min-h-dvh">
      <SchoolHeader branding={branding} roleLabel="Teacher" fullName={ctx.fullName}>
        <SectionNav links={LINKS} label="Teacher" />
      </SchoolHeader>
      <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
    </div>
  )
}
