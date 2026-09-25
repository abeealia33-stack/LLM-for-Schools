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
