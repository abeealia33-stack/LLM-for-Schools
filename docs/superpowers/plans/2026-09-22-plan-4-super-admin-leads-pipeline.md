# Super Admin Leads Pipeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the super admin's demo-request list into a full sales pipeline (SA-08 → SA-17) and give `/platform` the navigation shell those pages need.

**Architecture:** The existing `demo_requests` table is renamed to `leads` and extended with a stage enum plus pipeline columns; a new `lead_events` table holds the per-lead timeline. Every stage change in the product funnels through one server-side function, `moveLeadStage`, which writes the stage and exactly one event together. All reads go through RLS (super admin only); all writes go through the service role, exactly as the current demo-request code does.

**Tech Stack:** Next.js 16.3.5 App Router (server components + server actions), React 19.2, Supabase (Postgres + RLS), zod 4.6, Tailwind v4, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-09-22-super-admin-leads-pipeline-design.md`

## Global Constraints

- **Read the bundled Next.js docs before writing code.** This project's `AGENTS.md` requires it: `node_modules/next/dist/docs/`. This is Next 16.3.5, not stock Next from training data.
- **`cacheComponents` is OFF** (see `next.config.ts`). `params` and `searchParams` are still `Promise`s and must be awaited. Follow the existing pages.
- **No new npm dependencies.** No drag-and-drop library, no chart library, no mailer.
- **Server-side libs** live in `src/lib/**`, start with `import 'server-only'`, and take a `SupabaseClient` as their first argument. They never import `next/headers` or server actions.
- **Every server action** calls `await requireSuperAdmin()` as its first statement.
- **Reads** use `createClient()` (the caller's session, RLS-enforced). **Writes** use `createAdminClient()` (service role).
- **Errors the user can cause** are typed error classes returned as form state, not thrown. Follow `LastAdminError` in `src/lib/platform/schools.ts`.
- **Stage enum values**, verbatim: `new`, `contacted`, `demo_scheduled`, `demo_done`, `proposal_sent`, `won`, `lost`.
- **Lost reasons**, verbatim: `price`, `competitor`, `timing`, `no_response`, `not_a_fit`, `other`.
- **CSV exports must escape formula injection** — a leading `=`, `+`, `-` or `@` gets a `'` prefix. This is a hard requirement and applies to any future school-admin-side export too.
- **Commands:** `npm test` (unit), `npm run test:db`, `npm run test:e2e`, `npm run typecheck`, `npm run lint`. A local Supabase must be running for `test:db` and `test:e2e`.
- **Commit messages** end with `Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>`.

## File Structure

| File | Responsibility |
|---|---|
| `supabase/migrations/20260922000001_leads_pipeline.sql` | Rename, enums, columns, constraints, `lead_events`, RLS |
| `src/lib/leads/stages.ts` | Stage order, labels, colours, allowed targets, days-in-stage. Pure, no imports from Supabase |
| `src/lib/leads/validation.ts` | Capture, edit, move and filter zod schemas. Pure |
| `src/lib/leads/leads.ts` | Lead queries and mutations |
| `src/lib/leads/events.ts` | Event append + timeline read |
| `src/lib/leads/duplicates.ts` | Duplicate matching and merge |
| `src/lib/leads/csv.ts` | Rows → CSV string. Pure |
| `src/lib/leads/notify.ts` | `notifyNewLead` seam (no-op) |
| `src/lib/leads/summary.ts` | SA-16 dashboard counts |
| `src/components/platform/*` | Board, card, table, filters, timeline, note form, contact buttons, stage badge, stat tiles |
| `src/app/platform/page.tsx` | Dashboard (replaces the school list) |
| `src/app/platform/schools/**` | The current school pages, moved |
| `src/app/platform/leads/**` | Board, table, detail, actions, CSV route |

**Deleted in Task 10:** `src/components/platform/demo-requests-panel.tsx`, `src/lib/marketing/demo-requests.ts`, `src/app/platform/actions.ts`, `tests/db/demo-requests.test.ts`. **Deleted in Task 9:** `src/lib/marketing/validation.ts`, `tests/unit/demo-request-validation.test.ts`.

---

### Task 1: Database — leads table and events

**Files:**
- Create: `supabase/migrations/20260922000001_leads_pipeline.sql`
- Test: `tests/db/leads-schema.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: tables `public.leads` and `public.lead_events`; enums `lead_stage`, `lead_source`, `lead_role`, `lead_lost_reason`, `lead_event_kind`. Every later task depends on these names.

- [ ] **Step 1: Write the failing test**

Create `tests/db/leads-schema.test.ts`:

```ts
import { afterAll, describe, expect, it } from 'vitest'
import { addMember, adminClient, anonClient, cleanupTestData, createTestSchool, createTestUser, signInAs, TEST_PREFIX } from './helpers'

const admin = adminClient()

async function insertLead(over: Record<string, unknown> = {}) {
  return admin
    .from('leads')
    .insert({ school_name: `${TEST_PREFIX}Lead`, contact_name: 'Hina Khan', phone: '0300 1234567', ...over })
    .select('id, stage, stage_changed_at, source, seen_at')
    .single()
}

afterAll(async () => {
  await admin.from('leads').delete().like('school_name', `${TEST_PREFIX}%`)
  await cleanupTestData()
})

describe('leads table', () => {
  it('starts a new lead in the new stage, from the demo form, unseen', async () => {
    const { data, error } = await insertLead()
    expect(error).toBeNull()
    expect(data!.stage).toBe('new')
    expect(data!.source).toBe('demo')
    expect(data!.seen_at).toBeNull()
    expect(data!.stage_changed_at).not.toBeNull()
  })

  it('still requires an email or a phone number', async () => {
    const { error } = await insertLead({ phone: null, email: null })
    expect(error).not.toBeNull()
  })

  it('refuses a lost lead with no reason', async () => {
    const { error } = await insertLead({ stage: 'lost' })
    expect(error).not.toBeNull()
  })

  it('refuses the reason "other" with no note', async () => {
    const { error } = await insertLead({ stage: 'lost', lost_reason: 'other' })
    expect(error).not.toBeNull()
    const ok = await insertLead({ stage: 'lost', lost_reason: 'other', lost_note: 'Went quiet' })
    expect(ok.error).toBeNull()
  })

  it('refuses a scheduled demo with no date', async () => {
    const { error } = await insertLead({ stage: 'demo_scheduled' })
    expect(error).not.toBeNull()
    const ok = await insertLead({ stage: 'demo_scheduled', demo_at: new Date().toISOString() })
    expect(ok.error).toBeNull()
  })

  it('refuses a lead merged into itself', async () => {
    const { data } = await insertLead()
    const { error } = await admin.from('leads').update({ merged_into: data!.id }).eq('id', data!.id)
    expect(error).not.toBeNull()
  })

  it('keeps the lead when its school is deleted', async () => {
    const school = await createTestSchool()
    const { data } = await insertLead({ school_id: school.id })
    await admin.from('schools').delete().eq('id', school.id)
    const { data: after } = await admin.from('leads').select('school_id').eq('id', data!.id).single()
    expect(after!.school_id).toBeNull()
  })
})

describe('lead_events', () => {
  it('cascades when its lead is deleted', async () => {
    const { data } = await insertLead()
    await admin.from('lead_events').insert({ lead_id: data!.id, kind: 'created' })
    await admin.from('leads').delete().eq('id', data!.id)
    const { data: events } = await admin.from('lead_events').select('id').eq('lead_id', data!.id)
    expect(events).toEqual([])
  })

  it('requires a target stage on a stage event and forbids one elsewhere', async () => {
    const { data } = await insertLead()
    const bad = await admin.from('lead_events').insert({ lead_id: data!.id, kind: 'stage' })
    expect(bad.error).not.toBeNull()
    const alsoBad = await admin.from('lead_events').insert({ lead_id: data!.id, kind: 'note', to_stage: 'won' })
    expect(alsoBad.error).not.toBeNull()
    const good = await admin
      .from('lead_events')
      .insert({ lead_id: data!.id, kind: 'stage', from_stage: 'new', to_stage: 'contacted' })
    expect(good.error).toBeNull()
  })
})

describe('leads visibility', () => {
  it('shows leads and events to the super admin only', async () => {
    const { data } = await insertLead()
    await admin.from('lead_events').insert({ lead_id: data!.id, kind: 'created' })

    const boss = await signInAs(await createTestUser({ superAdmin: true }))
    const { data: bossLeads } = await boss.from('leads').select('id').eq('id', data!.id)
    expect(bossLeads).toHaveLength(1)
    const { data: bossEvents } = await boss.from('lead_events').select('id').eq('lead_id', data!.id)
    expect(bossEvents).toHaveLength(1)

    const school = await createTestSchool()
    const schoolAdmin = await createTestUser()
    await addMember(school.id, schoolAdmin.id, 'admin')
    const client = await signInAs(schoolAdmin)
    expect((await client.from('leads').select('id')).data).toEqual([])
    expect((await client.from('lead_events').select('id')).data).toEqual([])

    expect((await anonClient().from('leads').select('id')).data ?? []).toEqual([])
  })

  it('refuses writes from a signed-out visitor', async () => {
    const { error } = await anonClient()
      .from('leads')
      .insert({ school_name: `${TEST_PREFIX}Spam`, contact_name: 'Bot', email: 'bot@example.com' })
    expect(error).not.toBeNull()
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test:db -- leads-schema`
Expected: FAIL — `relation "public.leads" does not exist`.

- [ ] **Step 3: Write the migration**

Create `supabase/migrations/20260922000001_leads_pipeline.sql`:

```sql
-- The demo_requests table was always the lead table, only under-modelled: one flat
-- status, no history, no follow-ups. Rename it and give it the pipeline it needed.
alter table public.demo_requests rename to leads;
alter table public.leads rename constraint demo_requests_reply_to to leads_reply_to;
alter index public.demo_requests_pkey rename to leads_pkey;
drop index public.demo_requests_new_idx;

create type public.lead_stage as enum
  ('new', 'contacted', 'demo_scheduled', 'demo_done', 'proposal_sent', 'won', 'lost');
create type public.lead_source as enum ('demo', 'contact');
create type public.lead_role as enum ('principal', 'owner', 'admin', 'other');
create type public.lead_lost_reason as enum
  ('price', 'competitor', 'timing', 'no_response', 'not_a_fit', 'other');
create type public.lead_event_kind as enum ('created', 'note', 'stage', 'edit', 'merge');

alter table public.leads
  add column stage public.lead_stage not null default 'new',
  add column stage_changed_at timestamptz not null default now(),
  add column source public.lead_source not null default 'demo',
  add column role public.lead_role,
  add column student_count int check (student_count is null or student_count between 1 and 100000),
  add column seen_at timestamptz,
  add column demo_at timestamptz,
  add column next_follow_up_at date,
  add column lost_reason public.lead_lost_reason,
  add column lost_note text check (lost_note is null or length(btrim(lost_note)) between 1 and 500),
  add column school_id uuid references public.schools (id) on delete set null,
  add column merged_into uuid references public.leads (id) on delete set null,
  -- sha256 of the submitter's IP: a throttling key so the raw address is never stored.
  -- Never displayed, never exported. Not a security boundary: IPv4 is brute-forceable.
  add column ip_hash text;

-- Carry the old two-state status across before dropping it, so no lead loses its place.
update public.leads set stage = 'contacted' where status = 'contacted';
alter table public.leads drop column status;

alter table public.leads
  add constraint leads_lost_reason_required
    check (stage <> 'lost' or lost_reason is not null),
  add constraint leads_lost_note_required
    check (lost_reason is distinct from 'other' or lost_note is not null),
  add constraint leads_demo_at_required
    check (stage <> 'demo_scheduled' or demo_at is not null),
  add constraint leads_no_self_merge
    check (merged_into is null or merged_into <> id);

create index leads_stage_idx on public.leads (stage, created_at desc);
create index leads_follow_up_idx on public.leads (next_follow_up_at)
  where next_follow_up_at is not null and stage not in ('won', 'lost');
create index leads_ip_hash_idx on public.leads (ip_hash, created_at desc)
  where ip_hash is not null;
create index leads_unseen_idx on public.leads (created_at desc) where seen_at is null;

alter policy demo_requests_select_super_admin on public.leads rename to leads_select_super_admin;

-- One row per thing that happened to a lead: the timeline, and what makes a merge a
-- re-pointing of rows rather than a copy.
create table public.lead_events (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  kind public.lead_event_kind not null,
  body text check (body is null or length(btrim(body)) between 1 and 2000),
  from_stage public.lead_stage,
  to_stage public.lead_stage,
  created_at timestamptz not null default now(),
  -- a stage event always names where it landed; nothing else may claim one
  constraint lead_events_stage_fields check ((kind = 'stage') = (to_stage is not null))
);
create index lead_events_lead_idx on public.lead_events (lead_id, created_at desc);

alter table public.lead_events enable row level security;

revoke all on table public.leads from anon, authenticated;
revoke all on table public.lead_events from anon, authenticated;
grant select on table public.leads to authenticated;
grant select on table public.lead_events to authenticated;
grant all on table public.leads to service_role;
grant all on table public.lead_events to service_role;

-- Only the platform super admin reads leads; schools never see them. Visitors are
-- anonymous, so there is still no insert policy: the server action writes with the secret key.
create policy lead_events_select_super_admin on public.lead_events
  for select to authenticated
  using (public.is_super_admin());
```

- [ ] **Step 4: Push the migration and run the test**

This project has no local Supabase — migrations go to a hosted project, as `README.md`
describes. Do **not** run `npx supabase db reset`; it targets a local database that does
not exist here and Docker is not installed.

Run: `npx supabase db push` (after `npx supabase login` and
`npx supabase link --project-ref <test project ref>`, both interactive), then
`npm run test:db -- leads-schema`
Expected: PASS, all tests.

Migrations are append-only once pushed (`README.md`), and `20260919000001_demo_requests.sql`
is already pushed — which is exactly why this task renames the table in a new migration
rather than editing that one.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20260922000001_leads_pipeline.sql tests/db/leads-schema.test.ts
git commit -m "$(cat <<'EOF'
feat(db): grow demo requests into a leads pipeline with an event timeline

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 2: Stage vocabulary

**Files:**
- Create: `src/lib/leads/stages.ts`
- Test: `tests/unit/lead-stages.test.ts`

**Interfaces:**
- Consumes: nothing. This file is pure — no `server-only`, no Supabase — so both client components and tests can import it.
- Produces: `LEAD_STAGES`, `LeadStage`, `STAGE_LABELS`, `STAGE_CLASSES`, `LOST_REASONS`, `LostReason`, `LOST_REASON_LABELS`, `isOpenStage(stage)`, `allowedTargets(from)`, `daysInStage(stageChangedAt, now?)`.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/lead-stages.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { allowedTargets, daysInStage, isOpenStage, LEAD_STAGES, STAGE_LABELS } from '@/lib/leads/stages'

describe('stage vocabulary', () => {
  it('lists the seven stages in pipeline order', () => {
    expect(LEAD_STAGES).toEqual([
      'new', 'contacted', 'demo_scheduled', 'demo_done', 'proposal_sent', 'won', 'lost',
    ])
  })

  it('labels every stage in plain words', () => {
    expect(STAGE_LABELS.demo_scheduled).toBe('Demo scheduled')
    for (const stage of LEAD_STAGES) expect(STAGE_LABELS[stage]).toBeTruthy()
  })

  it('treats won and lost as closed and everything else as open', () => {
    expect(isOpenStage('new')).toBe(true)
    expect(isOpenStage('proposal_sent')).toBe(true)
    expect(isOpenStage('won')).toBe(false)
    expect(isOpenStage('lost')).toBe(false)
  })
})

describe('allowedTargets', () => {
  it('offers every stage except the one the lead is already in', () => {
    expect(allowedTargets('new')).not.toContain('new')
    expect(allowedTargets('new')).toHaveLength(6)
  })

  it('allows reopening a lost lead', () => {
    expect(allowedTargets('lost')).toContain('contacted')
  })
})

describe('daysInStage', () => {
  const at = (iso: string) => new Date(iso)

  it('counts a lead moved today as zero days', () => {
    expect(daysInStage('2026-09-22T08:00:00Z', at('2026-09-22T23:00:00Z'))).toBe(0)
  })

  it('counts whole days, not elapsed hours', () => {
    expect(daysInStage('2026-09-21T23:00:00Z', at('2026-09-22T01:00:00Z'))).toBe(1)
  })

  it('counts correctly across a month boundary', () => {
    expect(daysInStage('2026-08-30T10:00:00Z', at('2026-09-02T10:00:00Z'))).toBe(3)
  })

  it('never returns a negative number for a clock skewed into the future', () => {
    expect(daysInStage('2026-09-25T10:00:00Z', at('2026-09-22T10:00:00Z'))).toBe(0)
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- lead-stages`
Expected: FAIL — cannot resolve `@/lib/leads/stages`.

- [ ] **Step 3: Write the implementation**

Create `src/lib/leads/stages.ts`:

```ts
// Pure vocabulary, deliberately free of server imports: the board, the cards and the
// filter controls are client components and all need these names.

export const LEAD_STAGES = [
  'new', 'contacted', 'demo_scheduled', 'demo_done', 'proposal_sent', 'won', 'lost',
] as const
export type LeadStage = (typeof LEAD_STAGES)[number]

export const STAGE_LABELS: Record<LeadStage, string> = {
  new: 'New',
  contacted: 'Contacted',
  demo_scheduled: 'Demo scheduled',
  demo_done: 'Demo done',
  proposal_sent: 'Proposal sent',
  won: 'Won',
  lost: 'Lost',
}

export const STAGE_CLASSES: Record<LeadStage, string> = {
  new: 'bg-blue-50 text-blue-700 ring-blue-600/20',
  contacted: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20',
  demo_scheduled: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  demo_done: 'bg-orange-50 text-orange-800 ring-orange-600/20',
  proposal_sent: 'bg-purple-50 text-purple-700 ring-purple-600/20',
  won: 'bg-green-50 text-green-800 ring-green-600/20',
  lost: 'bg-gray-100 text-gray-600 ring-gray-500/20',
}

export const LOST_REASONS = [
  'price', 'competitor', 'timing', 'no_response', 'not_a_fit', 'other',
] as const
export type LostReason = (typeof LOST_REASONS)[number]

export const LOST_REASON_LABELS: Record<LostReason, string> = {
  price: 'Price',
  competitor: 'Chose a competitor',
  timing: 'Not the right time',
  no_response: 'No response',
  not_a_fit: 'Not a fit',
  other: 'Other',
}

const CLOSED: LeadStage[] = ['won', 'lost']

export function isOpenStage(stage: LeadStage): boolean {
  return !CLOSED.includes(stage)
}

/** Any stage may move to any other: a lost lead can be reopened (SA-13). */
export function allowedTargets(from: LeadStage): LeadStage[] {
  return LEAD_STAGES.filter((s) => s !== from)
}

