# ClassBoard — Remaining Work Roadmap

> **For agentic workers:** this is a **plan of plans**, not an executable plan. It decomposes
> everything still unbuilt into nine subsystem plans and fixes their order and interfaces.
> Each numbered plan below gets its own bite-sized TDD plan written with
> `superpowers:writing-plans` before any of its code is touched. Do not execute from this file.

**Goal:** Take ClassBoard from "auth, school admin workspace, classes and students" to the full
product described in `classboard-requirements.md` — 32 unstarted stories and 12 partial ones.

**Architecture:** Every plan below adds tables behind row-level security first, then a pure
`src/lib/<domain>/` layer taking a `SupabaseClient` as its first argument, then server actions
that guard with a `require*` helper, then the pages. This is the shape Plans 1–4 already use and
none of the plans below deviate from it.

**Specs:**

- `classboard-requirements.md` — story IDs and acceptance criteria (the source of truth for scope)
- `docs/superpowers/specs/2026-09-13-school-diary-design.md` — data model, RLS matrix, notifications
- `docs/superpowers/specs/2026-09-22-super-admin-leads-pipeline-design.md` — Plan 4 only

## Global Constraints

These carry into every plan below and must be copied verbatim into each one's own constraints block.

- **Read the bundled Next.js docs before writing code.** `AGENTS.md` requires it:
  `node_modules/next/dist/docs/`. This is Next 16.3.5, not stock Next from training data.
- **`cacheComponents` is OFF** (see `next.config.ts`). `params` and `searchParams` are still
  `Promise`s and must be awaited.
- **Migrations are append-only once pushed.** Add a new migration; never edit a pushed one.
- **Server-side libs** live in `src/lib/**`, start with `import 'server-only'`, and take a
  `SupabaseClient` as their first argument. They never import `next/headers` or server actions.
