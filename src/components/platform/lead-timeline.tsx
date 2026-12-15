import type { LeadEvent } from '@/lib/leads/events'
import { STAGE_LABELS } from '@/lib/leads/stages'

function describe(event: LeadEvent): string {
  switch (event.kind) {
    case 'created':
      return 'Lead arrived from the website'
    case 'stage':
      return event.fromStage
        ? `Moved from ${STAGE_LABELS[event.fromStage]} to ${STAGE_LABELS[event.toStage!]}`
        : `Moved to ${STAGE_LABELS[event.toStage!]}`
    case 'merge':
    case 'edit':
    case 'note':
      return event.body ?? ''
  }
}

export function LeadTimeline({ events }: { events: LeadEvent[] }) {
  return (
    <ol className="space-y-3" data-testid="lead-timeline">
      {events.map((event) => (
        <li key={event.id} className="border-l-2 border-gray-200 pl-3">
          <p className="text-sm">{describe(event)}</p>
          {event.kind === 'stage' && event.body && (
            <p className="text-sm text-gray-600">{event.body}</p>
          )}
          <p className="text-xs text-gray-500">
            {new Date(event.createdAt).toLocaleString('en-GB')}
            {event.actorName && <> · {event.actorName}</>}
          </p>
        </li>
      ))}
    </ol>
  )
}