/**
 * Whole days, not elapsed hours: a lead moved at 23:00 yesterday has been in its stage
 * for "1 day" this morning, which is how a person reading the board counts.
 */
export function daysInStage(stageChangedAt: string, now: Date = new Date()): number {
  const startOfDay = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
  const days = (startOfDay(now) - startOfDay(new Date(stageChangedAt))) / 86_400_000
  return Math.max(0, Math.round(days))
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- lead-stages`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/leads/stages.ts tests/unit/lead-stages.test.ts
git commit -m "$(cat <<'EOF'
feat(leads): stage vocabulary, labels and days-in-stage

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 3: Validation schemas

**Files:**
- Create: `src/lib/leads/validation.ts`
- Test: `tests/unit/lead-validation.test.ts`

**Interfaces:**
- Consumes: `LEAD_STAGES`, `LostReason`, `LOST_REASONS` from Task 2; `optionalText`, `toFieldErrors` from `@/lib/platform/validation`.
- Produces:
  - `leadCaptureSchema` / `leadCaptureFromForm(fd)` → adds `role` and `studentCount` to the existing demo fields, keeps `website` honeypot.
  - `LeadCaptureInput` type.
  - `moveSchema` / `moveFromForm(fd)` → `{ to, demoAt, lostReason, lostNote }`.
  - `MoveInput` type.
  - `leadEditSchema` / `leadEditFromForm(fd)`, `LeadEditInput`.
  - `noteSchema`, `followUpSchema`.
  - `parseLeadFilters(params)` → `LeadFilters`.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/lead-validation.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { leadCaptureSchema, moveSchema, parseLeadFilters } from '@/lib/leads/validation'

const capture = (over: Record<string, unknown> = {}) => ({
  schoolName: 'City School', contactName: 'Hina Khan', email: '', phone: '0300 1234567',
  city: 'Lahore', message: '', role: '', studentCount: '', website: '', ...over,
})

describe('leadCaptureSchema', () => {
  it('accepts the optional role and student count', () => {
    const parsed = leadCaptureSchema.parse(capture({ role: 'principal', studentCount: '600' }))
    expect(parsed.role).toBe('principal')
    expect(parsed.studentCount).toBe(600)
  })

  it('treats a blank role and student count as not given', () => {
    const parsed = leadCaptureSchema.parse(capture())
    expect(parsed.role).toBeNull()
    expect(parsed.studentCount).toBeNull()
  })

  it('refuses a student count that is not a positive number', () => {
    expect(leadCaptureSchema.safeParse(capture({ studentCount: 'lots' })).success).toBe(false)
    expect(leadCaptureSchema.safeParse(capture({ studentCount: '0' })).success).toBe(false)
  })

  it('still requires an email or a phone number', () => {
    expect(leadCaptureSchema.safeParse(capture({ phone: '', email: '' })).success).toBe(false)
  })
})

describe('moveSchema', () => {
  it('requires a demo date when scheduling a demo', () => {
    expect(moveSchema.safeParse({ to: 'demo_scheduled', demoAt: '' }).success).toBe(false)
    expect(moveSchema.safeParse({ to: 'demo_scheduled', demoAt: '2026-10-01T10:30' }).success).toBe(true)
  })

  it('requires a reason when marking a lead lost', () => {
    expect(moveSchema.safeParse({ to: 'lost' }).success).toBe(false)
    expect(moveSchema.safeParse({ to: 'lost', lostReason: 'price' }).success).toBe(true)
  })

  it('requires a note when the reason is other', () => {
    expect(moveSchema.safeParse({ to: 'lost', lostReason: 'other' }).success).toBe(false)
    const withNote = { to: 'lost', lostReason: 'other', lostNote: 'Merged with another school' }
    expect(moveSchema.safeParse(withNote).success).toBe(true)
  })

  it('needs nothing extra for the other stages', () => {
    expect(moveSchema.safeParse({ to: 'won' }).success).toBe(true)
    expect(moveSchema.safeParse({ to: 'contacted' }).success).toBe(true)
  })

  it('refuses a stage that is not in the pipeline', () => {
    expect(moveSchema.safeParse({ to: 'invoiced' }).success).toBe(false)
  })
})

describe('parseLeadFilters', () => {
  it('defaults to the board with nothing filtered', () => {
    const f = parseLeadFilters({})
    expect(f).toEqual({ view: 'board', q: '', stage: null, city: '', source: null, from: null, to: null })
  })

  it('reads the table view with its filters', () => {
    const f = parseLeadFilters({ view: 'table', q: 'khan', stage: 'won', city: 'Lahore', source: 'demo' })
    expect(f.view).toBe('table')
    expect(f.q).toBe('khan')
    expect(f.stage).toBe('won')
    expect(f.source).toBe('demo')
  })

  it('ignores a stage or source that is not in the pipeline instead of failing', () => {
    expect(parseLeadFilters({ stage: 'invoiced' }).stage).toBeNull()
    expect(parseLeadFilters({ source: 'carrier-pigeon' }).source).toBeNull()
  })

  it('swaps a reversed date range so it still returns rows', () => {
    const f = parseLeadFilters({ from: '2026-09-30', to: '2026-09-01' })
    expect(f.from).toBe('2026-09-01')
    expect(f.to).toBe('2026-09-30')
  })

  it('ignores a date that is not a date', () => {
    expect(parseLeadFilters({ from: 'yesterday' }).from).toBeNull()
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- lead-validation`
Expected: FAIL — cannot resolve `@/lib/leads/validation`.

- [ ] **Step 3: Write the implementation**

Create `src/lib/leads/validation.ts`:

```ts
import { z } from 'zod'
import { optionalText } from '@/lib/platform/validation'
import { LEAD_STAGES, LOST_REASONS } from './stages'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const SOURCES = ['demo', 'contact'] as const
const ROLES = ['principal', 'owner', 'admin', 'other'] as const

const optionalEnum = <T extends readonly [string, ...string[]]>(values: T, message: string) =>
  z
    .string()
    .trim()
    .refine((v) => v === '' || (values as readonly string[]).includes(v), message)
    .transform((v) => (v === '' ? null : (v as T[number])))

/** Blank means "not given"; anything else must be a whole, plausible number of students. */
const optionalCount = z
  .string()
  .trim()
  .refine((v) => v === '' || /^\d+$/.test(v), 'Enter a number of students')
  .transform((v) => (v === '' ? null : Number(v)))
  .refine((v) => v === null || (v >= 1 && v <= 100000), 'Enter a number between 1 and 100000')

export const leadCaptureSchema = z
  .object({
    schoolName: z.string().trim().min(1, 'Enter the school name').max(120, 'Use at most 120 characters'),
    contactName: z.string().trim().min(1, 'Enter your name').max(120, 'Use at most 120 characters'),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .refine((v) => v === '' || EMAIL.test(v), 'Enter a valid email')
      .transform((v) => (v === '' ? null : v)),
    phone: optionalText(30),
    city: optionalText(80),
    message: z.string().trim().max(1000, 'Use at most 1000 characters').transform((v) => (v === '' ? null : v)),
    role: optionalEnum(ROLES, 'Choose a role from the list'),
    studentCount: optionalCount,
    // Hidden field: real people leave it empty, bots fill it in
    website: z.string().max(200),
  })
  .refine((d) => d.email !== null || d.phone !== null, {
    message: 'Enter an email or a phone number',
    path: ['email'],
  })

export type LeadCaptureInput = z.infer<typeof leadCaptureSchema>

export const moveSchema = z
  .object({
    to: z.enum(LEAD_STAGES),
    demoAt: z.string().trim().optional().default(''),
    lostReason: z.string().trim().optional().default(''),
    lostNote: z.string().trim().max(500, 'Use at most 500 characters').optional().default(''),
  })
  .superRefine((d, ctx) => {
    if (d.to === 'demo_scheduled' && d.demoAt === '') {
      ctx.addIssue({ code: 'custom', path: ['demoAt'], message: 'Enter the demo date and time' })
    }
    if (d.to === 'lost' && !(LOST_REASONS as readonly string[]).includes(d.lostReason)) {
      ctx.addIssue({ code: 'custom', path: ['lostReason'], message: 'Choose why this lead was lost' })
    }
    if (d.to === 'lost' && d.lostReason === 'other' && d.lostNote === '') {
      ctx.addIssue({ code: 'custom', path: ['lostNote'], message: 'Say what happened' })
    }
  })

export type MoveInput = z.infer<typeof moveSchema>

export const leadEditSchema = z.object({
  schoolName: z.string().trim().min(1, 'Enter the school name').max(120),
  contactName: z.string().trim().min(1, 'Enter the contact name').max(120),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .refine((v) => v === '' || EMAIL.test(v), 'Enter a valid email')
    .transform((v) => (v === '' ? null : v)),
  phone: optionalText(30),
  city: optionalText(80),
  role: optionalEnum(ROLES, 'Choose a role from the list'),
  studentCount: optionalCount,
})

export type LeadEditInput = z.infer<typeof leadEditSchema>

export const noteSchema = z.object({
  body: z.string().trim().min(1, 'Write a note first').max(2000, 'Use at most 2000 characters'),
})

export const followUpSchema = z.object({
  // Clearing the date is how you drop a follow-up, so blank is allowed.
  date: z
    .string()
    .trim()
    .refine((v) => v === '' || !Number.isNaN(Date.parse(v)), 'Enter a valid date')
    .transform((v) => (v === '' ? null : v)),
})

const text = (fd: FormData, key: string) => String(fd.get(key) ?? '')

export function leadCaptureFromForm(fd: FormData): unknown {
  return {
    schoolName: text(fd, 'schoolName'),
    contactName: text(fd, 'contactName'),
    email: text(fd, 'email'),
    phone: text(fd, 'phone'),
    city: text(fd, 'city'),
    message: text(fd, 'message'),
    role: text(fd, 'role'),
    studentCount: text(fd, 'studentCount'),
    website: text(fd, 'website'),
  }
}

export function moveFromForm(fd: FormData): unknown {
  return {
    to: text(fd, 'to'),
    demoAt: text(fd, 'demoAt'),
    lostReason: text(fd, 'lostReason'),
    lostNote: text(fd, 'lostNote'),
  }
}

export function leadEditFromForm(fd: FormData): unknown {
  return {
    schoolName: text(fd, 'schoolName'),
    contactName: text(fd, 'contactName'),
    email: text(fd, 'email'),
    phone: text(fd, 'phone'),
    city: text(fd, 'city'),
    role: text(fd, 'role'),
    studentCount: text(fd, 'studentCount'),
  }
}

export type LeadFilters = {
  view: 'board' | 'table'
  q: string
  stage: (typeof LEAD_STAGES)[number] | null
  city: string
  source: (typeof SOURCES)[number] | null
  from: string | null
  to: string | null
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
const oneOf = <T extends readonly string[]>(values: T, v?: string) =>
  v && (values as readonly string[]).includes(v) ? (v as T[number]) : null

/**
 * Filters come from the URL, so a stale or hand-edited link must still render a page.
 * Anything unrecognised is dropped rather than raised.
 */
export function parseLeadFilters(params: Record<string, string | string[] | undefined>): LeadFilters {
  const one = (key: string) => {
    const v = params[key]
    return (Array.isArray(v) ? v[0] : v)?.trim() ?? ''
  }
  const date = (key: string) => (DATE.test(one(key)) ? one(key) : null)

  let from = date('from')
  let to = date('to')
  if (from && to && from > to) [from, to] = [to, from]

  return {
    view: one('view') === 'table' ? 'table' : 'board',
    q: one('q'),
    stage: oneOf(LEAD_STAGES, one('stage')),
    city: one('city'),
    source: oneOf(SOURCES, one('source')),
    from,
    to,
  }
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- lead-validation`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/leads/validation.ts tests/unit/lead-validation.test.ts
git commit -m "$(cat <<'EOF'
feat(leads): capture, move, edit and filter schemas

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 4: Lead reads and writes

**Files:**
- Create: `src/lib/leads/leads.ts`, `src/lib/leads/notify.ts`
- Test: `tests/db/leads.test.ts`

**Interfaces:**
- Consumes: `LeadCaptureInput`, `LeadEditInput`, `LeadFilters` (Task 3); `LeadStage`, `LostReason` (Task 2).
- Produces:
  - `type Lead` — the camelCase row every page uses.
  - `createLead(admin, input, ipHash)` → `Promise<string>`
  - `tooManyFromIp(admin, ipHash, now?)` → `Promise<boolean>` (5 or more in the last hour)
  - `listLeads(supabase, filters)` → `Promise<Lead[]>`
  - `leadById(supabase, id)` → `Promise<Lead | null>`
  - `markLeadSeen(admin, id)` → `Promise<void>`
  - `editLead(admin, id, actorId, input)` → `Promise<void>`
  - `setFollowUp(admin, id, actorId, date)` → `Promise<void>`
  - `unseenLeadCount(supabase)` → `Promise<number>`
  - `dueFollowUps(supabase, today)` → `Promise<Lead[]>`
  - `notifyNewLead(lead)` from `notify.ts`

- [ ] **Step 1: Write the failing test**

Create `tests/db/leads.test.ts`:

```ts
import { afterAll, describe, expect, it } from 'vitest'
import { adminClient, cleanupTestData, createTestUser, signInAs, TEST_PREFIX } from './helpers'
import {
  createLead, dueFollowUps, editLead, leadById, listLeads, markLeadSeen, setFollowUp,
  tooManyFromIp, unseenLeadCount,
} from '@/lib/leads/leads'

const admin = adminClient()

const capture = (over: Record<string, unknown> = {}) => ({
  schoolName: `${TEST_PREFIX}City School`, contactName: 'Hina Khan', email: null,
  phone: '0300 1234567', city: 'Lahore', message: 'Six hundred students.',
  role: 'principal' as const, studentCount: 600, ...over,
})

const allFilters = { view: 'table' as const, q: '', stage: null, city: '', source: null, from: null, to: null }

afterAll(async () => {
  await admin.from('leads').delete().like('school_name', `${TEST_PREFIX}%`)
  await cleanupTestData()
})

describe('createLead', () => {
  it('stores every captured field', async () => {
    const id = await createLead(admin, capture(), null)
    const lead = await leadById(admin, id)
    expect(lead).toMatchObject({
      schoolName: `${TEST_PREFIX}City School`, contactName: 'Hina Khan', phone: '0300 1234567',
      city: 'Lahore', role: 'principal', studentCount: 600, stage: 'new', source: 'demo', seenAt: null,
    })
  })

  it('records a created event so the timeline starts at the beginning', async () => {
    const id = await createLead(admin, capture(), null)
    const { data } = await admin.from('lead_events').select('kind, actor_id').eq('lead_id', id)
    expect(data).toEqual([{ kind: 'created', actor_id: null }])
  })
})

describe('tooManyFromIp', () => {
  it('allows the first five and refuses the sixth within the hour', async () => {
    const ip = `hash-${Date.now()}`
    for (let i = 0; i < 5; i++) {
      expect(await tooManyFromIp(admin, ip)).toBe(false)
      await createLead(admin, capture(), ip)
    }
    expect(await tooManyFromIp(admin, ip)).toBe(true)
  })

  it('ignores submissions older than an hour', async () => {
    const ip = `hash-old-${Date.now()}`
    for (let i = 0; i < 5; i++) await createLead(admin, capture(), ip)
    const old = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString()
    await admin.from('leads').update({ created_at: old }).eq('ip_hash', ip)
    expect(await tooManyFromIp(admin, ip)).toBe(false)
  })

  it('never throttles a submission with no ip', async () => {
    expect(await tooManyFromIp(admin, null)).toBe(false)
  })
})

describe('listLeads', () => {
  it('searches school, contact and phone', async () => {
    const id = await createLead(admin, capture({ schoolName: `${TEST_PREFIX}Beaconhouse` }), null)
    expect((await listLeads(admin, { ...allFilters, q: 'beacon' })).map((l) => l.id)).toContain(id)
    expect((await listLeads(admin, { ...allFilters, q: 'Hina' })).map((l) => l.id)).toContain(id)
    expect((await listLeads(admin, { ...allFilters, q: '1234567' })).map((l) => l.id)).toContain(id)
    expect((await listLeads(admin, { ...allFilters, q: 'nobody' })).map((l) => l.id)).not.toContain(id)
  })

  it('filters by city and source', async () => {
    const id = await createLead(admin, capture({ city: 'Multan' }), null)
    expect((await listLeads(admin, { ...allFilters, city: 'multan' })).map((l) => l.id)).toContain(id)
    expect((await listLeads(admin, { ...allFilters, city: 'Quetta' })).map((l) => l.id)).not.toContain(id)
    expect((await listLeads(admin, { ...allFilters, source: 'contact' })).map((l) => l.id)).not.toContain(id)
  })

  it('hides leads that were merged into another', async () => {
    const winner = await createLead(admin, capture(), null)
    const loser = await createLead(admin, capture(), null)
    await admin.from('leads').update({ merged_into: winner }).eq('id', loser)
    const ids = (await listLeads(admin, allFilters)).map((l) => l.id)
    expect(ids).toContain(winner)
    expect(ids).not.toContain(loser)
  })
})

describe('markLeadSeen and unseenLeadCount', () => {
  it('counts only leads nobody has opened', async () => {
    const id = await createLead(admin, capture(), null)
    const before = await unseenLeadCount(admin)
    await markLeadSeen(admin, id)
    expect(await unseenLeadCount(admin)).toBe(before - 1)
  })

  it('keeps the first time it was opened rather than restamping it', async () => {
    const id = await createLead(admin, capture(), null)
    await markLeadSeen(admin, id)
    const first = (await leadById(admin, id))!.seenAt
    await markLeadSeen(admin, id)
    expect((await leadById(admin, id))!.seenAt).toBe(first)
  })
})

describe('editLead', () => {
  it('saves the change and records which fields changed', async () => {
    const actor = await createTestUser({ superAdmin: true })
    const id = await createLead(admin, capture(), null)
    await editLead(admin, id, actor.id, {
      schoolName: `${TEST_PREFIX}Renamed`, contactName: 'Hina Khan', email: 'hina@example.edu',
      phone: '0300 1234567', city: 'Lahore', role: 'owner', studentCount: 700,
    })
    const lead = await leadById(admin, id)
    expect(lead!.schoolName).toBe(`${TEST_PREFIX}Renamed`)
    const { data } = await admin.from('lead_events').select('kind, body').eq('lead_id', id).eq('kind', 'edit')
    expect(data![0].body).toContain('school name')
    expect(data![0].body).toContain('role')
    expect(data![0].body).not.toContain('phone')
  })

  it('records nothing when nothing actually changed', async () => {
    const actor = await createTestUser({ superAdmin: true })
    const id = await createLead(admin, capture({ email: null }), null)
    const lead = (await leadById(admin, id))!
    await editLead(admin, id, actor.id, {
      schoolName: lead.schoolName, contactName: lead.contactName, email: lead.email,
      phone: lead.phone, city: lead.city, role: lead.role, studentCount: lead.studentCount,
    })
    const { data } = await admin.from('lead_events').select('id').eq('lead_id', id).eq('kind', 'edit')
    expect(data).toEqual([])
  })
})

describe('follow-ups', () => {
  it('lists overdue and today, soonest first, and leaves the future alone', async () => {
    const actor = await createTestUser({ superAdmin: true })
    const today = '2026-09-22'
    const overdue = await createLead(admin, capture({ schoolName: `${TEST_PREFIX}Overdue` }), null)
    const due = await createLead(admin, capture({ schoolName: `${TEST_PREFIX}Today` }), null)
    const later = await createLead(admin, capture({ schoolName: `${TEST_PREFIX}Later` }), null)
    await setFollowUp(admin, overdue, actor.id, '2026-09-18')
    await setFollowUp(admin, due, actor.id, today)
    await setFollowUp(admin, later, actor.id, '2026-10-05')

    const ids = (await dueFollowUps(admin, today)).map((r) => r.id)
    expect(ids).toContain(overdue)
    expect(ids).toContain(due)
    expect(ids).not.toContain(later)
    expect(ids.indexOf(overdue)).toBeLessThan(ids.indexOf(due))
  })

  it('drops a follow-up when the date is cleared', async () => {
    const actor = await createTestUser({ superAdmin: true })
    const id = await createLead(admin, capture(), null)
    await setFollowUp(admin, id, actor.id, '2026-09-18')
    await setFollowUp(admin, id, actor.id, null)
    expect((await dueFollowUps(admin, '2026-09-22')).map((r) => r.id)).not.toContain(id)
  })
})

describe('lead visibility through a session', () => {
  it('lets the super admin list leads and everyone else see none', async () => {
    const id = await createLead(admin, capture(), null)
    const boss = await signInAs(await createTestUser({ superAdmin: true }))
    expect((await listLeads(boss, allFilters)).map((l) => l.id)).toContain(id)

    const nobody = await signInAs(await createTestUser())
    expect(await listLeads(nobody, allFilters)).toEqual([])
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test:db -- leads.test`
Expected: FAIL — cannot resolve `@/lib/leads/leads`.

- [ ] **Step 3: Write the notification seam**

Create `src/lib/leads/notify.ts`:

```ts
import 'server-only'

/**
 * SA-09 wants an email for every new lead. This app sends no mail at all today — no
 * provider, no key, no verified sending domain — so this is the seam where that goes.
 * The unseen badge on /platform is the half of SA-09 that ships now.
 *
 * Deliberately never throws: a lead is captured whether or not anyone can be told of it.
 */
export async function notifyNewLead(lead: { id: string; schoolName: string }): Promise<void> {
  console.info(`[leads] new lead ${lead.id} from ${lead.schoolName} — no mailer configured`)
}
```

- [ ] **Step 4: Write the lead library**

Create `src/lib/leads/leads.ts`:

```ts
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { LeadCaptureInput, LeadEditInput, LeadFilters, MoveInput } from './validation'
import type { LeadStage, LostReason } from './stages'

export type Lead = {
  id: string
  schoolName: string
  contactName: string
  email: string | null
  phone: string | null
  city: string | null
  message: string | null
  role: 'principal' | 'owner' | 'admin' | 'other' | null
  studentCount: number | null
  stage: LeadStage
  stageChangedAt: string
  source: 'demo' | 'contact'
  seenAt: string | null
  demoAt: string | null
  nextFollowUpAt: string | null
  lostReason: LostReason | null
  lostNote: string | null
  schoolId: string | null
  mergedInto: string | null
  createdAt: string
}

const COLUMNS =
  'id, school_name, contact_name, email, phone, city, message, role, student_count, stage, ' +
  'stage_changed_at, source, seen_at, demo_at, next_follow_up_at, lost_reason, lost_note, ' +
  'school_id, merged_into, created_at'

type Row = Record<string, unknown>

function toLead(r: Row): Lead {
  return {
    id: r.id as string,
    schoolName: r.school_name as string,
    contactName: r.contact_name as string,
    email: r.email as string | null,
    phone: r.phone as string | null,
    city: r.city as string | null,
    message: r.message as string | null,
    role: r.role as Lead['role'],
    studentCount: r.student_count as number | null,
    stage: r.stage as LeadStage,
    stageChangedAt: r.stage_changed_at as string,
    source: r.source as Lead['source'],
    seenAt: r.seen_at as string | null,
    demoAt: r.demo_at as string | null,
    nextFollowUpAt: r.next_follow_up_at as string | null,
    lostReason: r.lost_reason as LostReason | null,
    lostNote: r.lost_note as string | null,
    schoolId: r.school_id as string | null,
    mergedInto: r.merged_into as string | null,
    createdAt: r.created_at as string,
  }
}

export class LeadNotFoundError extends Error {
  constructor() {
    super('That lead no longer exists')
  }
}
export class SameStageError extends Error {
  constructor() {
    super('The lead is already in that stage')
  }
}

/** Writes with the secret key: visitors are anonymous and the table has no insert policy. */
export async function createLead(
  admin: SupabaseClient,
  input: Omit<LeadCaptureInput, 'website'>,
  ipHash: string | null,
): Promise<string> {
  const { data, error } = await admin
    .from('leads')
    .insert({
      school_name: input.schoolName,
      contact_name: input.contactName,
      email: input.email,
      phone: input.phone,
      city: input.city,
      message: input.message,
      role: input.role,
      student_count: input.studentCount,
      ip_hash: ipHash,
    })
    .select('id')
    .single()
  if (error) throw error

  // The timeline starts where the lead does. No actor: a visitor made it.
  const { error: eErr } = await admin
    .from('lead_events')
    .insert({ lead_id: data.id, kind: 'created', actor_id: null })
  if (eErr) throw eErr
  return data.id as string
}

const THROTTLE_LIMIT = 5
const THROTTLE_WINDOW_MS = 60 * 60 * 1000

/** SA-08 spam protection. A submission with no usable IP is never throttled. */
export async function tooManyFromIp(
  admin: SupabaseClient,
  ipHash: string | null,
  now: Date = new Date(),
): Promise<boolean> {
  if (!ipHash) return false
  const since = new Date(now.getTime() - THROTTLE_WINDOW_MS).toISOString()
  const { count, error } = await admin
    .from('leads')
    .select('id', { count: 'exact', head: true })
    .eq('ip_hash', ipHash)
    .gte('created_at', since)
  if (error) throw error
  return (count ?? 0) >= THROTTLE_LIMIT
}

/** Reads with the caller's session (RLS: super admin only). */
export async function listLeads(supabase: SupabaseClient, filters: LeadFilters): Promise<Lead[]> {
  let query = supabase.from('leads').select(COLUMNS).is('merged_into', null)

  if (filters.q) {
    const term = `%${filters.q}%`
    query = query.or(`school_name.ilike.${term},contact_name.ilike.${term},phone.ilike.${term}`)
  }
  if (filters.stage) query = query.eq('stage', filters.stage)
  if (filters.city) query = query.ilike('city', filters.city)
  if (filters.source) query = query.eq('source', filters.source)
  if (filters.from) query = query.gte('created_at', `${filters.from}T00:00:00Z`)
  if (filters.to) query = query.lte('created_at', `${filters.to}T23:59:59Z`)

  const { data, error } = await query.order('created_at', { ascending: false })
  if (error) throw error
  return (data as Row[]).map(toLead)
}

export async function leadById(supabase: SupabaseClient, id: string): Promise<Lead | null> {
  const { data, error } = await supabase.from('leads').select(COLUMNS).eq('id', id).maybeSingle()
  if (error) throw error
  return data ? toLead(data as Row) : null
}

/** First open wins: "seen" is when someone first looked, not the last time they did. */
export async function markLeadSeen(admin: SupabaseClient, id: string): Promise<void> {
  const { error } = await admin
    .from('leads')
    .update({ seen_at: new Date().toISOString() })
    .eq('id', id)
    .is('seen_at', null)
  if (error) throw error
}

export async function unseenLeadCount(supabase: SupabaseClient): Promise<number> {
  const { count, error } = await supabase
    .from('leads')
    .select('id', { count: 'exact', head: true })
    .is('seen_at', null)
    .is('merged_into', null)
  if (error) throw error
  return count ?? 0
}

const FIELD_LABELS: Record<keyof LeadEditInput, string> = {
  schoolName: 'school name',
  contactName: 'contact name',
  email: 'email',
  phone: 'phone',
  city: 'city',
  role: 'role',
  studentCount: 'student count',
}

export async function editLead(
  admin: SupabaseClient,
  id: string,
  actorId: string,
  input: LeadEditInput,
): Promise<void> {
  const before = await leadById(admin, id)
  if (!before) throw new LeadNotFoundError()

  const changed = (Object.keys(FIELD_LABELS) as (keyof LeadEditInput)[]).filter(
    (key) => input[key] !== before[key],
  )
  if (changed.length === 0) return

  const { error } = await admin
    .from('leads')
    .update({
      school_name: input.schoolName,
      contact_name: input.contactName,
      email: input.email,
      phone: input.phone,
      city: input.city,
      role: input.role,
      student_count: input.studentCount,
    })
    .eq('id', id)
  if (error) throw error

  const { error: eErr } = await admin.from('lead_events').insert({
    lead_id: id,
    actor_id: actorId,
    kind: 'edit',
    body: `Edited ${changed.map((k) => FIELD_LABELS[k]).join(', ')}`,
  })
  if (eErr) throw eErr
}

export async function setFollowUp(
  admin: SupabaseClient,
  id: string,
  actorId: string,
  date: string | null,
): Promise<void> {
  const { error } = await admin.from('leads').update({ next_follow_up_at: date }).eq('id', id)
  if (error) throw error
  const { error: eErr } = await admin.from('lead_events').insert({
    lead_id: id,
    actor_id: actorId,
    kind: 'note',
    body: date ? `Follow-up set for ${date}` : 'Follow-up cleared',
  })
  if (eErr) throw eErr
}

/** SA-12's "Due today": overdue first, then today's. Closed leads are never chased. */
export async function dueFollowUps(supabase: SupabaseClient, today: string): Promise<Lead[]> {
  const { data, error } = await supabase
    .from('leads')
    .select(COLUMNS)
    .is('merged_into', null)
    .not('next_follow_up_at', 'is', null)
    .lte('next_follow_up_at', today)
    .not('stage', 'in', '("won","lost")')
    .order('next_follow_up_at', { ascending: true })
  if (error) throw error
  return (data as Row[]).map(toLead)
}

/**
 * The ONLY writer of leads.stage anywhere in the app. Board card, table row and lead page
 * all come through here, which is why adding drag-and-drop later is a UI change only.
 *
 * Writes the stage and exactly one event together. The DB checks in the migration are the
 * backstop for the three stages needing more information; the zod schema is the message.
 */
export async function moveLeadStage(
  admin: SupabaseClient,
  leadId: string,
  actorId: string,
  input: MoveInput,
): Promise<void> {
  const lead = await leadById(admin, leadId)
  if (!lead) throw new LeadNotFoundError()
  if (lead.stage === input.to) throw new SameStageError()

  const losing = input.to === 'lost'
  const { error } = await admin
    .from('leads')
    .update({
      stage: input.to,
      stage_changed_at: new Date().toISOString(),
      // Scheduling keeps the new date; every other move leaves the old one alone.
      ...(input.to === 'demo_scheduled' ? { demo_at: new Date(input.demoAt).toISOString() } : {}),
      // Reopening a lost lead must not leave its old reason behind (SA-13).
      lost_reason: losing ? (input.lostReason as LostReason) : null,
      lost_note: losing && input.lostNote !== '' ? input.lostNote : null,
    })
    .eq('id', leadId)
  if (error) throw error

  const { error: eErr } = await admin.from('lead_events').insert({
    lead_id: leadId,
    actor_id: actorId,
    kind: 'stage',
    from_stage: lead.stage,
    to_stage: input.to,
    body: losing ? `Lost: ${input.lostReason}${input.lostNote ? ` — ${input.lostNote}` : ''}` : null,
  })
  if (eErr) throw eErr
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npm run test:db -- leads.test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/leads/leads.ts src/lib/leads/notify.ts tests/db/leads.test.ts
git commit -m "$(cat <<'EOF'
feat(leads): lead reads, writes, throttling, follow-ups and stage moves

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 5: The timeline

**Files:**
- Create: `src/lib/leads/events.ts`
- Test: `tests/db/lead-stage-moves.test.ts`

**Interfaces:**
- Consumes: `moveLeadStage`, `createLead`, `leadById`, `SameStageError` (Task 4).
- Produces: `type LeadEvent = { id, kind, body, fromStage, toStage, actorName, createdAt }`; `leadTimeline(supabase, leadId)` → `Promise<LeadEvent[]>`; `addNote(admin, leadId, actorId, body)` → `Promise<void>`.

- [ ] **Step 1: Write the failing test**

Create `tests/db/lead-stage-moves.test.ts`:

```ts
import { afterAll, describe, expect, it } from 'vitest'
import { adminClient, cleanupTestData, createTestUser, TEST_PREFIX } from './helpers'
import { createLead, leadById, moveLeadStage, SameStageError } from '@/lib/leads/leads'
import { addNote, leadTimeline } from '@/lib/leads/events'

const admin = adminClient()
const capture = () => ({
  schoolName: `${TEST_PREFIX}Move School`, contactName: 'Hina Khan', email: null,
  phone: '0300 1234567', city: 'Lahore', message: null, role: null, studentCount: null,
})
const move = (to: string, over: Record<string, string> = {}) =>
  ({ to, demoAt: '', lostReason: '', lostNote: '', ...over }) as Parameters<typeof moveLeadStage>[3]

afterAll(async () => {
  await admin.from('leads').delete().like('school_name', `${TEST_PREFIX}%`)
  await cleanupTestData()
})

async function newLead() {
  const actor = await createTestUser({ superAdmin: true })
  return { id: await createLead(admin, capture(), null), actorId: actor.id }
}

describe('moveLeadStage', () => {
  it('moves the lead and stamps when the stage changed', async () => {
    const { id, actorId } = await newLead()
    const before = (await leadById(admin, id))!.stageChangedAt
    await new Promise((r) => setTimeout(r, 10))
    await moveLeadStage(admin, id, actorId, move('contacted'))
    const after = (await leadById(admin, id))!
    expect(after.stage).toBe('contacted')
    expect(new Date(after.stageChangedAt).getTime()).toBeGreaterThan(new Date(before).getTime())
  })

  it('writes exactly one stage event naming where it came from and went', async () => {
    const { id, actorId } = await newLead()
    await moveLeadStage(admin, id, actorId, move('contacted'))
    const stageEvents = (await leadTimeline(admin, id)).filter((e) => e.kind === 'stage')
    expect(stageEvents).toHaveLength(1)
    expect(stageEvents[0]).toMatchObject({ fromStage: 'new', toStage: 'contacted' })
  })

  it('stores the demo date when a demo is scheduled', async () => {
    const { id, actorId } = await newLead()
    await moveLeadStage(admin, id, actorId, move('demo_scheduled', { demoAt: '2026-10-01T10:30' }))
    expect((await leadById(admin, id))!.demoAt).not.toBeNull()
  })

  it('stores the reason and note when a lead is lost', async () => {
    const { id, actorId } = await newLead()
    await moveLeadStage(admin, id, actorId, move('lost', { lostReason: 'other', lostNote: 'Merged school' }))
    const lead = (await leadById(admin, id))!
    expect(lead.lostReason).toBe('other')
    expect(lead.lostNote).toBe('Merged school')
  })

  it('clears the lost reason when a lost lead is reopened', async () => {
    const { id, actorId } = await newLead()
    await moveLeadStage(admin, id, actorId, move('lost', { lostReason: 'price' }))
    await moveLeadStage(admin, id, actorId, move('contacted'))
    const lead = (await leadById(admin, id))!
    expect(lead.stage).toBe('contacted')
    expect(lead.lostReason).toBeNull()
    expect(lead.lostNote).toBeNull()
  })

  it('refuses a move to the stage the lead is already in, leaving no event behind', async () => {
    const { id, actorId } = await newLead()
    await moveLeadStage(admin, id, actorId, move('contacted'))
    await expect(moveLeadStage(admin, id, actorId, move('contacted'))).rejects.toBeInstanceOf(SameStageError)
    expect((await leadTimeline(admin, id)).filter((e) => e.kind === 'stage')).toHaveLength(1)
  })
})

describe('leadTimeline', () => {
  it('returns newest first and names the person who acted', async () => {
    const actor = await createTestUser({ superAdmin: true, fullName: 'Boss Person' })
    const id = await createLead(admin, capture(), null)
    await moveLeadStage(admin, id, actor.id, move('contacted'))
    const timeline = await leadTimeline(admin, id)
    expect(timeline[0].kind).toBe('stage')
    expect(timeline[0].actorName).toBe('Boss Person')
    expect(timeline.at(-1)!.kind).toBe('created')
    expect(timeline.at(-1)!.actorName).toBeNull()
  })

  it('keeps a note with its author', async () => {
    const actor = await createTestUser({ superAdmin: true, fullName: 'Boss Person' })
    const id = await createLead(admin, capture(), null)
    await addNote(admin, id, actor.id, 'Called, principal wants a demo next week')
    const [latest] = await leadTimeline(admin, id)
    expect(latest.kind).toBe('note')
    expect(latest.body).toBe('Called, principal wants a demo next week')
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test:db -- lead-stage-moves`
Expected: FAIL — cannot resolve `@/lib/leads/events`.

- [ ] **Step 3: Write the implementation**

Create `src/lib/leads/events.ts`:

```ts
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { LeadStage } from './stages'

export type LeadEventKind = 'created' | 'note' | 'stage' | 'edit' | 'merge'

export type LeadEvent = {
  id: string
  kind: LeadEventKind
  body: string | null
  fromStage: LeadStage | null
  toStage: LeadStage | null
  actorName: string | null
  createdAt: string
}

export async function leadTimeline(supabase: SupabaseClient, leadId: string): Promise<LeadEvent[]> {
  const { data, error } = await supabase
    .from('lead_events')
    .select('id, kind, body, from_stage, to_stage, created_at, actor:profiles(full_name)')
    .eq('lead_id', leadId)
    .order('created_at', { ascending: false })
  if (error) throw error

  return (data as Record<string, unknown>[]).map((r) => {
    const actor = r.actor as { full_name: string } | null
    return {
      id: r.id as string,
      kind: r.kind as LeadEventKind,
      body: r.body as string | null,
      fromStage: r.from_stage as LeadStage | null,
      toStage: r.to_stage as LeadStage | null,
      actorName: actor?.full_name ?? null,
      createdAt: r.created_at as string,
    }
  })
}

export async function addNote(
  admin: SupabaseClient,
  leadId: string,
  actorId: string,
  body: string,
): Promise<void> {
  const { error } = await admin
    .from('lead_events')
    .insert({ lead_id: leadId, actor_id: actorId, kind: 'note', body })
  if (error) throw error
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm run test:db -- lead-stage-moves`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/leads/events.ts tests/db/lead-stage-moves.test.ts
git commit -m "$(cat <<'EOF'
feat(leads): per-lead timeline of stage changes and notes

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 6: Duplicates and merging

**Files:**
- Create: `src/lib/leads/duplicates.ts`
- Test: `tests/unit/lead-duplicates.test.ts`, `tests/db/lead-merge.test.ts`

**Interfaces:**
- Consumes: `Lead`, `leadById` (Task 4); `addNote`, `leadTimeline` (Task 5).
- Produces:
  - `normalisePhone(value)` → `string | null`
  - `type DuplicateMatch = { kind: 'lead' | 'school'; id: string; name: string }`
  - `findDuplicates(supabase, lead)` → `Promise<DuplicateMatch[]>`
  - `mergeLeads(admin, winnerId, loserId, actorId)` → `Promise<void>`
  - `class SelfMergeError`

- [ ] **Step 1: Write the failing unit test**

Create `tests/unit/lead-duplicates.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { normalisePhone } from '@/lib/leads/duplicates'

describe('normalisePhone', () => {
  it('ignores spaces, dashes and brackets', () => {
    expect(normalisePhone('0300 123-4567')).toBe(normalisePhone('(0300)1234567'))
  })

  it('matches the same number written with and without a country code', () => {
    expect(normalisePhone('+92 300 1234567')).toBe(normalisePhone('0300 1234567'))
  })

  it('returns null for something too short to be a phone number', () => {
    expect(normalisePhone('123')).toBeNull()
    expect(normalisePhone('')).toBeNull()
    expect(normalisePhone(null)).toBeNull()
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npm test -- lead-duplicates`
Expected: FAIL — cannot resolve `@/lib/leads/duplicates`.

- [ ] **Step 3: Write the implementation**

Create `src/lib/leads/duplicates.ts`:

```ts
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { leadById, type Lead } from './leads'

export class SelfMergeError extends Error {
  constructor() {
    super('A lead cannot be merged into itself')
  }
}

/**
 * Two people typing the same school's number rarely type it the same way. Comparing the
 * last 10 digits makes "+92 300 1234567" and "0300 123-4567" the same number, which is
 * what a person means by "we already have them".
 */
export function normalisePhone(value: string | null): string | null {
  if (!value) return null
  const digits = value.replace(/\D/g, '')
  return digits.length >= 7 ? digits.slice(-10) : null
}

export type DuplicateMatch = { kind: 'lead' | 'school'; id: string; name: string }

export async function findDuplicates(supabase: SupabaseClient, lead: Lead): Promise<DuplicateMatch[]> {
  const phone = normalisePhone(lead.phone)
  const matches: DuplicateMatch[] = []

  const { data: leads, error } = await supabase
    .from('leads')
    .select('id, school_name, email, phone')
    .neq('id', lead.id)
    .is('merged_into', null)
  if (error) throw error

  for (const other of leads as Record<string, unknown>[]) {
    const sameEmail = lead.email !== null && other.email === lead.email
    const samePhone = phone !== null && normalisePhone(other.phone as string | null) === phone
    if (sameEmail || samePhone) {
      matches.push({ kind: 'lead', id: other.id as string, name: other.school_name as string })
    }
  }

  // schools has no contact email column, so a school can only ever match by phone.
  if (phone) {
    const { data: schools, error: sErr } = await supabase
      .from('schools')
      .select('id, name, contact_phone')
      .not('contact_phone', 'is', null)
    if (sErr) throw sErr
    for (const s of schools as Record<string, unknown>[]) {
      if (normalisePhone(s.contact_phone as string | null) === phone) {
        matches.push({ kind: 'school', id: s.id as string, name: s.name as string })
      }
    }
  }

  return matches
}

/**
 * Keeps both histories, as SA-15 asks: the loser's events are re-pointed at the winner
 * rather than copied, and the winner fills any blank of its own from the loser.
 */
export async function mergeLeads(
  admin: SupabaseClient,
  winnerId: string,
  loserId: string,
  actorId: string,
): Promise<void> {
  if (winnerId === loserId) throw new SelfMergeError()
  const winner = await leadById(admin, winnerId)
  const loser = await leadById(admin, loserId)
  if (!winner || !loser) throw new Error('Both leads must exist to merge them')

  const { error } = await admin
    .from('leads')
    .update({
      email: winner.email ?? loser.email,
      phone: winner.phone ?? loser.phone,
      city: winner.city ?? loser.city,
      message: winner.message ?? loser.message,
      role: winner.role ?? loser.role,
      student_count: winner.studentCount ?? loser.studentCount,
    })
    .eq('id', winnerId)
  if (error) throw error

  const { error: eErr } = await admin
    .from('lead_events')
    .update({ lead_id: winnerId })
    .eq('lead_id', loserId)
  if (eErr) throw eErr

  const { error: mErr } = await admin.from('leads').update({ merged_into: winnerId }).eq('id', loserId)
  if (mErr) throw mErr

  const { error: nErr } = await admin.from('lead_events').insert({
    lead_id: winnerId,
    actor_id: actorId,
    kind: 'merge',
    body: `Merged in "${loser.schoolName}"`,
  })
  if (nErr) throw nErr
}
```

- [ ] **Step 4: Run the unit test**

Run: `npm test -- lead-duplicates`
Expected: PASS.

- [ ] **Step 5: Write the failing DB test**

Create `tests/db/lead-merge.test.ts`:

```ts
import { afterAll, describe, expect, it } from 'vitest'
import { adminClient, cleanupTestData, createTestSchool, createTestUser, TEST_PREFIX } from './helpers'
import { createLead, leadById, listLeads } from '@/lib/leads/leads'
import { addNote, leadTimeline } from '@/lib/leads/events'
import { findDuplicates, mergeLeads, SelfMergeError } from '@/lib/leads/duplicates'

const admin = adminClient()
const allFilters = { view: 'table' as const, q: '', stage: null, city: '', source: null, from: null, to: null }

const capture = (over: Record<string, unknown> = {}) => ({
  schoolName: `${TEST_PREFIX}Dup School`, contactName: 'Hina Khan', email: null,
  phone: '0300 1234567', city: null, message: null, role: null, studentCount: null, ...over,
})

afterAll(async () => {
  await admin.from('leads').delete().like('school_name', `${TEST_PREFIX}%`)
  await cleanupTestData()
})

describe('findDuplicates', () => {
  it('flags another lead with the same number written differently', async () => {
    const first = await createLead(admin, capture(), null)
    const second = await createLead(admin, capture({ phone: '+92 300 123-4567' }), null)
    const matches = await findDuplicates(admin, (await leadById(admin, second))!)
    expect(matches.map((m) => m.id)).toContain(first)
  })

  it('flags an existing school with the same contact number', async () => {
    const school = await createTestSchool()
    await admin.from('schools').update({ contact_phone: '0300 9999999' }).eq('id', school.id)
    const id = await createLead(admin, capture({ phone: '03009999999' }), null)
    const matches = await findDuplicates(admin, (await leadById(admin, id))!)
    expect(matches.find((m) => m.kind === 'school')?.id).toBe(school.id)
  })

  it('finds nothing for a lead nobody else matches', async () => {
    const id = await createLead(admin, capture({ phone: '0300 5550000' }), null)
    expect(await findDuplicates(admin, (await leadById(admin, id))!)).toEqual([])
  })
})

describe('mergeLeads', () => {
  it('keeps both histories and takes the loser off the board', async () => {
    const actor = await createTestUser({ superAdmin: true })
    const winner = await createLead(admin, capture({ schoolName: `${TEST_PREFIX}Winner` }), null)
    const loser = await createLead(admin, capture({ schoolName: `${TEST_PREFIX}Loser`, city: 'Multan' }), null)
    await addNote(admin, loser, actor.id, 'Called the principal')

    await mergeLeads(admin, winner, loser, actor.id)

    const timeline = await leadTimeline(admin, winner)
    expect(timeline.map((e) => e.body)).toContain('Called the principal')
    expect(timeline.some((e) => e.kind === 'merge')).toBe(true)
    // the winner had no city of its own, so it takes the loser's
    expect((await leadById(admin, winner))!.city).toBe('Multan')
    expect((await listLeads(admin, allFilters)).map((l) => l.id)).not.toContain(loser)
  })

  it('refuses to merge a lead into itself', async () => {
    const actor = await createTestUser({ superAdmin: true })
    const id = await createLead(admin, capture(), null)
    await expect(mergeLeads(admin, id, id, actor.id)).rejects.toBeInstanceOf(SelfMergeError)
  })
})
```

- [ ] **Step 6: Run it and verify it passes**

Run: `npm run test:db -- lead-merge`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/lib/leads/duplicates.ts tests/unit/lead-duplicates.test.ts tests/db/lead-merge.test.ts
git commit -m "$(cat <<'EOF'
feat(leads): flag possible duplicates and merge keeping both histories

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 7: CSV export builder

**Files:**
- Create: `src/lib/leads/csv.ts`
- Test: `tests/unit/lead-csv.test.ts`

**Interfaces:**
- Consumes: `Lead` (Task 4); `STAGE_LABELS`, `LOST_REASON_LABELS`, `daysInStage` (Task 2).
- Produces: `leadsToCsv(leads, now?)` → `string`; `csvFilename(today)` → `string`.

**This task carries a hard security requirement.** A lead's school name, contact name and city all come from an anonymous public form and land in a file the owner opens in Excel. A value starting `=`, `+`, `-` or `@` is executed there, so it must be neutralised. Do not drop these tests.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/lead-csv.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { csvFilename, leadsToCsv } from '@/lib/leads/csv'
import type { Lead } from '@/lib/leads/leads'

const lead = (over: Partial<Lead> = {}): Lead => ({
  id: 'a1b2', schoolName: 'City School', contactName: 'Hina Khan', email: 'hina@example.edu',
  phone: '0300 1234567', city: 'Lahore', message: null, role: 'principal', studentCount: 600,
  stage: 'contacted', stageChangedAt: '2026-09-20T10:00:00Z', source: 'demo', seenAt: null,
  demoAt: null, nextFollowUpAt: null, lostReason: null, lostNote: null, schoolId: null,
  mergedInto: null, createdAt: '2026-09-18T10:00:00Z', ...over,
})

const now = new Date('2026-09-22T10:00:00Z')

describe('leadsToCsv', () => {
  it('starts with a header row naming every column', () => {
    const [header] = leadsToCsv([lead()], now).split('\r\n')
    expect(header).toBe(
      'School,Contact,Role,Phone,Email,City,Students,Source,Stage,Days in stage,Demo date,Next follow-up,Lost reason,Created',
    )
  })

  it('writes the lead in plain words, not database values', () => {
    const [, row] = leadsToCsv([lead()], now).split('\r\n')
    expect(row).toContain('Contacted')
    expect(row).toContain('2') // two days in stage
  })

  it('quotes a value containing a comma or a quote', () => {
    const csv = leadsToCsv([lead({ schoolName: 'Smith, Jones "Academy"' })], now)
    expect(csv).toContain('"Smith, Jones ""Academy"""')
  })

  it('neutralises a value a spreadsheet would run as a formula', () => {
    const csv = leadsToCsv([lead({ contactName: '=cmd|/c calc' })], now)
    expect(csv).toContain("'=cmd|/c calc")
    expect(csv).not.toMatch(/,=cmd/)
  })

  it('neutralises the other three formula openers too', () => {
    for (const opener of ['+', '-', '@']) {
      const csv = leadsToCsv([lead({ city: `${opener}SUM(A1)` })], now)
      expect(csv).toContain(`'${opener}SUM(A1)`)
    }
  })

  it('never exports internal ids', () => {
    expect(leadsToCsv([lead()], now)).not.toContain('a1b2')
  })

  it('leaves a blank cell where a lead has nothing', () => {
    const [, row] = leadsToCsv([lead({ email: null, city: null, studentCount: null })], now).split('\r\n')
    expect(row).toContain(',,')
  })

  it('returns just the header for no leads', () => {
    expect(leadsToCsv([], now).split('\r\n')).toHaveLength(1)
  })
})

describe('csvFilename', () => {
  it('dates the file so downloads do not overwrite each other', () => {
    expect(csvFilename('2026-09-22')).toBe('classboard-leads-2026-09-22.csv')
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- lead-csv`
Expected: FAIL — cannot resolve `@/lib/leads/csv`.

- [ ] **Step 3: Write the implementation**

Create `src/lib/leads/csv.ts`:

```ts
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
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- lead-csv`
Expected: PASS, including the four formula-injection tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/leads/csv.ts tests/unit/lead-csv.test.ts
git commit -m "$(cat <<'EOF'
feat(leads): CSV builder that neutralises spreadsheet formula injection

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 8: Pipeline summary numbers (SA-16)

**Files:**
- Create: `src/lib/leads/summary.ts`
- Test: `tests/unit/lead-summary.test.ts`

**Interfaces:**
- Consumes: `Lead` (Task 4); `LEAD_STAGES`, `LostReason` (Task 2).
- Produces:
  - `type PipelineSummary = { newThisWeek, newThisMonth, byStage, winRate, bySource, topLostReasons }`
  - `summarise(leads, now)` → `PipelineSummary` — a **pure** function over already-filtered leads, so the date-range filter is applied once by `listLeads` and never duplicated here.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/lead-summary.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { summarise } from '@/lib/leads/summary'
import type { Lead } from '@/lib/leads/leads'

const lead = (over: Partial<Lead> = {}): Lead => ({
  id: 'x', schoolName: 'S', contactName: 'C', email: null, phone: '03001234567', city: null,
  message: null, role: null, studentCount: null, stage: 'new',
  stageChangedAt: '2026-09-22T10:00:00Z', source: 'demo', seenAt: null, demoAt: null,
  nextFollowUpAt: null, lostReason: null, lostNote: null, schoolId: null, mergedInto: null,
  createdAt: '2026-09-22T10:00:00Z', ...over,
})

const now = new Date('2026-09-22T12:00:00Z')

describe('summarise', () => {
  it('counts new leads in the last seven and thirty days', () => {
    const s = summarise(
      [
        lead({ createdAt: '2026-09-20T10:00:00Z' }),
        lead({ createdAt: '2026-09-10T10:00:00Z' }),
        lead({ createdAt: '2026-07-01T10:00:00Z' }),
      ],
      now,
    )
    expect(s.newThisWeek).toBe(1)
    expect(s.newThisMonth).toBe(2)
  })

  it('counts every stage, including the empty ones', () => {
    const s = summarise([lead({ stage: 'won' }), lead({ stage: 'won' })], now)
    expect(s.byStage.won).toBe(2)
    expect(s.byStage.proposal_sent).toBe(0)
  })

  it('works out the win rate from won against won plus lost', () => {
    const s = summarise(
      [
        lead({ stage: 'won' }),
        lead({ stage: 'won' }),
        lead({ stage: 'lost', lostReason: 'price' }),
        lead({ stage: 'contacted' }),
      ],
      now,
    )
    expect(s.winRate).toBe(0.67)
  })

  it('reports no win rate at all rather than zero when nothing has closed', () => {
    expect(summarise([lead({ stage: 'contacted' })], now).winRate).toBeNull()
  })

  it('counts leads per form', () => {
    const s = summarise([lead(), lead({ source: 'contact' }), lead()], now)
    expect(s.bySource).toEqual({ demo: 2, contact: 1 })
  })

  it('ranks the lost reasons, most common first', () => {
    const s = summarise(
      [
        lead({ stage: 'lost', lostReason: 'price' }),
        lead({ stage: 'lost', lostReason: 'price' }),
        lead({ stage: 'lost', lostReason: 'timing' }),
      ],
      now,
    )
    expect(s.topLostReasons[0]).toEqual({ reason: 'price', count: 2 })
    expect(s.topLostReasons).toHaveLength(2)
  })

  it('handles an empty pipeline without dividing by zero', () => {
    const s = summarise([], now)
    expect(s).toMatchObject({ newThisWeek: 0, newThisMonth: 0, winRate: null, topLostReasons: [] })
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- lead-summary`
Expected: FAIL — cannot resolve `@/lib/leads/summary`.

- [ ] **Step 3: Write the implementation**

Create `src/lib/leads/summary.ts`:

```ts
import type { Lead } from './leads'
import { LEAD_STAGES, type LeadStage, type LostReason } from './stages'

export type PipelineSummary = {
  newThisWeek: number
  newThisMonth: number
  byStage: Record<LeadStage, number>
  /** null when nothing has closed yet — "no rate" reads honestly, "0%" does not. */
  winRate: number | null
  bySource: { demo: number; contact: number }
  topLostReasons: { reason: LostReason; count: number }[]
}

const DAY_MS = 86_400_000

/**
 * Pure, over leads the caller has already filtered: the date-range filter belongs to
 * listLeads, so the dashboard and the table can never disagree about which leads count.
 */
export function summarise(leads: Lead[], now: Date): PipelineSummary {
  const since = (days: number) => new Date(now.getTime() - days * DAY_MS)
  const createdAfter = (d: Date) => leads.filter((l) => new Date(l.createdAt) >= d).length

  const byStage = Object.fromEntries(LEAD_STAGES.map((s) => [s, 0])) as Record<LeadStage, number>
  const bySource = { demo: 0, contact: 0 }
  const lostCounts = new Map<LostReason, number>()

  for (const l of leads) {
    byStage[l.stage] += 1
    bySource[l.source] += 1
    if (l.stage === 'lost' && l.lostReason) {
      lostCounts.set(l.lostReason, (lostCounts.get(l.lostReason) ?? 0) + 1)
    }
  }

  const closed = byStage.won + byStage.lost

  return {
    newThisWeek: createdAfter(since(7)),
    newThisMonth: createdAfter(since(30)),
    byStage,
    winRate: closed === 0 ? null : Math.round((byStage.won / closed) * 100) / 100,
    bySource,
    topLostReasons: [...lostCounts.entries()]
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count),
  }
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- lead-summary`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/leads/summary.ts tests/unit/lead-summary.test.ts
git commit -m "$(cat <<'EOF'
feat(leads): pipeline summary counts, win rate and top lost reasons

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 9: Landing form captures a lead

**Files:**
- Modify: `src/app/(site)/actions.ts`, `src/components/marketing/demo-form.tsx`, `src/lib/marketing/form-state.ts`
- Delete: `src/lib/marketing/validation.ts` (superseded by `src/lib/leads/validation.ts`)
- Test: `tests/unit/lead-capture-action.test.ts`
- Update: `tests/unit/demo-request-validation.test.ts` → delete (replaced by `tests/unit/lead-validation.test.ts` from Task 3)

**Interfaces:**
- Consumes: `leadCaptureSchema`, `leadCaptureFromForm` (Task 3); `createLead`, `tooManyFromIp` (Task 4); `notifyNewLead` (Task 4).
- Produces: `requestDemoAction(prev, formData)` unchanged in name and shape; `DemoRequestState` gains `role` and `studentCount` in `values`; `hashIp(value)` exported from `src/lib/leads/ip.ts`.

- [ ] **Step 1: Write the failing test for the IP hash**

Create `tests/unit/lead-capture-action.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { hashIp } from '@/lib/leads/ip'

describe('hashIp', () => {
  it('gives the same hash for the same address', () => {
    expect(hashIp('203.0.113.4')).toBe(hashIp('203.0.113.4'))
  })

  it('gives different hashes for different addresses', () => {
    expect(hashIp('203.0.113.4')).not.toBe(hashIp('203.0.113.5'))
  })

  it('never returns the address itself', () => {
    expect(hashIp('203.0.113.4')).not.toContain('203.0.113.4')
  })

  it('takes the first address from a forwarded chain', () => {
    expect(hashIp('203.0.113.4, 70.41.3.18, 150.172.238.178')).toBe(hashIp('203.0.113.4'))
  })

  it('returns null when there is no address to hash', () => {
    expect(hashIp(null)).toBeNull()
    expect(hashIp('')).toBeNull()
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npm test -- lead-capture-action`
Expected: FAIL — cannot resolve `@/lib/leads/ip`.

- [ ] **Step 3: Write the IP hash**

Create `src/lib/leads/ip.ts`:

```ts
import { createHash } from 'node:crypto'

/**
 * Hashes the submitter's address so the raw IP is never stored. This is a throttling key,
 * not a security boundary: IPv4 is low-entropy enough that the hash is reversible by brute
 * force. It is never displayed, never exported, and never joined to anything.
 *
 * x-forwarded-for is a chain, "client, proxy1, proxy2"; the client is the first entry.
 */
export function hashIp(forwardedFor: string | null): string | null {
  const first = forwardedFor?.split(',')[0]?.trim()
  if (!first) return null
  return createHash('sha256').update(first).digest('hex')
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- lead-capture-action`
Expected: PASS.

- [ ] **Step 5: Widen the form state**

Replace `src/lib/marketing/form-state.ts`:

```ts
export type DemoRequestState = {
  errors: Record<string, string>
  values: {
    schoolName?: string
    contactName?: string
    email?: string
    phone?: string
    city?: string
    message?: string
    role?: string
    studentCount?: string
  }
  sent: { schoolName: string } | null
}

export const initialDemoRequestState: DemoRequestState = { errors: {}, values: {}, sent: null }
```

- [ ] **Step 6: Rewrite the capture action**

Replace `src/app/(site)/actions.ts`:

```ts
'use server'
import { headers } from 'next/headers'
import { createAdminClient } from '@/lib/supabase/admin'
import { toFieldErrors } from '@/lib/platform/validation'
import { leadCaptureFromForm, leadCaptureSchema } from '@/lib/leads/validation'
import { createLead, tooManyFromIp } from '@/lib/leads/leads'
import { notifyNewLead } from '@/lib/leads/notify'
import { hashIp } from '@/lib/leads/ip'
// A 'use server' module may only export async functions, so the form's state lives in lib.
import type { DemoRequestState } from '@/lib/marketing/form-state'

/**
 * The only public write path into leads: visitors are anonymous, so the table has no
 * insert policy and this action validates first, then writes with the secret key.
 */
export async function requestDemoAction(
  _prev: DemoRequestState,
  formData: FormData,
): Promise<DemoRequestState> {
  const raw = leadCaptureFromForm(formData) as Record<string, string>
  const values = {
    schoolName: raw.schoolName, contactName: raw.contactName, email: raw.email, phone: raw.phone,
    city: raw.city, message: raw.message, role: raw.role, studentCount: raw.studentCount,
  }

  const parsed = leadCaptureSchema.safeParse(raw)
  if (!parsed.success) return { errors: toFieldErrors(parsed.error), values, sent: null }

  const sent = { errors: {}, values: {}, sent: { schoolName: parsed.data.schoolName } }

  // Bots fill the hidden field in; tell them nothing and store nothing.
  if (parsed.data.website !== '') return sent

  const admin = createAdminClient()
  const ipHash = hashIp((await headers()).get('x-forwarded-for'))
  // A flood from one address gets the same reply as the honeypot: it learns nothing either way.
  if (await tooManyFromIp(admin, ipHash)) return sent

  const { website: _website, ...lead } = parsed.data
  const id = await createLead(admin, lead, ipHash)
  await notifyNewLead({ id, schoolName: lead.schoolName })
  return sent
}
```

- [ ] **Step 7: Add the two new fields to the form**

In `src/components/marketing/demo-form.tsx`, insert after the `City` field and before the message `<label>`:

```tsx
      <label className="block">
        <span className="text-sm text-paper-mute">Your role</span>
        <select name="role" defaultValue={state.values.role ?? ''} className="input-ink">
          <option value="">Prefer not to say</option>
          <option value="principal">Principal</option>
          <option value="owner">Owner</option>
          <option value="admin">Administrator</option>
          <option value="other">Something else</option>
        </select>
      </label>
      <Field
        label="Roughly how many students"
        name="studentCount"
        type="number"
        error={state.errors.studentCount}
        defaultValue={state.values.studentCount}
      />
```

Then change the `City` field so it is no longer full width — remove its `wide` prop, since role and student count now fill the row:

```tsx
      <Field label="City" name="city" error={state.errors.city} defaultValue={state.values.city} />
```

- [ ] **Step 8: Delete the superseded validation module and its test**

```bash
git rm src/lib/marketing/validation.ts tests/unit/demo-request-validation.test.ts
```

- [ ] **Step 9: Verify nothing still imports the deleted module**

Run: `npx tsc --noEmit`
Expected: no errors. If `src/lib/marketing/demo-requests.ts` still imports it, leave that file alone — Task 10 deletes it.

- [ ] **Step 10: Run the unit suite and lint**

Run: `npm test && npm run lint`
Expected: PASS.

- [ ] **Step 11: Commit**

```bash
git add -A src/app/\(site\)/actions.ts src/components/marketing/demo-form.tsx src/lib/marketing src/lib/leads/ip.ts tests/unit
git commit -m "$(cat <<'EOF'
feat(leads): capture role, student count and throttle the public form

Rate limits by a hashed IP so the raw address is never stored, and replies
to a throttled or honeypotted submission exactly as it replies to a real
one, so a bot learns nothing from either.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 10: Platform navigation shell and route moves

**Files:**
- Create: `src/app/platform/schools/page.tsx` (the current `/platform` table), `src/app/platform/schools/new/page.tsx`, `src/app/platform/schools/new/actions.ts`, `src/app/platform/schools/new/form.tsx`
- Modify: `src/app/platform/layout.tsx`, `src/app/platform/page.tsx`
- Delete: `src/app/platform/new/` (moved), `src/components/platform/demo-requests-panel.tsx`, `src/lib/marketing/demo-requests.ts`, `src/app/platform/actions.ts`, `tests/db/demo-requests.test.ts`
- Modify: `e2e/platform.spec.ts`, `e2e/landing.spec.ts`

**Interfaces:**
- Consumes: `unseenLeadCount` (Task 4); `requireSuperAdmin`, `SectionNav`.
- Produces: `/platform` (dashboard, filled in Task 15), `/platform/schools`, `/platform/schools/new`. Every later UI task links to these paths.

**Why this task exists:** SA-09 and SA-12 both put content on `/platform` itself, so the school list has to move down a level. Doing the move on its own keeps it reviewable separately from the leads UI.

- [ ] **Step 1: Move the school pages with git so history follows them**

```bash
git mv src/app/platform/page.tsx src/app/platform/schools/page.tsx
git mv src/app/platform/new src/app/platform/schools/new
```

- [ ] **Step 2: Strip the demo panel out of the moved school list**

In `src/app/platform/schools/page.tsx`, delete these three lines:

```ts
import { listDemoRequests } from '@/lib/marketing/demo-requests'
import { DemoRequestsPanel } from '@/components/platform/demo-requests-panel'
  const demoRequests = await listDemoRequests(supabase)
```

and delete the `<DemoRequestsPanel rows={demoRequests} />` element. Then change the "New school" link's `href` from `/platform/new` to `/platform/schools/new`, and rename the exported component from `SchoolsPage` to `SchoolsPage` (unchanged) — the file's default export is already correct.

- [ ] **Step 3: Point the moved form at its new path**

In `src/app/platform/schools/new/form.tsx`, change the "Create another" link:

```tsx
          <a href="/platform/schools/new" className="btn-secondary">Create another</a>
```

- [ ] **Step 4: Write the new dashboard placeholder**

Create `src/app/platform/page.tsx` (Task 15 fills this in):

```tsx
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
```

- [ ] **Step 5: Add the nav shell**

Replace `src/app/platform/layout.tsx`:

```tsx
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
```

- [ ] **Step 6: Delete what the pipeline replaces**

```bash
git rm src/components/platform/demo-requests-panel.tsx src/lib/marketing/demo-requests.ts \
       src/app/platform/actions.ts tests/db/demo-requests.test.ts
```

- [ ] **Step 7: Update the e2e specs for the moved routes**

In `e2e/platform.spec.ts`:
- after the first `await expect(page).toHaveURL(/\/platform$/)`, insert `await page.getByRole('link', { name: 'Schools' }).click()` before the `'+ New school'` click.

In `e2e/landing.spec.ts`:
- change the `afterAll` cleanup table from `demo_requests` to `leads`;
- replace the whole block after `await login(page, superUser.email, superUser.password)` with:

```ts
  await expect(page).toHaveURL(/\/platform$/)
  await page.getByRole('link', { name: /^Leads/ }).click()

  const card = page.getByTestId('lead-card').filter({ hasText: name })
  await expect(card).toContainText('Hina Khan')
```

(the "Mark contacted" assertion is gone: the two-state status it tested no longer exists.)

- [ ] **Step 8: Typecheck, lint and run the suites**

Run: `npx tsc --noEmit && npm run lint && npm test && npm run test:db`
Expected: PASS. The e2e board assertion will still fail until Task 12 — that is expected and is why Step 9 runs only the two specs that should pass now.

- [ ] **Step 9: Run the e2e specs that do not need the board yet**

Run: `npx playwright test e2e/platform.spec.ts`
Expected: PASS, all four tests.

- [ ] **Step 10: Commit**

```bash
git add -A src/app/platform src/components/platform src/lib/marketing e2e tests
git commit -m "$(cat <<'EOF'
refactor(platform): nav shell, schools moved under /platform/schools

/platform becomes the dashboard because SA-09's badge and SA-12's due list
both belong there. Drops the demo-requests panel the pipeline replaces.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 11: Shared lead UI pieces

**Files:**
- Create: `src/components/platform/stage-badge.tsx`, `src/components/platform/contact-buttons.tsx`, `src/components/platform/move-stage-form.tsx`
- Create: `src/app/platform/leads/actions.ts`
- Test: `tests/unit/contact-links.test.ts`

**Interfaces:**
- Consumes: `STAGE_LABELS`, `STAGE_CLASSES`, `LOST_REASONS`, `LOST_REASON_LABELS`, `allowedTargets` (Task 2); `moveSchema`, `moveFromForm` (Task 3); `moveLeadStage`, `SameStageError` (Task 4).
- Produces:
  - `<StageBadge stage={...} />`
  - `contactLinks(lead)` → `{ tel, mailto, whatsapp }` with nulls where there is nothing to link
  - `<ContactButtons lead={...} />`
  - `<MoveStageForm leadId from redirectTo? />`
  - `moveStageAction(leadId, prev, formData)` → `MoveState = { error: string | null; wonLeadId: string | null }`

- [ ] **Step 1: Write the failing test**

Create `tests/unit/contact-links.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { contactLinks } from '@/components/platform/contact-buttons'

describe('contactLinks', () => {
  it('builds a dialable tel link with the spaces stripped', () => {
    expect(contactLinks({ phone: '0300 123-4567', email: null, schoolName: 'S' }).tel).toBe('tel:03001234567')
  })

  it('builds a mailto link', () => {
    const links = contactLinks({ phone: null, email: 'hina@example.edu', schoolName: 'S' })
    expect(links.mailto).toBe('mailto:hina@example.edu')
  })

  it('builds a WhatsApp link with a greeting naming the school', () => {
    const { whatsapp } = contactLinks({ phone: '+92 300 1234567', email: null, schoolName: 'City School' })
    expect(whatsapp).toContain('wa.me/923001234567')
    expect(decodeURIComponent(whatsapp!)).toContain('City School')
  })

  it('offers nothing it cannot build', () => {
    const links = contactLinks({ phone: null, email: null, schoolName: 'S' })
    expect(links).toEqual({ tel: null, mailto: null, whatsapp: null })
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npm test -- contact-links`
Expected: FAIL — cannot resolve the module.

- [ ] **Step 3: Write the stage badge**

Create `src/components/platform/stage-badge.tsx`:

```tsx
import { STAGE_CLASSES, STAGE_LABELS, type LeadStage } from '@/lib/leads/stages'

export function StageBadge({ stage }: { stage: LeadStage }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${STAGE_CLASSES[stage]}`}
    >
      {STAGE_LABELS[stage]}
    </span>
  )
}
```

- [ ] **Step 4: Write the contact buttons**

Create `src/components/platform/contact-buttons.tsx`:

```tsx
type Contactable = { phone: string | null; email: string | null; schoolName: string }

/**
 * Exported separately from the component so the link building can be tested without
 * rendering. WhatsApp wants digits only, no plus and no spaces.
 */
export function contactLinks(lead: Contactable) {
  const digits = lead.phone?.replace(/\D/g, '') ?? ''
  const greeting = `Hello, this is ClassBoard about ${lead.schoolName}.`
  return {
    tel: lead.phone ? `tel:${digits}` : null,
    mailto: lead.email ? `mailto:${lead.email}` : null,
    whatsapp: digits ? `https://wa.me/${digits}?text=${encodeURIComponent(greeting)}` : null,
  }
}

export function ContactButtons({ lead }: { lead: Contactable }) {
  const links = contactLinks(lead)
  const items = [
    ['Call', links.tel],
    ['Email', links.mailto],
    ['WhatsApp', links.whatsapp],
  ] as const

  return (
    <div className="flex flex-wrap gap-2">
      {items.map(([label, href]) =>
        href ? (
          <a
            key={label}
            href={href}
            target={label === 'WhatsApp' ? '_blank' : undefined}
            rel={label === 'WhatsApp' ? 'noopener' : undefined}
            className="btn-secondary px-3 py-1.5 text-sm"
          >
            {label}
          </a>
        ) : null,
      )}
    </div>
  )
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npm test -- contact-links`
Expected: PASS.

- [ ] **Step 6: Write the move action**

Create `src/app/platform/leads/actions.ts`:

```ts
'use server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireSuperAdmin } from '@/lib/auth/guards'
import { createAdminClient } from '@/lib/supabase/admin'
import { toFieldErrors } from '@/lib/platform/validation'
import { moveFromForm, moveSchema, noteSchema, followUpSchema, leadEditFromForm, leadEditSchema } from '@/lib/leads/validation'
import { editLead, LeadNotFoundError, moveLeadStage, SameStageError, setFollowUp } from '@/lib/leads/leads'
import { addNote } from '@/lib/leads/events'
import { mergeLeads, SelfMergeError } from '@/lib/leads/duplicates'

const uuid = z.uuid()

export type MoveState = { error: string | null; wonLeadId: string | null }
export type LeadFormState = { errors: Record<string, string>; done: boolean }

function refresh(leadId: string) {
  revalidatePath('/platform/leads')
  revalidatePath(`/platform/leads/${leadId}`)
  revalidatePath('/platform')
}

export async function moveStageAction(
  leadId: string,
  _prev: MoveState,
  formData: FormData,
): Promise<MoveState> {
  const ctx = await requireSuperAdmin()
  const parsed = moveSchema.safeParse(moveFromForm(formData))
  if (!parsed.success) {
    return { error: Object.values(toFieldErrors(parsed.error))[0] ?? 'Check the form', wonLeadId: null }
  }
  try {
    await moveLeadStage(createAdminClient(), uuid.parse(leadId), ctx.userId, parsed.data)
  } catch (e) {
    if (e instanceof SameStageError || e instanceof LeadNotFoundError) {
      return { error: e.message, wonLeadId: null }
    }
    throw e
  }
  refresh(leadId)
  // SA-14: winning a lead offers to turn it into a school, prefilled.
  return { error: null, wonLeadId: parsed.data.to === 'won' ? leadId : null }
}

export async function addNoteAction(
  leadId: string,
  _prev: LeadFormState,
  formData: FormData,
): Promise<LeadFormState> {
  const ctx = await requireSuperAdmin()
  const parsed = noteSchema.safeParse({ body: String(formData.get('body') ?? '') })
  if (!parsed.success) return { errors: toFieldErrors(parsed.error), done: false }
  await addNote(createAdminClient(), uuid.parse(leadId), ctx.userId, parsed.data.body)
  refresh(leadId)
  return { errors: {}, done: true }
}

export async function editLeadAction(
  leadId: string,
  _prev: LeadFormState,
  formData: FormData,
): Promise<LeadFormState> {
  const ctx = await requireSuperAdmin()
  const parsed = leadEditSchema.safeParse(leadEditFromForm(formData))
  if (!parsed.success) return { errors: toFieldErrors(parsed.error), done: false }
  await editLead(createAdminClient(), uuid.parse(leadId), ctx.userId, parsed.data)
  refresh(leadId)
  return { errors: {}, done: true }
}

export async function setFollowUpAction(
  leadId: string,
  _prev: LeadFormState,
  formData: FormData,
): Promise<LeadFormState> {
  const ctx = await requireSuperAdmin()
  const parsed = followUpSchema.safeParse({ date: String(formData.get('date') ?? '') })
  if (!parsed.success) return { errors: toFieldErrors(parsed.error), done: false }
  await setFollowUp(createAdminClient(), uuid.parse(leadId), ctx.userId, parsed.data.date)
  refresh(leadId)
  return { errors: {}, done: true }
}

export async function mergeLeadsAction(
  winnerId: string,
  loserId: string,
  _prev: LeadFormState,
  _formData: FormData,
): Promise<LeadFormState> {
  const ctx = await requireSuperAdmin()
  try {
    await mergeLeads(createAdminClient(), uuid.parse(winnerId), uuid.parse(loserId), ctx.userId)
  } catch (e) {
    if (e instanceof SelfMergeError) return { errors: { merge: e.message }, done: false }
    throw e
  }
  refresh(winnerId)
  return { errors: {}, done: true }
}
```

- [ ] **Step 7: Write the move form**

Create `src/components/platform/move-stage-form.tsx`:

```tsx
'use client'
import Link from 'next/link'
import { useActionState, useState } from 'react'
import { moveStageAction, type MoveState } from '@/app/platform/leads/actions'
import { allowedTargets, LOST_REASON_LABELS, LOST_REASONS, STAGE_LABELS, type LeadStage } from '@/lib/leads/stages'
import { SubmitButton } from '@/components/submit-button'

const initial: MoveState = { error: null, wonLeadId: null }

/**
 * A select and a button rather than drag-and-drop: it works on a phone, by keyboard and
 * without JavaScript, and every move still goes through the one server action.
 */
export function MoveStageForm({ leadId, from }: { leadId: string; from: LeadStage }) {
  const [state, action] = useActionState(moveStageAction.bind(null, leadId), initial)
  const [to, setTo] = useState<LeadStage | ''>('')

  if (state.wonLeadId) {
    return (
      <Link href={`/platform/schools/new?lead=${state.wonLeadId}`} className="btn-primary px-3 py-1.5 text-sm">
        Create school
      </Link>
    )
  }

  return (
    <form action={action} className="space-y-2">
      <label className="block">
        <span className="sr-only">Move to stage</span>
        <select
          name="to"
          value={to}
          onChange={(e) => setTo(e.target.value as LeadStage)}
          className="input mt-0 py-1.5 text-sm"
        >
          <option value="">Move to…</option>
          {allowedTargets(from).map((stage) => (
            <option key={stage} value={stage}>{STAGE_LABELS[stage]}</option>
          ))}
        </select>
      </label>

      {/* SA-12 and SA-13: two stages need more before they will commit. */}
      {to === 'demo_scheduled' && (
        <label className="block">
          <span className="text-xs text-gray-600">Demo date and time</span>
          <input type="datetime-local" name="demoAt" required className="input mt-0 py-1.5 text-sm" />
        </label>
      )}
      {to === 'lost' && (
        <>
          <label className="block">
            <span className="text-xs text-gray-600">Why was it lost?</span>
            <select name="lostReason" required className="input mt-0 py-1.5 text-sm">
              <option value="">Choose a reason</option>
              {LOST_REASONS.map((reason) => (
                <option key={reason} value={reason}>{LOST_REASON_LABELS[reason]}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-gray-600">Note (required for “Other”)</span>
            <input name="lostNote" className="input mt-0 py-1.5 text-sm" />
          </label>
        </>
      )}

      {to !== '' && (
        <SubmitButton pendingText="Moving…" className="btn-secondary px-3 py-1.5 text-sm">Move</SubmitButton>
      )}
      {state.error && <p className="field-error">{state.error}</p>}
    </form>
  )
}
```

- [ ] **Step 8: Typecheck and lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add src/components/platform src/app/platform/leads/actions.ts tests/unit/contact-links.test.ts
git commit -m "$(cat <<'EOF'
feat(leads): stage badge, contact buttons and the move-stage action

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 12: The pipeline board (SA-10, first half)

**Files:**
- Create: `src/components/platform/lead-card.tsx`, `src/components/platform/pipeline-board.tsx`, `src/app/platform/leads/page.tsx`

**Interfaces:**
- Consumes: `listLeads`, `Lead` (Task 4); `parseLeadFilters` (Task 3); `LEAD_STAGES`, `STAGE_LABELS`, `daysInStage` (Task 2); `StageBadge`, `MoveStageForm` (Task 11).
- Produces: `/platform/leads` rendering `data-testid="lead-card"` per lead. Task 13 adds the table view to this same page.

- [ ] **Step 1: Write the lead card**

Create `src/components/platform/lead-card.tsx`:

```tsx
import Link from 'next/link'
import type { Lead } from '@/lib/leads/leads'
import { daysInStage } from '@/lib/leads/stages'
import { MoveStageForm } from './move-stage-form'

export function LeadCard({ lead }: { lead: Lead }) {
  const days = daysInStage(lead.stageChangedAt)
  return (
    <article className="card space-y-2" data-testid="lead-card">
      <div className="flex items-start justify-between gap-2">
        <Link href={`/platform/leads/${lead.id}`} className="font-medium text-blue-700 underline">
          {lead.schoolName}
        </Link>
        {lead.seenAt === null && (
          <span className="rounded-full bg-blue-600 px-2 py-0.5 text-xs text-white">New</span>
        )}
      </div>
      <p className="text-sm text-gray-700">{lead.contactName}</p>
      <p className="text-sm text-gray-600">
        {lead.city ?? 'City not given'}
        {lead.studentCount !== null && <> · {lead.studentCount} students</>}
      </p>
      <p className="text-xs text-gray-500">
        {days === 0 ? 'Moved today' : `${days} day${days === 1 ? '' : 's'} in this stage`}
      </p>
      <MoveStageForm leadId={lead.id} from={lead.stage} />
    </article>
  )
}
```

- [ ] **Step 2: Write the board**

Create `src/components/platform/pipeline-board.tsx`:

```tsx
import type { Lead } from '@/lib/leads/leads'
import { LEAD_STAGES, STAGE_LABELS } from '@/lib/leads/stages'
import { LeadCard } from './lead-card'

export function PipelineBoard({ leads }: { leads: Lead[] }) {
  return (
    // One horizontally scrolling row of columns: seven stages never fit a phone screen,
    // and scrolling beats collapsing a stage out of sight.
    <div className="-mx-4 overflow-x-auto px-4 pb-2">
      <div className="flex min-w-max gap-4">
        {LEAD_STAGES.map((stage) => {
          const column = leads.filter((l) => l.stage === stage)
          return (
            <section key={stage} className="w-72 shrink-0" aria-label={STAGE_LABELS[stage]}>
              <h2 className="mb-2 flex items-baseline justify-between text-sm font-semibold">
                {STAGE_LABELS[stage]}
                <span className="text-gray-500">{column.length}</span>
              </h2>
              <div className="space-y-3">
                {column.map((lead) => (
                  <LeadCard key={lead.id} lead={lead} />
                ))}
                {column.length === 0 && (
                  <p className="rounded-lg border border-dashed border-gray-300 p-3 text-sm text-gray-500">
                    Nothing here
                  </p>
                )}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
```

- [ ] **Step 3: Write the leads page**

Create `src/app/platform/leads/page.tsx`:

```tsx
import Link from 'next/link'
import { requireSuperAdmin } from '@/lib/auth/guards'
import { createClient } from '@/lib/supabase/server'
import { listLeads } from '@/lib/leads/leads'
import { parseLeadFilters } from '@/lib/leads/validation'
import { PipelineBoard } from '@/components/platform/pipeline-board'

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireSuperAdmin()
  const filters = parseLeadFilters(await searchParams)
  const leads = await listLeads(await createClient(), filters)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Pipeline</h1>
        <Link href="/platform/leads?view=table" className="btn-secondary">Table view</Link>
      </div>
      {leads.length === 0 ? (
        <p className="text-gray-600">No leads yet. They arrive from the form on the website.</p>
      ) : (
        <PipelineBoard leads={leads} />
      )}
    </div>
  )
}
```

- [ ] **Step 4: Typecheck, lint, and see it in the browser**

Run: `npx tsc --noEmit && npm run lint`
Expected: PASS.

Then run `npm run dev`, sign in as the super admin, and open `/platform/leads`. Expected: seven columns; any existing demo request appears in **New** with a blue "New" badge.

- [ ] **Step 5: Run the landing e2e spec, which now asserts on the board**

Run: `npx playwright test e2e/landing.spec.ts`
Expected: PASS — the spec updated in Task 10 finds the submitted lead as a card.

- [ ] **Step 6: Commit**

```bash
git add src/components/platform src/app/platform/leads/page.tsx
git commit -m "$(cat <<'EOF'
feat(leads): pipeline board with a move control on every card

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 13: Table view, filters and CSV export (SA-10 second half, SA-17)

**Files:**
- Create: `src/components/platform/lead-filters.tsx`, `src/components/platform/leads-table.tsx`, `src/app/platform/leads/export/route.ts`
- Modify: `src/app/platform/leads/page.tsx`

**Interfaces:**
- Consumes: `LeadFilters`, `parseLeadFilters` (Task 3); `listLeads` (Task 4); `leadsToCsv`, `csvFilename` (Task 7).
- Produces: `/platform/leads?view=table`; `/platform/leads/export?<same params>` returning `text/csv`.

The filters live entirely in `searchParams`, which is what makes SA-17 "follows the filters I've applied" true by construction: the export route parses the same query string with the same function.

- [ ] **Step 1: Write the filter bar**

Create `src/components/platform/lead-filters.tsx`:

```tsx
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
        <a href="/platform/leads?view=table" className="btn-secondary px-3 py-1.5 text-sm">Clear</a>
      </div>
    </form>
  )
}
```

- [ ] **Step 2: Write the table**

Create `src/components/platform/leads-table.tsx`:

```tsx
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
```

- [ ] **Step 3: Switch the page between the two views**

Replace the body of `src/app/platform/leads/page.tsx` (keeping its imports and adding the four new ones):

```tsx
import Link from 'next/link'
import { requireSuperAdmin } from '@/lib/auth/guards'
import { createClient } from '@/lib/supabase/server'
import { listLeads } from '@/lib/leads/leads'
import { parseLeadFilters } from '@/lib/leads/validation'
import { PipelineBoard } from '@/components/platform/pipeline-board'
import { LeadFiltersBar } from '@/components/platform/lead-filters'
import { LeadsTable } from '@/components/platform/leads-table'

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireSuperAdmin()
  const params = await searchParams
  const filters = parseLeadFilters(params)
  const leads = await listLeads(await createClient(), filters)

  // The export follows whatever the table is showing, so it carries the same query string.
  const query = new URLSearchParams(
    Object.entries(params).flatMap(([k, v]) => (typeof v === 'string' && v ? [[k, v] as [string, string]] : [])),
  ).toString()

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Pipeline</h1>
        <div className="flex flex-wrap gap-2">
          {filters.view === 'table' ? (
            <>
              <Link href="/platform/leads" className="btn-secondary">Board view</Link>
              <a href={`/platform/leads/export?${query}`} className="btn-secondary" data-testid="export-csv">
                Export CSV
              </a>
            </>
          ) : (
            <Link href="/platform/leads?view=table" className="btn-secondary">Table view</Link>
          )}
        </div>
      </div>

      {filters.view === 'table' && <LeadFiltersBar filters={filters} />}

      {leads.length === 0 ? (
        <p className="text-gray-600">
          {filters.view === 'table' && query
            ? 'No leads match these filters.'
            : 'No leads yet. They arrive from the form on the website.'}
        </p>
      ) : filters.view === 'table' ? (
        <LeadsTable leads={leads} />
      ) : (
        <PipelineBoard leads={leads} />
      )}
    </div>
  )
}
```

- [ ] **Step 4: Write the export route**

Create `src/app/platform/leads/export/route.ts`:

```ts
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
```

- [ ] **Step 5: Typecheck, lint, and try it**

Run: `npx tsc --noEmit && npm run lint`
Expected: PASS.

Then with `npm run dev`: open `/platform/leads?view=table`, apply a stage filter, click **Export CSV**. Expected: a `classboard-leads-<today>.csv` download holding only the filtered rows.

- [ ] **Step 6: Commit**

```bash
git add src/components/platform src/app/platform/leads
git commit -m "$(cat <<'EOF'
feat(leads): table view with filters, and a CSV export that follows them

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 14: Lead detail, timeline, notes and merging (SA-11, SA-12, SA-13, SA-15)

**Files:**
- Create: `src/components/platform/lead-timeline.tsx`, `src/components/platform/lead-forms.tsx`, `src/app/platform/leads/[id]/page.tsx`

**Interfaces:**
- Consumes: `leadById`, `markLeadSeen` (Task 4); `leadTimeline`, `LeadEvent` (Task 5); `findDuplicates` (Task 6); `addNoteAction`, `editLeadAction`, `setFollowUpAction`, `mergeLeadsAction`, `LeadFormState` (Task 11); `ContactButtons`, `StageBadge`, `MoveStageForm` (Task 11).
- Produces: `/platform/leads/[id]`. Opening it stamps `seen_at`, which is what clears the nav badge.

- [ ] **Step 1: Write the timeline component**

Create `src/components/platform/lead-timeline.tsx`:

```tsx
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
```

- [ ] **Step 2: Write the note, edit, follow-up and merge forms**

Create `src/components/platform/lead-forms.tsx`:

```tsx
'use client'
import { useActionState } from 'react'
import {
  addNoteAction, editLeadAction, mergeLeadsAction, setFollowUpAction, type LeadFormState,
} from '@/app/platform/leads/actions'
import { SubmitButton } from '@/components/submit-button'
import type { Lead } from '@/lib/leads/leads'
import type { DuplicateMatch } from '@/lib/leads/duplicates'

const initial: LeadFormState = { errors: {}, done: false }

export function NoteForm({ leadId }: { leadId: string }) {
  const [state, action] = useActionState(addNoteAction.bind(null, leadId), initial)
  return (
    <form action={action} className="space-y-2" data-testid="note-form">
      <label className="block">
        <span className="text-sm font-medium">Add a note</span>
        <textarea
          name="body"
          rows={3}
          className="input"
          placeholder="Called, principal wants a demo next week"
          // The key resets the box after a successful save without a controlled value.
          key={state.done ? 'saved' : 'editing'}
        />
      </label>
      {state.errors.body && <p className="field-error">{state.errors.body}</p>}
      <SubmitButton pendingText="Saving…" className="btn-secondary px-3 py-1.5 text-sm">Save note</SubmitButton>
    </form>
  )
}

export function FollowUpForm({ leadId, current }: { leadId: string; current: string | null }) {
  const [state, action] = useActionState(setFollowUpAction.bind(null, leadId), initial)
  return (
    <form action={action} className="flex flex-wrap items-end gap-2" data-testid="follow-up-form">
      <label className="block">
        <span className="text-sm font-medium">Next follow-up</span>
        <input type="date" name="date" defaultValue={current ?? ''} className="input" />
      </label>
      <SubmitButton pendingText="Saving…" className="btn-secondary px-3 py-1.5 text-sm">Save</SubmitButton>
      {state.errors.date && <p className="field-error">{state.errors.date}</p>}
    </form>
  )
}

export function EditLeadForm({ lead }: { lead: Lead }) {
  const [state, action] = useActionState(editLeadAction.bind(null, lead.id), initial)
  return (
    <details className="card">
      <summary className="cursor-pointer font-medium">Edit details</summary>
      <form action={action} className="mt-3 grid gap-3 sm:grid-cols-2" data-testid="edit-lead-form">
        {[
          ['schoolName', 'School name', lead.schoolName],
          ['contactName', 'Contact name', lead.contactName],
          ['email', 'Email', lead.email ?? ''],
          ['phone', 'Phone', lead.phone ?? ''],
          ['city', 'City', lead.city ?? ''],
        ].map(([name, label, value]) => (
          <label key={name} className="block">
            <span className="text-sm font-medium">{label}</span>
            <input name={name} defaultValue={value} className="input" />
            {state.errors[name] && <p className="field-error">{state.errors[name]}</p>}
          </label>
        ))}
        <label className="block">
          <span className="text-sm font-medium">Role</span>
          <select name="role" defaultValue={lead.role ?? ''} className="input">
            <option value="">Not given</option>
            <option value="principal">Principal</option>
            <option value="owner">Owner</option>
            <option value="admin">Administrator</option>
            <option value="other">Something else</option>
          </select>
        </label>
        <label className="block">
          <span className="text-sm font-medium">Students</span>
          <input
            name="studentCount"
            type="number"
            defaultValue={lead.studentCount ?? ''}
            className="input"
          />
          {state.errors.studentCount && <p className="field-error">{state.errors.studentCount}</p>}
        </label>
        <div className="sm:col-span-2">
          <SubmitButton pendingText="Saving…" className="btn-primary">Save changes</SubmitButton>
        </div>
      </form>
    </details>
  )
}

export function DuplicateBanner({ leadId, matches }: { leadId: string; matches: DuplicateMatch[] }) {
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-4" data-testid="duplicate-banner">
      <p className="font-medium text-amber-900">Possible duplicate</p>
      <ul className="mt-2 space-y-2 text-sm">
        {matches.map((match) => (
          <li key={`${match.kind}-${match.id}`} className="flex flex-wrap items-center gap-2">
            <a
              href={match.kind === 'lead' ? `/platform/leads/${match.id}` : `/platform/schools/${match.id}`}
              className="text-blue-700 underline"
            >
              {match.name}
            </a>
            <span className="text-gray-600">({match.kind === 'lead' ? 'lead' : 'existing school'})</span>
            {match.kind === 'lead' && <MergeButton winnerId={leadId} loserId={match.id} />}
          </li>
        ))}
      </ul>
    </div>
  )
}

function MergeButton({ winnerId, loserId }: { winnerId: string; loserId: string }) {
  const [state, action] = useActionState(mergeLeadsAction.bind(null, winnerId, loserId), initial)
  return (
    <form action={action}>
      <SubmitButton pendingText="Merging…" className="btn-secondary px-2 py-1 text-xs">
        Merge into this lead
      </SubmitButton>
      {state.errors.merge && <p className="field-error">{state.errors.merge}</p>}
    </form>
  )
}
```

- [ ] **Step 3: Write the lead page**

Create `src/app/platform/leads/[id]/page.tsx`:

```tsx
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { requireSuperAdmin } from '@/lib/auth/guards'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { leadById, markLeadSeen } from '@/lib/leads/leads'
import { leadTimeline } from '@/lib/leads/events'
import { findDuplicates } from '@/lib/leads/duplicates'
import { isOpenStage, LOST_REASON_LABELS } from '@/lib/leads/stages'
import { StageBadge } from '@/components/platform/stage-badge'
import { ContactButtons } from '@/components/platform/contact-buttons'
import { MoveStageForm } from '@/components/platform/move-stage-form'
import { LeadTimeline } from '@/components/platform/lead-timeline'
import { DuplicateBanner, EditLeadForm, FollowUpForm, NoteForm } from '@/components/platform/lead-forms'

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSuperAdmin()
  const { id } = await params
  if (!z.uuid().safeParse(id).success) notFound()

  const supabase = await createClient()
  const lead = await leadById(supabase, id)
  if (!lead) notFound()

  // Opening the lead is what "someone has looked at it" means; this clears the nav badge.
  await markLeadSeen(createAdminClient(), id)

  const [events, duplicates] = await Promise.all([
    leadTimeline(supabase, id),
    findDuplicates(supabase, lead),
  ])

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Link href="/platform/leads" className="text-sm text-blue-700 underline">← Pipeline</Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold">{lead.schoolName}</h1>
          <StageBadge stage={lead.stage} />
        </div>
        <p className="text-sm text-gray-600">
          {lead.contactName}
          {lead.role && <> · {lead.role}</>}
          {lead.city && <> · {lead.city}</>}
          {lead.studentCount !== null && <> · about {lead.studentCount} students</>}
        </p>
      </div>

      {duplicates.length > 0 && <DuplicateBanner leadId={lead.id} matches={duplicates} />}

      {lead.schoolId && (
        <p className="rounded-lg border border-green-300 bg-green-50 p-3 text-sm" data-testid="lead-school-link">
          This lead became a school —{' '}
          <Link href={`/platform/schools/${lead.schoolId}`} className="text-blue-700 underline">
            open it
          </Link>
          .
        </p>
      )}

      <ContactButtons lead={lead} />

      <section className="grid gap-4 sm:grid-cols-2">
        <div className="card space-y-2">
          <h2 className="font-semibold">Move this lead</h2>
          <MoveStageForm leadId={lead.id} from={lead.stage} />
          {lead.stage === 'lost' && lead.lostReason && (
            <p className="text-sm text-gray-600">
              Lost: {LOST_REASON_LABELS[lead.lostReason]}
              {lead.lostNote && <> — {lead.lostNote}</>}
            </p>
          )}
          {lead.demoAt && (
            <p className="text-sm text-gray-600">
              Demo: {new Date(lead.demoAt).toLocaleString('en-GB')}
            </p>
          )}
        </div>
        <div className="card">
          {/* SA-12: only a lead still in play can be chased. */}
          {isOpenStage(lead.stage) ? (
            <FollowUpForm leadId={lead.id} current={lead.nextFollowUpAt} />
          ) : (
            <p className="text-sm text-gray-600">This lead is closed, so there is nothing to follow up.</p>
          )}
        </div>
      </section>

      {lead.message && (
        <section className="card">
          <h2 className="font-semibold">What they wrote</h2>
          <p className="mt-1 max-w-prose whitespace-pre-line text-sm text-gray-700">{lead.message}</p>
        </section>
      )}

      <EditLeadForm lead={lead} />

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">History</h2>
        <NoteForm leadId={lead.id} />
        <LeadTimeline events={events} />
      </section>
    </div>
  )
}
```

- [ ] **Step 4: Typecheck, lint and walk it through**

Run: `npx tsc --noEmit && npm run lint`
Expected: PASS.

With `npm run dev`: open a lead from the board. Expected: the badge in the nav drops by one after the first open; a note appears at the top of the history; moving to **Lost** demands a reason; moving to **Demo scheduled** demands a date.

- [ ] **Step 5: Commit**

```bash
git add src/components/platform src/app/platform/leads
git commit -m "$(cat <<'EOF'
feat(leads): lead page with timeline, notes, edits, follow-ups and merging

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 15: The dashboard (SA-09 badge, SA-12 due list, SA-16 numbers)

**Files:**
- Create: `src/components/platform/stat-tiles.tsx`
- Modify: `src/app/platform/page.tsx`

**Interfaces:**
- Consumes: `listLeads`, `dueFollowUps`, `unseenLeadCount` (Task 4); `summarise` (Task 8); `parseLeadFilters` (Task 3); `STAGE_LABELS`, `LOST_REASON_LABELS` (Task 2).
- Produces: `/platform` showing the unseen badge, the Due-today list and the pipeline numbers, all honouring `?from=&to=`.

- [ ] **Step 1: Write the stat tiles**

Create `src/components/platform/stat-tiles.tsx`:

```tsx
export function StatTiles({ stats }: { stats: { label: string; value: string | number }[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="stat-tiles">
      {stats.map((stat) => (
        <div key={stat.label} className="card text-center">
          <div className="text-2xl font-semibold">{stat.value}</div>
          <div className="text-sm text-gray-600">{stat.label}</div>
        </div>
      ))}
    </div>
  )
}
```

- [ ] **Step 2: Write the dashboard**

Replace `src/app/platform/page.tsx`:

```tsx
import Link from 'next/link'
import { requireSuperAdmin } from '@/lib/auth/guards'
import { createClient } from '@/lib/supabase/server'
import { dueFollowUps, listLeads, unseenLeadCount } from '@/lib/leads/leads'
import { parseLeadFilters } from '@/lib/leads/validation'
import { summarise } from '@/lib/leads/summary'
import { LEAD_STAGES, LOST_REASON_LABELS, STAGE_LABELS } from '@/lib/leads/stages'
import { StatTiles } from '@/components/platform/stat-tiles'

export default async function PlatformDashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const ctx = await requireSuperAdmin()
  const params = await searchParams
  const filters = parseLeadFilters(params)
  const supabase = await createClient()
  const today = new Date().toISOString().slice(0, 10)

  const [leads, due, unseen] = await Promise.all([
    listLeads(supabase, filters),
    dueFollowUps(supabase, today),
    unseenLeadCount(supabase),
  ])
  const stats = summarise(leads, new Date())

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Welcome back, {ctx.fullName}</h1>
        <Link href="/platform/leads" className="btn-primary">Open the pipeline</Link>
      </div>

      {unseen > 0 && (
        <p className="rounded-lg border border-blue-300 bg-blue-50 p-3" data-testid="unseen-leads">
          <Link href="/platform/leads" className="font-medium text-blue-800 underline">
            {unseen} new {unseen === 1 ? 'lead' : 'leads'} nobody has opened yet
          </Link>
        </p>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Due today</h2>
        {due.length === 0 ? (
          <p className="text-gray-600">Nothing to chase today.</p>
        ) : (
          <ul className="space-y-2" data-testid="due-today">
            {due.map((lead) => (
              <li key={lead.id} className="card flex flex-wrap items-center justify-between gap-3">
                <Link href={`/platform/leads/${lead.id}`} className="font-medium text-blue-700 underline">
                  {lead.schoolName}
                </Link>
                <span className={lead.nextFollowUpAt! < today ? 'text-sm text-red-700' : 'text-sm text-gray-600'}>
                  {lead.nextFollowUpAt! < today ? `Overdue since ${lead.nextFollowUpAt}` : 'Due today'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Pipeline</h2>
          {/* SA-16: the same date range the table view uses, so the two never disagree. */}
          <form className="flex flex-wrap items-end gap-2">
            <label className="block">
              <span className="text-xs text-gray-600">From</span>
              <input type="date" name="from" defaultValue={filters.from ?? ''} className="input mt-0" />
            </label>
            <label className="block">
              <span className="text-xs text-gray-600">To</span>
              <input type="date" name="to" defaultValue={filters.to ?? ''} className="input mt-0" />
            </label>
            <button type="submit" className="btn-secondary px-3 py-1.5 text-sm">Apply</button>
          </form>
        </div>

        <StatTiles
          stats={[
            { label: 'New this week', value: stats.newThisWeek },
            { label: 'New this month', value: stats.newThisMonth },
            { label: 'Win rate', value: stats.winRate === null ? '—' : `${Math.round(stats.winRate * 100)}%` },
            { label: 'Open leads', value: leads.filter((l) => l.stage !== 'won' && l.stage !== 'lost').length },
          ]}
        />

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="card">
            <h3 className="font-medium">By stage</h3>
            <ul className="mt-2 space-y-1 text-sm">
              {LEAD_STAGES.map((stage) => (
                <li key={stage} className="flex justify-between">
                  <span className="text-gray-600">{STAGE_LABELS[stage]}</span>
                  <span>{stats.byStage[stage]}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="card">
            <h3 className="font-medium">By form</h3>
            <ul className="mt-2 space-y-1 text-sm">
              <li className="flex justify-between"><span className="text-gray-600">Request a demo</span><span>{stats.bySource.demo}</span></li>
              <li className="flex justify-between"><span className="text-gray-600">Contact us</span><span>{stats.bySource.contact}</span></li>
            </ul>
          </div>
          <div className="card">
            <h3 className="font-medium">Why we lose</h3>
            {stats.topLostReasons.length === 0 ? (
              <p className="mt-2 text-sm text-gray-600">Nothing lost yet.</p>
            ) : (
              <ul className="mt-2 space-y-1 text-sm">
                {stats.topLostReasons.map(({ reason, count }) => (
                  <li key={reason} className="flex justify-between">
                    <span className="text-gray-600">{LOST_REASON_LABELS[reason]}</span>
                    <span>{count}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}
```

- [ ] **Step 3: Typecheck, lint and look at it**

Run: `npx tsc --noEmit && npm run lint`
Expected: PASS.

With `npm run dev`: `/platform` shows the unseen banner, an empty Due-today, and the numbers. Set a follow-up on a lead for yesterday and reload: it appears under Due today, marked overdue in red.

- [ ] **Step 4: Commit**

```bash
git add src/components/platform/stat-tiles.tsx src/app/platform/page.tsx
git commit -m "$(cat <<'EOF'
feat(platform): dashboard with unseen leads, due follow-ups and pipeline numbers

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 16: Won lead becomes a school (SA-14)

**Files:**
- Modify: `src/app/platform/schools/new/page.tsx`, `src/app/platform/schools/new/form.tsx`, `src/app/platform/schools/new/actions.ts`, `src/lib/platform/schools.ts`
- Test: `tests/db/lead-to-school.test.ts`

**Interfaces:**
- Consumes: `leadById` (Task 4); `createSchoolWithAdmin` (existing).
- Produces: `createSchoolWithAdmin(admin, input, accountDomain, leadId?)` — one new optional argument that links the lead on success. `/platform/schools/new?lead=<id>` renders prefilled.

- [ ] **Step 1: Write the failing test**

Create `tests/db/lead-to-school.test.ts`:

```ts
import { afterAll, describe, expect, it } from 'vitest'
import { adminClient, cleanupTestData, TEST_PREFIX } from './helpers'
import { randomUUID } from 'node:crypto'
import { createLead, leadById } from '@/lib/leads/leads'
import { createSchoolWithAdmin } from '@/lib/platform/schools'

const admin = adminClient()

afterAll(async () => {
  await admin.from('leads').delete().like('school_name', `${TEST_PREFIX}%`)
  await cleanupTestData()
})

const school = (slug: string) => ({
  name: `${TEST_PREFIX}Won School`, slug, city: 'Lahore', contactName: 'Hina Khan',
  contactPhone: '0300 1234567', timeZone: 'Asia/Karachi',
  admin: { fullName: 'Hina Khan', email: null, phone: '0300 1234567' },
})

describe('createSchoolWithAdmin with a lead', () => {
  it('links the lead to the school it became', async () => {
    const leadId = await createLead(
      admin,
      {
        schoolName: `${TEST_PREFIX}Won School`, contactName: 'Hina Khan', email: null,
        phone: '0300 1234567', city: 'Lahore', message: null, role: 'principal', studentCount: 600,
      },
      null,
    )
    const slug = `${TEST_PREFIX}${randomUUID().slice(0, 8)}`
    const { schoolId } = await createSchoolWithAdmin(admin, school(slug), 'accounts.example.com', leadId)

    expect((await leadById(admin, leadId))!.schoolId).toBe(schoolId)
  })

  it('still creates a school when no lead is given', async () => {
    const slug = `${TEST_PREFIX}${randomUUID().slice(0, 8)}`
    const { schoolId } = await createSchoolWithAdmin(admin, school(slug), 'accounts.example.com')
    expect(schoolId).toBeTruthy()
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npm run test:db -- lead-to-school`
Expected: FAIL — `createSchoolWithAdmin` takes three arguments.

- [ ] **Step 3: Link the lead on creation**

In `src/lib/platform/schools.ts`, change the signature and the success path of `createSchoolWithAdmin`:

```ts
export async function createSchoolWithAdmin(
  admin: SupabaseClient,
  input: NewSchoolInput,
  accountDomain: string,
  leadId?: string,
): Promise<{ schoolId: string; credentials: MemberResult }> {
```

and, immediately before `return { schoolId: school.id, credentials }`:

```ts
    // SA-14: the lead and the school each link to the other from here on.
    if (leadId) {
      const { error: lErr } = await admin
        .from('leads')
        .update({ school_id: school.id })
        .eq('id', leadId)
      if (lErr) throw lErr
    }
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm run test:db -- lead-to-school`
Expected: PASS.

- [ ] **Step 5: Carry the lead id through the form**

In `src/app/platform/schools/new/actions.ts`, add `leadId` to the action:

```ts
export async function createSchoolAction(
  leadId: string | null,
  _prev: NewSchoolState,
  formData: FormData,
): Promise<NewSchoolState> {
```

and pass it through:

```ts
    const { schoolId, credentials } = await createSchoolWithAdmin(
      createAdminClient(),
      parsed.data,
      serverEnv().accountEmailDomain,
      leadId ?? undefined,
    )
    revalidatePath('/platform')
    revalidatePath('/platform/schools')
    if (leadId) revalidatePath(`/platform/leads/${leadId}`)
```

- [ ] **Step 6: Prefill the page from the lead**

Replace `src/app/platform/schools/new/page.tsx`:

```tsx
import Link from 'next/link'
import { z } from 'zod'
import { requireSuperAdmin } from '@/lib/auth/guards'
import { createClient } from '@/lib/supabase/server'
import { leadById } from '@/lib/leads/leads'
import { NewSchoolForm } from './form'

export default async function NewSchoolPage({
  searchParams,
}: {
  searchParams: Promise<{ lead?: string }>
}) {
  await requireSuperAdmin()
  const { lead: leadParam } = await searchParams
  // Computed on the server so the client renders the same list (no hydration mismatch)
  const timeZones = Intl.supportedValuesOf('timeZone')

  const leadId = leadParam && z.uuid().safeParse(leadParam).success ? leadParam : null
  const lead = leadId ? await leadById(await createClient(), leadId) : null

  // Already converted: sending them to the school beats creating a second one.
  if (lead?.schoolId) {
    return (
      <div className="max-w-xl space-y-3">
        <h1 className="text-2xl font-semibold">Already a school</h1>
        <p className="text-gray-700">“{lead.schoolName}” has already been created on ClassBoard.</p>
        <Link href={`/platform/schools/${lead.schoolId}`} className="btn-primary">Open the school</Link>
      </div>
    )
  }

  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-2xl font-semibold">New school</h1>
      {lead && (
        <p className="rounded-lg border border-green-300 bg-green-50 p-3 text-sm">
          Filled in from the lead for <strong>{lead.schoolName}</strong>. Check every field before creating.
        </p>
      )}
      <NewSchoolForm
        timeZones={timeZones}
        leadId={lead?.id ?? null}
        prefill={
          lead
            ? {
                name: lead.schoolName,
                city: lead.city ?? '',
                contactName: lead.contactName,
                contactPhone: lead.phone ?? '',
                adminFullName: lead.contactName,
                adminEmail: lead.email ?? '',
                adminPhone: lead.phone ?? '',
              }
            : {}
        }
      />
    </div>
  )
}
```

- [ ] **Step 7: Accept the prefill in the form**

In `src/app/platform/schools/new/form.tsx`:

- change the signature to

```tsx
export function NewSchoolForm({
  timeZones,
  leadId = null,
  prefill = {},
}: {
  timeZones: string[]
  leadId?: string | null
  prefill?: Record<string, string>
}) {
  const [state, action] = useActionState(createSchoolAction.bind(null, leadId), initial)
  const v = { ...prefill, ...state.values }
  const [slug, setSlug] = useState(v.slug ?? slugify(v.name ?? ''))
  const [slugEdited, setSlugEdited] = useState(Boolean(v.slug))
```

- delete the later `const v = state.values` line (it is now defined above), and leave `const e = state.errors` where it is.

- [ ] **Step 8: Typecheck, lint and walk the whole path**

Run: `npx tsc --noEmit && npm run lint && npm test && npm run test:db`
Expected: PASS.

With `npm run dev`: move a lead to **Won**, click **Create school**, and check the form arrives filled in; create it; then reopen the lead — it shows the green "This lead became a school" link, and revisiting `/platform/schools/new?lead=<id>` offers the school instead of a second form.

- [ ] **Step 9: Commit**

```bash
git add src/lib/platform/schools.ts src/app/platform/schools/new tests/db/lead-to-school.test.ts
git commit -m "$(cat <<'EOF'
feat(leads): turn a won lead into a school, prefilled and cross-linked

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 17: End-to-end journey and final verification

**Files:**
- Create: `e2e/leads.spec.ts`
- Modify: `README.md`

**Interfaces:**
- Consumes: everything above.
- Produces: no new code — this task proves the whole story works and records what shipped.

- [ ] **Step 1: Write the end-to-end journey**

Create `e2e/leads.spec.ts`:

```ts
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { adminClient, TEST_PREFIX } from '../tests/db/helpers'
import { login, superAdmin } from './login'

const schoolName = () => `${TEST_PREFIX}Pipeline ${randomUUID().slice(0, 6)}`

test.afterAll(async () => {
  await adminClient().from('leads').delete().like('school_name', `${TEST_PREFIX}%`)
})

test('a lead travels from the website to a school', async ({ page }) => {
  const name = schoolName()

  await page.goto('/')
  await page.getByLabel('School name', { exact: true }).fill(name)
  await page.getByLabel('Your name').fill('Hina Khan')
  await page.getByLabel('Phone', { exact: true }).fill('0300 1234567')
  await page.getByLabel('City').fill('Lahore')
  await page.getByLabel('Roughly how many students').fill('600')
  await page.getByRole('button', { name: 'Request a demo' }).click()
  await expect(page.getByTestId('demo-sent')).toContainText(name)

  const boss = superAdmin()
  await login(page, boss.email, boss.password)
  await expect(page.getByTestId('unseen-leads')).toBeVisible()

  await page.getByRole('link', { name: /^Leads/ }).click()
  const card = page.getByTestId('lead-card').filter({ hasText: name })
  await expect(card).toContainText('Hina Khan')
  await expect(card).toContainText('600 students')

  await card.getByRole('link', { name }).click()
  await page.getByPlaceholder('Called, principal wants a demo next week').fill('Called, wants a demo')
  await page.getByRole('button', { name: 'Save note' }).click()
  await expect(page.getByTestId('lead-timeline')).toContainText('Called, wants a demo')

  // Scheduling a demo asks for a date before it will move (SA-12)
  await page.getByLabel('Move to stage').selectOption('demo_scheduled')
  await page.getByLabel('Demo date and time').fill('2026-10-01T10:30')
  await page.getByRole('button', { name: 'Move' }).click()
  await expect(page.getByTestId('lead-timeline')).toContainText('Demo scheduled')

  // Winning it offers to create the school, prefilled (SA-14)
  await page.getByLabel('Move to stage').selectOption('won')
  await page.getByRole('button', { name: 'Move' }).click()
  await page.getByRole('link', { name: 'Create school' }).click()

  await expect(page.getByLabel('School name')).toHaveValue(name)
  await expect(page.getByLabel('City')).toHaveValue('Lahore')
  const slug = `${TEST_PREFIX}${randomUUID().slice(0, 8)}`
  await page.getByLabel('School address (used in usernames)').fill(slug)
  await page.getByLabel('Time zone').selectOption('Asia/Karachi')
  await page.getByRole('button', { name: 'Create school' }).click()
  await expect(page.getByTestId('credentials-card')).toBeVisible()

  await page.getByRole('link', { name: /^Leads/ }).click()
  await page.getByRole('link', { name }).click()
  await expect(page.getByTestId('lead-school-link')).toBeVisible()
})

test('a lost lead needs a reason and can be reopened', async ({ page }) => {
  const name = schoolName()
  await adminClient()
    .from('leads')
    .insert({ school_name: name, contact_name: 'Ali Raza', phone: '0300 7654321' })

  const boss = superAdmin()
  await login(page, boss.email, boss.password)
  await page.goto('/platform/leads?view=table')
  await page.getByRole('link', { name }).click()

  await page.getByLabel('Move to stage').selectOption('lost')
  await page.getByLabel('Why was it lost?').selectOption('price')
  await page.getByRole('button', { name: 'Move' }).click()
  await expect(page.getByText('Lost: Price')).toBeVisible()

  await page.getByLabel('Move to stage').selectOption('contacted')
  await page.getByRole('button', { name: 'Move' }).click()
  await expect(page.getByText('Lost: Price')).toHaveCount(0)
})

test('the table filters and the export follows them', async ({ page }) => {
  const boss = superAdmin()
  await login(page, boss.email, boss.password)
  await page.goto('/platform/leads?view=table')

  await page.getByLabel('Stage').selectOption('won')
  await page.getByRole('button', { name: 'Apply' }).click()
  await expect(page).toHaveURL(/stage=won/)

  const download = page.waitForEvent('download')
  await page.getByTestId('export-csv').click()
  expect((await download).suggestedFilename()).toMatch(/^classboard-leads-\d{4}-\d{2}-\d{2}\.csv$/)
})
```

- [ ] **Step 2: Run the full e2e suite**

Run: `npm run test:e2e`
Expected: PASS, every spec — `leads`, `landing`, `platform`, `school-admin`, `classes`.

- [ ] **Step 3: Run every check, together**

Run: `npx tsc --noEmit && npm run lint && npm test && npm run test:db && npm run test:e2e`
Expected: all PASS. Do not proceed past this step with a failure; fix it or report it.

- [ ] **Step 4: Record what shipped and what did not**

Add to `README.md`, under the existing feature notes:

```markdown
### Super admin leads pipeline

Leads from the website form land in `leads` and move through
New → Contacted → Demo scheduled → Demo done → Proposal sent → Won / Lost.
`/platform` shows unseen leads, follow-ups due today and the pipeline numbers;
`/platform/leads` is the board and table; a won lead becomes a school in one step.

Not built yet:
- **SA-09 email.** The app sends no mail. `src/lib/leads/notify.ts` is the seam;
  the in-app badge is the half that works today.
- **The "Contact us" form.** `leads.source` exists and the pipeline handles it;
  only the landing page form is missing.
- **SA-04 and the SA-05 gap.** Acting inside a school, the audit log that needs,
  and resetting non-admin passwords from `/platform`.
```

- [ ] **Step 5: Commit**

```bash
git add e2e/leads.spec.ts README.md
git commit -m "$(cat <<'EOF'
test(leads): end-to-end journey from website form to created school

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
EOF
)"
```

---

## Plan self-review

**Spec coverage** — every section of the design maps to a task:

| Spec | Task |
|---|---|
| §4.1 `leads` schema, §4.2 `lead_events`, §4.3 RLS | 1 |
| §5 routes and nav shell | 10 |
| §6 `moveLeadStage` chokepoint | 4 (function), 5 (tests), 11 (action + form) |
| §6 SA-14 won → school | 16 |
| §7 SA-08 role, student count, throttle | 3, 9 |
| §7 SA-09 badge + notify seam | 4 (seam), 10 (badge), 15 (dashboard) |
| §7 SA-10 board + table + filters | 12, 13 |
| §7 SA-11 detail, timeline, notes, edit, contact | 5, 11, 14 |
| §7 SA-12 follow-ups + Due today | 4, 14, 15 |
| §7 SA-13 lost reasons + reopen | 1, 3, 4, 11 |
| §7 SA-15 duplicates + merge | 6, 14 |
| §7 SA-16 summary numbers | 8, 15 |
| §7 SA-17 CSV + escaping | 7, 13 |
| §8 deletions of the replaced code | 9, 10 |
| §9 unit / DB / e2e layers | throughout, 17 |

**Type consistency** — checked across tasks: `Lead` (Task 4) is the single row type used by Tasks 6, 7, 8, 12, 13, 14, 15, 16. `LeadFilters` (Task 3) is built by `parseLeadFilters` and consumed unchanged by `listLeads` (Task 4), the table (13), the export route (13) and the dashboard (15). `MoveInput` (Task 3) is what `moveLeadStage` (Task 4) and `moveStageAction` (Task 11) both take. `LeadFormState` and `MoveState` (Task 11) are the only two form-state shapes in the lead UI.

**Known ordering note:** `moveLeadStage` is written in Task 4 but its tests live in Task 5, because they read the timeline that Task 5 creates. Task 4 is therefore the one task whose deliverable is partly proven by the next task — run Task 5 immediately after it.

**No placeholders:** every step above carries the actual file content, command and expected result.
