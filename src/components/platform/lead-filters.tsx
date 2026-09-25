import { LEAD_STAGES, STAGE_LABELS } from '@/lib/leads/stages'
import type { LeadFilters } from '@/lib/leads/validation'

/**
 * A plain GET form: every filter ends up in the URL, so a filtered view is a link you can
 * share or bookmark — and the CSV route reads exactly the same query string.
 */
export function LeadFiltersBar({ filters }: { filters: LeadFilters }) {
  return (
    <form className="card grid gap-3 sm:grid-cols-3 lg:grid-cols-6" data-testid="lead-filters">
      <input type="hidden" name="view" value="table" />
      <label className="block sm:col-span-2">
        <span className="text-xs text-gray-600">Search</span>
        <input name="q" defaultValue={filters.q} placeholder="School, contact or phone" className="input mt-0" />
      </label>
      <label className="block">
        <span className="text-xs text-gray-600">Stage</span>
        <select name="stage" defaultValue={filters.stage ?? ''} className="input mt-0">
          <option value="">Any</option>
          {LEAD_STAGES.map((s) => (
            <option key={s} value={s}>{STAGE_LABELS[s]}</option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="text-xs text-gray-600">City</span>
        <input name="city" defaultValue={filters.city} className="input mt-0" />
      </label>
      <label className="block">
        <span className="text-xs text-gray-600">Form</span>
        <select name="source" defaultValue={filters.source ?? ''} className="input mt-0">
          <option value="">Any</option>
          <option value="demo">Request a demo</option>
          <option value="contact">Contact us</option>
        </select>
      </label>
      <label className="block">
        <span className="text-xs text-gray-600">From</span>
        <input type="date" name="from" defaultValue={filters.from ?? ''} className="input mt-0" />
      </label>
      <label className="block">
        <span className="text-xs text-gray-600">To</span>
        <input type="date" name="to" defaultValue={filters.to ?? ''} className="input mt-0" />
      </label>
      <div className="flex items-end gap-2">
        <button type="submit" className="btn-primary px-3 py-1.5 text-sm">Apply</button>
        {/* A full load on purpose: these inputs are uncontrolled, so a client-side Link
            would change the URL while leaving what you typed sitting in the boxes. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/platform/leads?view=table" className="btn-secondary px-3 py-1.5 text-sm">Clear</a>
      </div>
    </form>
  )
}