- **Reads** use `createClient()` (caller's session, RLS-enforced). **Writes** use
  `createAdminClient()` (service role). Every server action's first statement is a `require*` guard.
- **Errors the user can cause** are typed error classes returned as form state, not thrown.
  Follow `LastAdminError` in `src/lib/platform/schools.ts`.
- **Every new table** carries `school_id` and gets RLS enabled in the same migration that creates
  it. A table without a select policy is a bug, not a default-deny convenience.
- **CSV exports must escape formula injection** — a leading `=`, `+`, `-` or `@` gets a `'` prefix.
- **Never link to `/logout` with `next/link`** — prefetching would sign users out.
- **Commands:** `npm test`, `npm run test:db`, `npm run test:e2e`, `npm run typecheck`, `npm run lint`.
- **Commit messages** end with `Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>`.

---

## Where the code actually is

| Area | State |
|---|---|
| Plans 1–3 | Shipped: auth, RLS core, super admin, school admin workspace, classes, subject teachers, students |
| Plan 4 (leads) | **Mid-execution.** Tasks 1–4 and 7 committed on `feat/leads-pipeline`; tasks 5, 6, 8–17 remain |
| `/diary` | A 12-line placeholder: school name, the word "Diary", a log-out link |
| Everything else | Not started |

**59 stories total: 15 done, 12 partial, 32 not started.**

`src/lib/leads/` currently has **zero callers** in `src/app` or `src/components`, and
`src/lib/marketing/demo-requests.ts` still queries the pre-rename `demo_requests` table. Both are
expected mid-plan states that Plan 4's Tasks 9 and 10 resolve. Until they land, applying
`20260922000001_leads_pipeline.sql` breaks the landing form and `/platform` at runtime.

---

## The sequence

Order follows `classboard-requirements.md` § Roadmap, with two deviations, both noted in place.

| # | Plan | Stories | Depends on | Spec |
|---|---|---|---|---|
| 4 | Leads pipeline (finish) | SA-08 → SA-17 | — | Written |
| 5 | The diary | TE-04 → TE-07, ST-02, ST-03, GU-02, GU-04, AD-10 | 4 | Written, **needs an addendum** |
| 6 | Announcements | AN-01 → AN-10 | 5 | **Not written** |
| 7 | Roles, permissions, audit log | RP-01 → RP-04, SA-04, SA-05 | 5, 6 | **Not written** |
| 8 | Consents | — (new story IDs needed) | 5 | Written (diary spec § 7) |
| 9 | Pilot readiness and PWA | GU-01, GU-03 | 5 | Partial (diary spec § 8, § 9) |
| 10 | Notifications | AN-05, FE-04, GU-04 replies | 9 | Written (diary spec § 8) |
| 11 | Fee status | FE-01 → FE-04 | 7, 10 | **Not written** |
| 12 | Bulk admin tooling | AD-06, AD-08, TE-03 (CSV half) | 5 | **Not written** |

**Deviation 1:** the requirements roadmap puts the diary first. Plan 4 goes first anyway because
it is half-committed on the current branch — leaving it mid-flight means `main` cannot take the
leads migration without breaking two live pages.

**Deviation 2:** the requirements roadmap puts roles and permissions third, before consents. Kept,
because every later plan's RLS policies reference the permission model; adding it after Plan 11
would mean rewriting policies in four plans.

---

## Plan 4 — Leads pipeline (finish)

**Plan file:** `docs/superpowers/plans/2026-09-22-plan-4-super-admin-leads-pipeline.md` — already
written in full. Nothing new to plan; resume at Task 5.

**Remaining tasks:** 5 (timeline and notes), 6 (duplicates and merging), 8 (summary numbers),
9 (landing form captures a lead), 10 (platform nav shell and route moves), 11 (shared lead UI),
12 (board), 13 (table, filters, CSV), 14 (detail, timeline, notes, merge), 15 (dashboard),
16 (won lead becomes a school), 17 (end-to-end journey).

**Why Tasks 5 and 6 come first:** `noteSchema` exists in `src/lib/leads/validation.ts` with no
`addNote` behind it, and `merged_into` is a column with no merge function. Tasks 14 and 15 both
import from `src/lib/leads/events.ts` and `src/lib/leads/duplicates.ts`, which those two tasks
create.

**Fold in these carry-over corrections** — each is one step inside an existing task, not a task:

| Story | Gap | Fix | Where |
|---|---|---|---|
| SA-01 | `/platform` redirects non-super-admins to their own home; the story asks for a 404 | `requireSuperAdmin` calls `notFound()` instead of `leave(ctx)` when `ctx` is a valid non-super-admin. Keep `leave(ctx)` for suspended and no-access accounts, which must still lose their session | `src/lib/auth/guards.ts:22`, Task 10 |
| SA-02 | Admin count is returned by `platform_school_overview` but is not a column in the table | Add an "Admins" column to the moved school list | `src/app/platform/schools/page.tsx`, Task 10 |

---

## Plan 5 — The diary

**Goal:** Make `/diary` the product: teachers post classwork, homework, tests and notices to their
classes; students read them; guardians read them and comment privately.

**Stories:** TE-04 (post), TE-05 (see and reply to comments), TE-06 (needs-attention list),
TE-07 (subject-teacher post scoping, the half Plan 3 could not finish), ST-02 (my classes),
ST-03 (read the diary), GU-02 (read my child's diary), GU-04 (comment), AD-10 (admin sees all).

**Spec addendum required before planning.** The diary spec is three months old and two things in
it no longer match `classboard-requirements.md`:

1. **Comments are not in the data model.** Spec § 7 has `posts`, `post_classes`, `attachments`,
   `consent_responses` and `done_marks` — no comments table. TE-05 and GU-04 need one, with the
   privacy rule from the requirements doc: a comment is visible to its author, the post's teacher
   and the school admins, and to nobody else. Decide the table shape and its RLS before planning.
2. **Super admin visibility contradicts the requirements doc.** Spec § 6 says "Super admin data
   comes only from dedicated database functions that return aggregates — never student, guardian,
   diary, or consent records." The requirements doc's "Who can see what" table says the super
   admin sees own class diary, parent comments and fee status: **Yes**, and SA-04 says full access
   to any school. These cannot both be true. Settle it before writing a single RLS policy — it
   changes every select policy in Plans 5, 6, 8 and 11.

**File structure:**

| File | Responsibility |
|---|---|
| `supabase/migrations/2026MMDD000001_diary.sql` | `posts`, `post_classes`, `attachments`, `comments`; RLS for all four; storage bucket and policies |
| `src/lib/diary/post-types.ts` | Post type vocabulary and labels. Pure |
| `src/lib/diary/validation.ts` | Post create/edit, comment, and feed-filter zod schemas. Pure |
| `src/lib/diary/posts.ts` | Post reads and writes, soft delete, the `edited` flag |
| `src/lib/diary/feed.ts` | The day-grouped feed query shared by teacher, student and guardian |
| `src/lib/diary/comments.ts` | Comment reads and writes, unanswered-comment counts |
| `src/lib/diary/attachments.ts` | Upload, signed-URL read, per-post limits |
| `src/components/diary/*` | Post composer, post card, day header, filter bar, comment thread |
| `src/app/teacher/classes/[id]/diary/**` | Teacher feed and composer |
| `src/app/diary/**` | Student and guardian feed, child switcher |
| `src/app/admin/classes/[id]/diary/**` | Admin read-only feed (AD-10) |

**Task outline** (each becomes a full TDD task when this plan is written):

1. Migration: `posts`, `post_classes`, `attachments`, `comments`, RLS, storage bucket and policies.
2. RLS tests — the highest-priority tests in the project. One test per row of the spec's
   permission matrix, plus: a subject teacher cannot post outside their subject, a guardian cannot
   read another family's comment, a removed teacher loses the class immediately.
3. Post type vocabulary and validation schemas (pure, unit-tested).
4. `posts.ts` — create, edit (sets `updated_at`, drives the "edited" label), soft delete.
5. `feed.ts` — the day-grouped query, subject and type filters, "due soon" flagging.
6. `attachments.ts` — upload with the spec's limits (images, PDF and Word; 10 MB each, 5 per post).
7. `comments.ts` — create, edit and delete until the teacher replies, unanswered counts.
8. Teacher composer and feed pages.
9. Student and guardian feed pages; the guardian child switcher (GU-03's data half).
10. Admin read-only feed (AD-10).
11. TE-06's needs-attention list across all of a teacher's classes.
12. End-to-end: teacher posts homework → guardian sees it and comments → teacher replies →
    a second guardian cannot see that comment.

**Interfaces later plans consume:** `createPost`, `PostType`, `postsForClassDay`, and the
`post_classes` join. Plans 6 and 8 both extend the `posts` table rather than adding their own.

---

## Plan 6 — Announcements

**Goal:** School-wide and class-level announcements riding on Plan 5's post model.

**Stories:** AN-01 → AN-10.

**Spec:** none. Write one first. It must settle: the audience model (whole school, selected
classes, parents only, teachers only, students only), whether a scheduled announcement is a row
with a future `publish_at` or a separate queue, and what a read-receipt row costs at 530 parents
times an announcement a day.

**Depends on Plan 5** for `posts` and `post_classes`. An announcement is a post with a wider
audience, not a parallel table — AN-03 requires announcements to appear inside each targeted
class's diary feed, which only works if they share the feed query.

**Notable difficulty:** AN-03's "a parent with two children sees each announcement once" and
AN-05's "one notification per parent" are the same de-duplication rule in two places, and it does
not fall out of the class-scoped feed for free. Plan it explicitly.

**Carries:** AN-04 (urgent bypasses quiet hours) and AN-05 (push) cannot complete until Plan 10.
Build the data and the in-app badge here; leave the push call behind a seam shaped like
`notifyNewLead` in `src/lib/leads/notify.ts`, which Plan 10 fills in.

---

## Plan 7 — Roles, permissions and the audit log

**Goal:** Replace the four-role membership model with the requirements doc's six roles plus
per-person permission flags, and add the audit log that SA-04 and RP-03 both need.

**Stories:** RP-01 → RP-04, and the super admin gaps SA-04 (audit log, act as school admin) and
SA-05 (reset *any* user's password, not only school admins — `resetSchoolAdminPassword` in
`src/lib/platform/schools.ts` guards on `activeAdminIds` today).

**Spec:** none. Write one first.

**Scope of the change.** Today `memberships.role` is `admin | teacher | student | guardian` and
`can_create_classes` is the only permission. RP-01 needs Admin, Principal, Coordinator, Class
teacher, Subject teacher and Accountant — but class teacher and subject teacher are already
per-class facts in `classes.class_teacher_id` and `class_subjects.teacher_id`, not membership
roles. **Do not add those two to the enum.** The likely shape is: `memberships.role` gains
`principal`, `coordinator` and `accountant`; a `membership_permissions` table or a set of boolean
columns carries the six RP-02 permissions; and the per-class roles stay where they are.

**This plan rewrites RLS policies written in Plans 1, 3, 5 and 6.** Every `select` and `insert`
policy that currently tests `role = 'admin'` has to test a permission instead. That is why it runs
before Plans 11 and 12 rather than after.

**Audit log.** One `audit_log` table serves both SA-04 ("every action the super admin takes inside
a school is recorded: who, what and when") and RP-03 ("every role or permission change is logged").
Write it once, here.

**RP-02's "changes take effect on that person's next request, without them logging out"** is free
given `getAccountContext()` reads memberships per request — but add a test that proves it, because
the first person to cache that context will break it silently.

---

## Plan 8 — Consents

**Goal:** A teacher posts a consent request; linked guardians answer; the teacher sees a tracker.

**Stories:** none in `classboard-requirements.md` — it lists consents as "Plan 6, to be written".
**Assign story IDs (CO-01 …) in the requirements doc as part of this plan's spec work**, so the
consent work is referenceable the way every other module is.

**Spec:** the diary spec already covers it: `posts.type = 'consent'`, `posts.respond_by`,
`consent_responses` (unique per post per student, editable until `respond_by`), the deadline
behaviour in § 9, and the reminder rules in § 8. Extract that into a consent spec rather than
re-deriving it.

**Depends on Plan 5.** Consent is a post type, so `posts` must exist and the feed must already
render post types polymorphically.

---

## Plan 9 — Pilot readiness and PWA

**Goal:** Make the app installable, and make guardians able to get into it without a school admin.

**Stories:** GU-01 (first login), GU-03 (switch between children — the UI half; Plan 5 builds the
data half), plus the two the requirements doc calls pilot-critical rather than polish:
**guardian phone login** and **self-service password recovery**.

**Why it outranks notifications:** on iPhone, web push only works once the site is installed as a
PWA. Notifications depend on this plan, not the other way round.

**Why recovery is not polish:** until it exists, every guardian lockout is a manual reset by a
school admin, and many guardians here use WhatsApp rather than email.

**Includes:** manifest and service worker, the install prompt explaining the iOS home-screen step,
the offline cached diary with its "Offline — showing saved diary" state, and the teacher's local
draft with Retry (diary spec § 9).

---

## Plan 10 — Notifications

**Goal:** Web push plus the scheduled reminder job.

**Stories:** AN-05 (announcement push), FE-04 (fee due-date reminder — lands with Plan 11),
GU-04's "I get notified when the teacher replies", and the diary spec § 8 table in full.

**Spec:** diary spec § 8 is complete enough to plan from — recipients and timing per event,
`push_subscriptions`, `notification_log` with its unique `(user_id, post_id, kind)` guard, the
15-minute scheduler in each school's time zone, and quiet hours 21:00–06:30 with urgent
announcements exempt.

**Fills in the seams left earlier:** `src/lib/leads/notify.ts` (SA-09's email, a `console.info`
stub today) and the announcement push seam from Plan 6. This plan implements both.

**New dependency.** Every plan before this one adds no npm packages. This one needs a push library
and a mail provider, which is a decision to make deliberately rather than mid-task.

---

## Plan 11 — Fee status

**Goal:** Paid, Pending or Overdue per student per month, visible only to that child's guardians.

**Stories:** FE-01 → FE-04.

**Spec:** none. Write one first.

**Depends on Plan 7** for the "manage fee status" permission and the Accountant role, and on
**Plan 10** for FE-04's reminder.

**The privacy rule is the whole feature.** FE-03 says teachers, students and other parents cannot
see any fee status, including for students in their own class, enforced in the database and never
present in any export a teacher can open. Write the RLS denial tests before the table has a single
row in it, and add an explicit test that the class student list and any CSV a teacher can download
contain no fee column.

---

## Plan 12 — Bulk admin tooling

**Goal:** Stop admins entering students one at a time.

**Stories:** AD-06 (CSV import with preview), AD-08 (school-wide students page, move a student,
reset, remove), TE-03's CSV half (the same import flow, scoped to one class), and sibling linking.

**Spec:** none. Write one first.

**Last for a reason.** This is an efficiency feature. Nothing about a first pilot is blocked by
entering students one at a time, and the requirements doc says so. It does have a real deadline:
it is needed before the first academic year ends, for archiving and promotion (diary spec § 7,
"Academic year rollover").

**Reuses:** `addStudent` in `src/lib/students/add-student.ts` and the slip components in
`src/components/classes/login-slips.tsx` already exist and are the per-row target of the import.
The new work is the parse, the preview with its flags (missing fields, duplicate roll numbers,
students who already exist), and the guardian-phone de-duplication that links siblings to one
guardian account.

**Fold in this carry-over correction:**

| Story | Gap | Fix |
|---|---|---|
| AD-01 | The dashboard has no guardians total, though the story asks for one | Add a "Guardians" tile to `src/app/admin/page.tsx:28` counting active `role = 'guardian'` memberships |

---

## Decisions to settle before planning starts

Each blocks the plan next to it. None should be discovered mid-task.

| Decision | Blocks | Note |
|---|---|---|
| Can the super admin read diary, comment and fee rows, or only aggregates? | 5, 6, 8, 11 | The two specs contradict each other. This changes every select policy |
| Comments table shape and its privacy policy | 5 | Not in any spec today |
| Announcement audience model and read-receipt storage | 6 | 530 parents times a daily announcement is the sizing case |
| Which permissions become columns and which become a join table | 7 | Determines how invasive the RLS rewrite is |
| Push and mail providers | 10 | The first new npm dependencies in the project |
| Temporary password expiry | 9 | Listed "not decided" in the requirements doc; slips travel by WhatsApp and in school bags |
| Lead pipeline in-app or in HubSpot | 4 | The requirements doc still flags this. Plan 4 is 12 tasks from done; revisiting it now costs more than finishing it |

---

## Self-review

**Story coverage.** All 59 stories map to a plan: SA-01 → SA-17 (Plan 4, with SA-04 and SA-05 in
Plan 7); AD-01 → AD-05, AD-07 and AD-09 shipped; AD-06 and AD-08 (Plan 12); AD-10 (Plan 5);
TE-01 and TE-02 shipped; TE-03's manual half shipped and its CSV half in Plan 12; TE-04 → TE-07
(Plan 5); ST-01 shipped; ST-02 and ST-03 (Plan 5); GU-01 and GU-03 (Plan 9); GU-02 and GU-04
(Plan 5, with replies notified in Plan 10); FE-01 → FE-04 (Plan 11); RP-01 → RP-04 (Plan 7);
AN-01 → AN-10 (Plan 6, push in Plan 10). Consents have no story IDs yet; Plan 8 assigns them.

**Gaps deliberately left open:** the four plans marked "spec: not written" (6, 7, 11, 12) cannot
be turned into TDD plans until their specs exist. That is the next action for each, not a
placeholder.
