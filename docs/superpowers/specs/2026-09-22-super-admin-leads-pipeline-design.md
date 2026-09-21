# Super Admin Console — Leads Pipeline (SA-08 → SA-17)

**Date:** 2026-09-22
**Status:** Approved in brainstorming, pending written-spec review
**Covers:** SA-08 to SA-17, plus the `/platform` navigation shell they need
**Does not cover:** SA-04, the SA-05 gap, the second "Contact us" form (see §10)

## 1. Summary

The super admin's platform console today is a single page: a school list with a
"demo requests" panel bolted underneath it. This design turns the demo-request
capture into a real sales pipeline — stages, a board, per-lead history,
follow-ups, a summary dashboard and CSV export — and gives `/platform` the
navigation shell those pages need.

The decision flagged at the end of the story list ("build it in, or send leads
to HubSpot") is settled: **the pipeline is built inside ClassBoard.**

## 2. Current state

| Story | State |
|---|---|
| SA-01, SA-02, SA-03, SA-06, SA-07 | Built |
| SA-04, SA-05 | Not built / partial — **out of scope here** |
| SA-08 | Partial: one form, `demo_requests` table, honeypot, `new`/`contacted` status |
| SA-09 → SA-17 | Not built |

What exists and is reused: the `demo_requests` table and its RLS pattern
(super-admin `select`, all writes via the service role), the landing-page demo
form and its server action, `CredentialsCard`, `SectionNav`, `SchoolHeader`, and
the `.card` / `.btn-primary` component classes in `globals.css`.

## 3. Decisions taken in brainstorming

| Question | Decision |
|---|---|
| In-app pipeline or CRM? | **In-app.** Build SA-08 → SA-17 natively. |
| Scope this round | **Leads pipeline only.** SA-04/SA-05 deferred. |
| UI direction | **Match the app**, add a nav shell. No new palette, no new CSS system. |
| SA-09 email | **Badge now, email later.** Build the in-app half; leave a no-op seam. |
| SA-10 drag-and-drop | **No drag.** A "Move to" control, no new dependency. |
| Second landing form | **Not now.** Ship the `source` column so it is a small later addition. |
| `demo_requests` vs a new table | **Evolve it into `leads`.** It already is the lead table. |

### Rejected alternatives

- **New `leads` table, copy rows, drop the old one** — a data migration with no
  benefit for a table with one writer and dev-only rows.
- **`demo_requests` as raw capture plus a separate `leads` table** — a two-table
  CQRS shape for a one-person sales process. Rejected as YAGNI.
- **`@dnd-kit` for drag between columns** — a dependency, a client state layer
  over the server actions, and fragile e2e tests, to replace a dropdown that
  works on touch and by keyboard.

## 4. Data model

### 4.1 `leads` (renamed from `demo_requests`)

Migration: `supabase/migrations/20260922000001_leads_pipeline.sql`.
`alter table public.demo_requests rename to public.leads;` then drop the
`status` column and its check, and add the columns below.

Kept: `id`, `school_name`, `contact_name`, `email`, `phone`, `city`, `message`,
`created_at`, and the `demo_requests_reply_to` check (email or phone required).

| Column | Type | Null | Purpose |
|---|---|---|---|
| `stage` | `lead_stage` enum | no, default `new` | SA-10 |
| `stage_changed_at` | `timestamptz` | no, default `now()` | SA-10 "days in this stage" |
| `source` | `lead_source` enum | no, default `demo` | SA-08 |
| `role` | `lead_role` enum | yes | SA-08 |
| `student_count` | `int` | yes | SA-08, `check (student_count is null or student_count between 1 and 100000)` |
| `seen_at` | `timestamptz` | yes | SA-09 badge |
| `demo_at` | `timestamptz` | yes | SA-12 |
| `next_follow_up_at` | `date` | yes | SA-12 |
| `lost_reason` | `lead_lost_reason` enum | yes | SA-13 |
| `lost_note` | `text` | yes | SA-13, max 500 chars |
| `school_id` | `uuid → schools(id) on delete set null` | yes | SA-14 |
| `merged_into` | `uuid → leads(id) on delete set null` | yes | SA-15 |
| `ip_hash` | `text` | yes | SA-08 rate limiting |

Enums:

```sql
create type public.lead_stage as enum
  ('new','contacted','demo_scheduled','demo_done','proposal_sent','won','lost');
create type public.lead_source as enum ('demo','contact');
create type public.lead_role   as enum ('principal','owner','admin','other');
create type public.lead_lost_reason as enum
  ('price','competitor','timing','no_response','not_a_fit','other');
```

Constraints that encode the stories rather than trusting the UI:

- `check (stage <> 'lost' or lost_reason is not null)` — SA-13.
- `check (lost_reason <> 'other' or lost_note is not null)` — SA-13.
- `check (stage <> 'demo_scheduled' or demo_at is not null)` — SA-12.
- `check (merged_into is null or merged_into <> id)` — no self-merge.

Indexes: `(stage, created_at desc)`; `(next_follow_up_at) where
next_follow_up_at is not null and stage not in ('won','lost')`;
`(ip_hash, created_at desc) where ip_hash is not null`; partial index on
`(created_at desc) where seen_at is null`.

**`ip_hash` is a throttling key, not a security boundary.** It stores
`sha256(ip)` so the raw address is never persisted; IPv4 is low-entropy enough
that the hash is reversible by brute force. It is never displayed, never
exported, and never joined to anything.

### 4.2 `lead_events`

One row per thing that happened to a lead. This is SA-11's timeline, and it is
what makes SA-15's "keeping both histories" a re-pointing of rows rather than a
copy.

| Column | Type | Purpose |
|---|---|---|
| `id` | `uuid` pk | |
| `lead_id` | `uuid → leads(id) on delete cascade` | |
| `actor_id` | `uuid → profiles(id)` null | null for the visitor-created row |
| `kind` | enum `created, note, stage, edit, merge` | |
| `body` | `text` null | the note, the edit summary, max 2000 chars |
| `from_stage`, `to_stage` | `lead_stage` null | set only when `kind = 'stage'` |
| `created_at` | `timestamptz` default `now()` | |

Index `(lead_id, created_at desc)`.

### 4.3 RLS

Both tables copy the `demo_requests` policy exactly:

```sql
revoke all on table public.leads, public.lead_events from anon, authenticated;
grant select on table public.leads, public.lead_events to authenticated;
grant all on table public.leads, public.lead_events to service_role;
-- select policy: using (public.is_super_admin())
```

Visitors are anonymous, so there is still no insert policy: the landing form's
server action validates first and writes with the secret key. Schools never see
leads.

## 5. Routes and navigation

SA-09 and SA-12 both put things on `/platform` itself ("a badge", "a Due today
list"), so `/platform` becomes the dashboard and the school list moves down one
level.

| Route | Purpose | Story |
|---|---|---|
| `/platform` | Dashboard: unseen-lead badge, Due today, pipeline summary | SA-09, 12, 16 |
| `/platform/schools` | The current school list, moved | SA-02 |
| `/platform/schools/new` | The current `/platform/new`, moved | SA-03 |
| `/platform/schools/[id]` | Unchanged | SA-04*, 05*, 06, 07 |
| `/platform/leads` | Board by default; `?view=table` with search and filters | SA-10 |
| `/platform/leads/[id]` | Detail, timeline, notes, merge | SA-11, 12, 13, 15 |
| `/platform/leads/export` | Route handler returning CSV | SA-17 |

\* existing behaviour only; SA-04 and the SA-05 gap are not addressed here.

`SectionNav` goes into `src/app/platform/layout.tsx` with **Dashboard ·
Schools · Leads**, reusing the component `/admin` already uses. The Leads link
carries the unseen count as a badge.

**Moving two live routes** means `e2e/platform.spec.ts` and any `Link` to
`/platform/new` must be updated in the same change. `src/app/platform/page.tsx`
is rewritten as the dashboard; its table moves to `schools/page.tsx` unchanged.

## 6. Stage changes

Every stage change in the product — board card, table row, lead page — goes
through **one** server action, `moveLeadStageAction`, delegating to
`moveLeadStage(admin, leadId, actorId, to, payload)` in `src/lib/leads/`. That
function, in one call, writes `stage`, `stage_changed_at` and exactly one
`lead_events` row. Nothing else writes `leads.stage`.

This is also why drag-and-drop can be added later as a pure UI change.

Three targets need more information, and the action rejects the move without it
(the DB checks in §4.1 are the backstop, not the error message):

| Target | Requires | Then |
|---|---|---|
| `demo_scheduled` | `demo_at` date and time | SA-12 |
| `lost` | `lost_reason`, plus `lost_note` when the reason is `other` | SA-13 |
| `won` | nothing | Returns a "Create school" link to `/platform/schools/new?lead=<id>` |

Reopening a lost lead (SA-13) is an ordinary move out of `lost`; it clears
`lost_reason` and `lost_note` and records the event.

### SA-14, won → school

`/platform/schools/new?lead=<id>` loads the lead and prefills the existing form:
school name, city, contact person, and the admin's name, phone and email. The
slug still auto-derives from the name as it does today. On success
`createSchoolWithAdmin` also sets `leads.school_id`, and both pages render a
link to the other. If the lead is already linked, the form says so and links to
the school instead of creating a second one.

## 7. The remaining stories

**SA-08 · capture.** The form gains `role` and `student_count` (both optional);
`source` is set to `demo` by the action. Rate limiting: the action hashes the
submitter's IP from the `x-forwarded-for` header via `headers()` and refuses if
more than **5** leads share that `ip_hash` within the last hour, returning the
same thank-you the honeypot does — a bot learns nothing from either. The
honeypot stays as-is.

**SA-09 · notification.** The badge (`count(*) where seen_at is null`) and the
Due-today list are built for real. Opening `/platform/leads/[id]` stamps
`seen_at`. Email is a single function, `notifyNewLead(lead)` in
`src/lib/leads/notify.ts`, called by the form action, which currently logs and
returns. **SA-09 ships partially done** and must be reported that way.

**SA-10 · board and table.** Seven columns in stage order, each a stack of cards
showing school name, city, contact, student count and days in stage. Each card
has a "Move to" select. `?view=table` renders the same leads as rows with
search (school, contact, phone) and filters for stage, city, source and date
range, all held in `searchParams` so a filtered view is a shareable URL — which
is also what SA-17 exports.

**SA-11 · detail.** All fields, the original message, the timeline newest-first,
a note form, an edit form, and `tel:` / `mailto:` / `wa.me` buttons built on the
existing `share-message` helpers. Edits record an `edit` event naming the fields
that changed.

**SA-12 · follow-ups.** `next_follow_up_at` is settable on any lead not `won` or
`lost`. The dashboard's Due today lists overdue first, then today's.

**SA-15 · duplicates.** On load, a lead's normalised phone and email are matched
against other non-merged leads, and its phone against `schools.contact_phone`.
`schools` has no contact-email column, so a lead can only ever match a school by
phone — matching by email there is not possible without a schema change, and is
not worth one. A match renders a "Possible duplicate" banner linking to it. Merge sets `merged_into` on
the loser, re-points its `lead_events` at the winner, copies any field the
winner leaves blank, and writes a `merge` event. Merged leads leave the board
and the table.

**SA-16 · dashboard.** Server-computed counts: new leads this week and this
month, a count per stage, win rate as `won / (won + lost)`, leads per source,
and the top lost reasons — all honouring a date-range filter. Rendered as stat
tiles and a plain list. No chart library.

**SA-17 · export.** `/platform/leads/export` takes the same `searchParams` as
the table view and streams `text/csv` with a
`content-disposition: attachment` filename dated that day. Columns: school,
contact, role, phone, email, city, student count, source, stage, days in stage,
demo date, next follow-up, lost reason, created date. Values are RFC-4180
quoted; a leading `=`, `+`, `-` or `@` is prefixed with `'` so spreadsheets do
not execute it. `ip_hash` is never exported.

## 8. Code layout

```
src/lib/leads/
  stages.ts       stage order, labels, colours, allowed targets, days-in-stage
  validation.ts   zod schemas: capture, edit, move payloads, filter parsing
  leads.ts        queries + mutations (list, board, byId, create, edit, move)
  duplicates.ts   matching and merge
  csv.ts          pure row -> CSV string
  notify.ts       notifyNewLead seam (no-op)
src/components/platform/
  pipeline-board.tsx  lead-card.tsx   leads-table.tsx   lead-filters.tsx
  lead-timeline.tsx   note-form.tsx   contact-buttons.tsx  stage-badge.tsx
  stat-tiles.tsx
src/app/platform/
  page.tsx (dashboard)  layout.tsx (+SectionNav)
  schools/page.tsx  schools/new/  schools/[id]/
  leads/page.tsx  leads/actions.ts  leads/[id]/page.tsx  leads/export/route.ts
```

`src/components/platform/demo-requests-panel.tsx`,
`src/lib/marketing/demo-requests.ts` and `src/app/platform/actions.ts`
(`markDemoRequestContactedAction`) are replaced by the above and deleted.
`src/lib/marketing/validation.ts` keeps the capture schema, extended with the
two new fields.

Every file keeps to the repo's existing shape: `server-only` libs taking a
`SupabaseClient`, typed error classes over boolean returns, server actions that
guard with `requireSuperAdmin()` first and return a `{ errors, values }` state.

## 9. Testing

Test-driven, following the repo's three existing layers.

**Unit** (`tests/unit/`): allowed stage targets; the demo-date, lost-reason and
lost-note requirements; days-in-stage across a month boundary; CSV quoting and
formula-injection escaping; duplicate matching on normalised phone/email; filter
`searchParams` parsing including a bad stage and a reversed date range; the
rate-limit window boundary.

**DB** (`tests/db/`): RLS — a school admin and an anonymous client both read
zero rows from `leads` and `lead_events`, a super admin reads all; a stage move
writes exactly one event and updates `stage_changed_at`; the four DB checks
reject the bad rows; merge re-points events and keeps both histories; deleting a
lead cascades its events; `school_id` survives its school being deleted as null.

**E2E** (`e2e/`): submit the landing form → the lead appears on the board in
New → open it, which clears the badge → add a note → move to Demo scheduled
with a date → move to Won → follow "Create school" → the form is prefilled →
create → both pages link to each other. Plus: the table view filters and the
CSV download; and the honeypot and rate limit both return the thank-you without
creating a lead.

`e2e/platform.spec.ts` and `e2e/landing.spec.ts` need updating for the moved
routes and the new form fields.

## 10. Out of scope

- **SA-04** — acting inside a school, and the audit log it requires. Note that
  the original MVP design (`2026-09-13-school-diary-design.md` §3) states the
  super admin sees "counts and status only", which SA-04 reverses; that
  contradiction should be settled before SA-04 is built.
- **SA-05 gap** — resetting teacher, student and guardian passwords from
  `/platform`. Blocked on SA-04.
- **SA-09 email delivery** — the app sends no mail today; see §7.
- **The "Contact us" form** — the `source` column lands here so the form is a
  small later change.
- **Drag-and-drop on the board** — deliberately deferred; §6 keeps it a UI-only
  change.
