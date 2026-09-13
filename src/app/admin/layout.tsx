import { requireSchoolAdmin } from '@/lib/auth/guards'
import { getSchoolBranding } from '@/lib/school/branding'
import { AdminNav } from './nav'

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { ctx, school } = await requireSchoolAdmin()
  const branding = await getSchoolBranding(school.schoolId)

  return (
    <div className="min-h-dvh">
      <header className="border-b border-gray-200 bg-white" style={{ borderTop: `4px solid ${branding.brandColor}` }}>
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            {branding.logoUrl && (
              // Logos are small public Storage images; next/image would need remote host config for each project
              // eslint-disable-next-line @next/next/no-img-element
              <img src={branding.logoUrl} alt="" data-testid="school-logo" className="h-10 w-10 rounded object-contain" />
            )}
            <div className="min-w-0">
              <p className="truncate font-semibold" data-testid="school-name">{branding.name}</p>
              <p className="text-xs text-gray-500">School admin</p>
            </div>
          </div>
          <div className="flex items-center gap-4 text-sm">
            <span className="hidden text-gray-600 sm:inline">{ctx.fullName}</span>
            <a href="/logout" className="underline">Log out</a>
          </div>
        </div>
        <AdminNav />
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
    </div>
  )
}
