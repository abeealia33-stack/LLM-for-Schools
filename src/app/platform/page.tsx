import Link from 'next/link'
import { requireSuperAdmin } from '@/lib/auth/guards'

export default async function PlatformDashboardPage() {
  const ctx = await requireSuperAdmin()
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Welcome back, {ctx.fullName}</h1>
      <Link href="/platform/leads" className="btn-primary">Open the pipeline</Link>
    </div>
  )
}
