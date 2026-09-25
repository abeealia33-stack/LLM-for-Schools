import type { Lead } from './leads'
import { daysInStage, LOST_REASON_LABELS, STAGE_LABELS } from './stages'

const HEADERS = [
  'School', 'Contact', 'Role', 'Phone', 'Email', 'City', 'Students', 'Source', 'Stage',
  'Days in stage', 'Demo date', 'Next follow-up', 'Lost reason', 'Created',
]

/**
 * Every value here came from an anonymous public form and lands in a file the owner opens
 * in Excel. A cell starting =, +, - or @ is executed there, so it gets a leading
 * apostrophe: the text still reads correctly, the spreadsheet no longer runs it.
 */
function neutralise(value: string): string {
  return /^[=+\-@]/.test(value) ? `'${value}` : value
}

/** RFC 4180: quote anything holding a comma, a quote or a line break; double the quotes. */
function cell(value: string | number | null): string {
  if (value === null || value === '') return ''
  const text = neutralise(String(value))
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

const date = (iso: string | null) => (iso ? iso.slice(0, 10) : null)

export function leadsToCsv(leads: Lead[], now: Date = new Date()): string {
  const rows = leads.map((l) =>
    [
      l.schoolName,
      l.contactName,
      l.role,
      l.phone,
      l.email,
      l.city,
      l.studentCount,
      l.source,
      STAGE_LABELS[l.stage],
      daysInStage(l.stageChangedAt, now),
      date(l.demoAt),
      l.nextFollowUpAt,
      l.lostReason ? LOST_REASON_LABELS[l.lostReason] : null,
      date(l.createdAt),
    ]
      .map(cell)
      .join(','),
  )
  return [HEADERS.join(','), ...rows].join('\r\n')
}

export function csvFilename(today: string): string {
  return `classboard-leads-${today}.csv`
}
