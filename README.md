# ClassBoard

ClassBoard is a multi-school digital diary. A platform super admin creates schools and their admins; each school's staff, students and guardians sign in with an email or a generated username (like `ali.7b@cityschool`) and only ever see their own school's data, enforced by Postgres row-level security.

**Stack:** Next.js 16 (App Router, server actions), React 19, Supabase (Postgres, Auth, RLS) via `@supabase/ssr`, Tailwind CSS 4, Zod, Vitest and Playwright.

## Setup checklist

1. Create a **development** Supabase project.
2. In Authentication settings:
   - turn off "Allow new users to sign up";
   - turn off "Confirm email";
   - turn on "Secure password change";
   - set Site URL to the app URL;
   - for dev, raise the sign-in rate limit to at least 300 per 5 minutes.
3. Create `.env.local` and `.env.test` from `.env.example` (never commit them).
4. Link the project and apply migrations:
   ```bash
   npx supabase login
   npx supabase link --project-ref <ref>
   npx supabase db push
   ```
5. Create the first super admin:
   ```bash
   npx tsx scripts/create-super-admin.ts "Name" email password
   ```
6. Run the tests:
   ```bash
   npm test          # unit
   npm run test:db   # database / RLS (uses .env.test)
   npm run test:e2e  # Playwright
   ```
   DB and E2E tests create and delete real data — only ever point them at a dev project.

Then `npm run dev` and open http://localhost:3000.

## Conventions

- Migrations in `supabase/migrations` are append-only once pushed: add a new migration instead of editing a pushed one.
- Never link to `/logout` with `next/link` — prefetching would sign users out. Use a plain `<a>` or a form.
- The landing page at `/` and `/login` are the only pages a signed-out visitor can reach; the list lives in
  `src/lib/supabase/proxy.ts`. Everything else redirects to `/login`.
- A `'use server'` module may only export async functions. Form state types and their initial values belong in
  a plain module (see `src/lib/marketing/form-state.ts`), not next to the action.
- Marketing pages use the ink-and-paper palette defined in `src/app/globals.css`; the app itself stays light.

## Features

### Super admin leads pipeline

Leads from the website form land in `leads` and move through
New → Contacted → Demo scheduled → Demo done → Proposal sent → Won / Lost.
`/platform` shows unseen leads, follow-ups due today and the pipeline numbers;
`/platform/leads` is the board and table; a won lead becomes a school in one step.

Every stage change goes through `move_lead_stage()` in the database, which writes the
stage and its timeline event in one transaction and timestamps it from the database
clock — an app server whose clock drifts would otherwise stamp a move as happening
before the lead existed, and SA-10 counts days in stage from that column.

Not built yet:
- **SA-09 email.** The app sends no mail. `src/lib/leads/notify.ts` is the seam;
  the in-app badge is the half that works today.
- **The "Contact us" form.** `leads.source` exists and the pipeline handles it;
  only the landing page form is missing.
- **SA-04 and the SA-05 gap.** Acting inside a school, the audit log that needs,
  and resetting non-admin passwords from `/platform`.
- **SA-01's 404.** `/platform` redirects a non-super-admin to their own home rather
  than returning a 404, which would confirm nothing about what exists.
