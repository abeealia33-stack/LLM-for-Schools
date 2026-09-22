import { markDemoRequestContactedAction } from '@/app/platform/actions'
import type { DemoRequestRow } from '@/lib/marketing/demo-requests'

function contactLine(r: DemoRequestRow) {
  return [r.email, r.phone].filter(Boolean).join(' · ') || '—'
}

export function DemoRequestsPanel({ rows }: { rows: DemoRequestRow[] }) {
  return (
    <section className="space-y-3" data-testid="demo-requests">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-semibold">Demo requests</h2>
        <p className="text-sm text-gray-600">From the landing page</p>
      </div>

      {rows.length === 0 ? (
        <p className="text-gray-600">No demo requests yet.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li
              key={r.id}
              className={`card flex flex-wrap items-start justify-between gap-4 ${
                r.status === 'contacted' ? 'opacity-60' : ''
              }`}
              data-testid="demo-request-row"
            >
              <div className="min-w-0 space-y-1">
                <p className="font-medium">
                  {r.schoolName}
                  {r.city && <span className="font-normal text-gray-600"> — {r.city}</span>}
                </p>
                <p className="text-sm text-gray-700">
                  {r.contactName}, {contactLine(r)}
                </p>
                {r.message && <p className="max-w-prose text-sm text-gray-600">{r.message}</p>}
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm text-gray-500">{new Date(r.createdAt).toLocaleDateString('en-GB')}</span>
                {r.status === 'new' ? (
                  <form action={markDemoRequestContactedAction.bind(null, r.id)}>
                    <button type="submit" className="btn-secondary px-3 py-1.5 text-sm">
                      Mark contacted
                    </button>
                  </form>
                ) : (
                  <span className="text-sm text-green-700">Contacted</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
