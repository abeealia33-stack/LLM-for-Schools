import Link from 'next/link'
import { requireSuperAdmin } from '@/lib/auth/guards'
import { createClient } from '@/lib/supabase/server'
import { unseenLeadCount } from '@/lib/leads/leads'
import { SectionNav, type NavLink } from '@/components/section-nav'

export default async function PlatformLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireSuperAdmin()
  const unseen = await unseenLeadCount(await createClient())

  const links: NavLink[] = [
    { href: '/platform', label: 'Dashboard', exact: true },
    { href: '/platform/schools', label: 'Schools' },
    // SA-09: the badge is the count nobody has opened yet, not simply the count of new leads.
    { href: '/platform/leads', label: unseen > 0 ? `Leads (${unseen})` : 'Leads' },
  ]

  return (
    <div className="min-h-dvh">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3">
          <Link href="/platform" className="font-semibold">ClassBoard Platform</Link>
          <div className="flex items-center gap-4 text-sm">
            <span className="hidden text-gray-600 sm:inline">{ctx.fullName}</span>
            <a href="/logout" className="underline">Log out</a>
          </div>
        </div>
        <div className="mx-auto max-w-6xl px-4">
          <SectionNav links={links} label="Platform" />
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  )
}
