import Link from 'next/link'
import type { Lead } from '@/lib/leads/leads'
import { daysInStage } from '@/lib/leads/stages'
import { StageBadge } from './stage-badge'

export function LeadsTable({ leads }: { leads: Lead[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
      <table className="w-full text-left text-sm">
        <thead className="bg-gray-50 text-gray-600">
          <tr>
            <th className="px-4 py-2">School</th>
            <th className="px-4 py-2">Contact</th>
            <th className="px-4 py-2">City</th>
            <th className="px-4 py-2 text-right">Students</th>
            <th className="px-4 py-2">Stage</th>
            <th className="px-4 py-2 text-right">Days</th>
            <th className="px-4 py-2">Created</th>
          </tr>
        </thead>
        <tbody>
          {leads.map((lead) => (
            <tr key={lead.id} className="border-t border-gray-100" data-testid="lead-row">
              <td className="px-4 py-2">
                <Link href={`/platform/leads/${lead.id}`} className="font-medium text-blue-700 underline">
                  {lead.schoolName}
                </Link>
              </td>
              <td className="px-4 py-2">
                {lead.contactName}
                <span className="block text-xs text-gray-500">{lead.phone ?? lead.email}</span>
              </td>
              <td className="px-4 py-2">{lead.city ?? '—'}</td>
              <td className="px-4 py-2 text-right">{lead.studentCount ?? '—'}</td>
              <td className="px-4 py-2"><StageBadge stage={lead.stage} /></td>
              <td className="px-4 py-2 text-right">{daysInStage(lead.stageChangedAt)}</td>
              <td className="px-4 py-2">{new Date(lead.createdAt).toLocaleDateString('en-GB')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
