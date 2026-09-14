import { requireSchoolAdmin } from '@/lib/auth/guards'
import { getSchoolBranding } from '@/lib/school/branding'
import { SchoolHeader } from '@/components/school-header'
import { SectionNav, type NavLink } from '@/components/section-nav'

const LINKS: NavLink[] = [
  { href: '/admin', label: 'Dashboard', exact: true },
  { href: '/admin/teachers', label: 'Teachers' },
  { href: '/admin/classes', label: 'Classes' },
  { href: '/admin/settings', label: 'Settings' },
]

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { ctx, school } = await requireSchoolAdmin()
  const branding = await getSchoolBranding(school.schoolId)

  return (
    <div className="min-h-dvh">
      <SchoolHeader branding={branding} roleLabel="School admin" fullName={ctx.fullName}>
        <SectionNav links={LINKS} label="School admin" />
      </SchoolHeader>
      <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
    </div>
  )
}
