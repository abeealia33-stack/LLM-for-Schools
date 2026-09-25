import { requireSuperAdmin } from '@/lib/auth/guards'
import { createClient } from '@/lib/supabase/server'
import { listLeads } from '@/lib/leads/leads'
import { parseLeadFilters } from '@/lib/leads/validation'
import { csvFilename, leadsToCsv } from '@/lib/leads/csv'

export async function GET(request: Request) {
  // requireSuperAdmin redirects rather than returning, which is the behaviour we want here
  // too: a non-super-admin never reaches the query below.
  await requireSuperAdmin()

  const params = Object.fromEntries(new URL(request.url).searchParams)
  const leads = await listLeads(await createClient(), parseLeadFilters(params))
  const today = new Date().toISOString().slice(0, 10)

  return new Response(leadsToCsv(leads), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${csvFilename(today)}"`,
      // Leads change constantly and the file is per-user; never let a CDN hold one.
      'cache-control': 'no-store',
    },
  })
}
