-- Demo requests from the public landing page.
-- Visitors are anonymous, so there is no insert policy at all: the only write path is the
-- server action, which validates the form and writes with the secret key.
create table public.demo_requests (
  id uuid primary key default gen_random_uuid(),
  school_name text not null check (length(btrim(school_name)) between 1 and 120),
  contact_name text not null check (length(btrim(contact_name)) between 1 and 120),
  email text check (email is null or length(email) <= 254),
  phone text check (phone is null or length(phone) <= 30),
  city text check (city is null or length(city) <= 80),
  message text check (message is null or length(message) <= 1000),
  status text not null default 'new' check (status in ('new', 'contacted')),
  created_at timestamptz not null default now(),
  constraint demo_requests_reply_to check (email is not null or phone is not null)
);
create index demo_requests_new_idx on public.demo_requests (created_at desc) where status = 'new';

alter table public.demo_requests enable row level security;

revoke all on table public.demo_requests from anon, authenticated;
grant select on table public.demo_requests to authenticated;
grant all on table public.demo_requests to service_role;

-- Only the platform super admin reads leads; schools never see them.
create policy demo_requests_select_super_admin on public.demo_requests
  for select to authenticated
  using (public.is_super_admin());
