# ClassBoard — Console Redesign Roadmap (addendum)

> **For agentic workers:** this is a **plan of plans**, not an executable plan. It amends
> `docs/superpowers/plans/2026-09-23-remaining-work-roadmap.md`: it adds three redesign plans
> (R1–R3) and two new module plans (13, 14), and folds the rest of the mockups into plans that
> already exist. Each plan below gets its own spec and its own TDD plan before any code is
> touched. Do not execute from this file.

**Goal:** Move the super admin console (`/platform`) and the school admin console (`/admin`)
onto the design in the 2026-09-28 mockups, without shipping a single element that has no real
data or action behind it.

**Sources:**

- `docs/superpowers/mockups/2026-09-28-console/` — fifteen screens. `platform-*` is the super
  admin console, `admin-*` the school admin console.
- `docs/superpowers/plans/2026-09-23-remaining-work-roadmap.md` — the sequence this amends, and
  its Global Constraints, which carry into every plan below unchanged.
- `classboard-requirements.md` — story IDs. Attendance and timetable have none yet (see Plan 13
  and Plan 14).

## Redesign constraints

These carry into R1, R2, R3 and into every existing plan that builds a page from here on.

- **The mockups are a visual target, not a scope.** An element ships when real data or a real
  action is behind it. Until then it is **absent** — not disabled, not a placeholder, not a
  hard-coded value. "All systems normal · Last backup 2:00 am" with nothing behind it is the
  example of what never ships.
- **Phone width still works.** Both shells collapse the sidebar into a drawer below `lg`, with no
  horizontal page scroll. Every page works on a phone today; the redesign must not regress that.
- **No drag-and-drop.** The leads board keeps its move control
  (`src/components/platform/move-stage-form.tsx:11` explains why), and the timetable in Plan 14
  gets the same treatment unless its spec argues otherwise.
- **Existing e2e specs keep passing.** `e2e/platform.spec.ts`, `e2e/leads.spec.ts` and
  `e2e/school-admin.spec.ts` select by role, label and test id. A redesign task updates a selector
  only where it changes copy on purpose, and says so in its commit.
- **One word per concept across both consoles.** Where the mockups disagree with themselves
  ("Healthy" vs "Active", "Platform owner" vs "Superadmin"), the spec picks one and the other
  never appears.

---

## Where the code is

| Area | State |
|---|---|
| `/platform` | Top-nav layout (`src/app/platform/layout.tsx`), Dashboard / Schools / Leads. Plan 4 shipped |
| `/admin` | Top-nav layout with school branding (`src/components/school-header.tsx`), Dashboard / Teachers / Classes / Settings |
| Styling | Tailwind 4, Geist via `next/font`, four component classes in `src/app/globals.css` (`.input`, `.btn-*`, `.card`, `.field-error`). No icon library |
| `feat/diary` | Plan 5's spec and plan, and Plan 12's spec — docs only, not merged |

---

## The sequence

| # | Plan | Depends on | Spec |
|---|---|---|---|
| **R1** | Design system and both shells | — | **Not written** |
| **R2** | Super admin redesign | R1 | **In brainstorming** — §1 drafted |
| 5 | The diary (amended below) | R1 | Written, needs the roadmap's addendum plus this one's |
| **R3** | School admin redesign | R1, 5 | **Not written** |
| 6 | Announcements (amended below) | 5 | Not written |
| 7 | Roles, permissions, audit log (amended below) | 5, 6 | Not written |
| **13** | Academic year, terms and attendance | 7 | **Not written — needs story IDs** |
| **14** | Timetable | 13 | **Not written — needs story IDs** |
| 8 | Consents | 5 | Written (diary spec § 7) |
| 9 | Pilot readiness and PWA | 5 | Partial |
| 10 | Notifications (amended below) | 9 | Written (diary spec § 8) |
| 11 | Fee status | 7, 10 | Not written |
| 12 | Bulk admin tooling (amended below) | 5 | Written on `feat/diary` |

**Why R1 goes before the diary:** Plan 5 builds the teacher, student and guardian pages. Built
on today's classes, every one of them would be rebuilt by the redesign.

**Why R2 goes before the diary too:** the school status it introduces rests on a visit history
that only starts when its recording ships. Every week earlier is a week of real history on the
pilot schools. It touches only `/platform`, so the diary does not wait on anything inside it.

**Why R3 goes after the diary:** the school admin dashboard's "needs attention" and setup
checklist should include diary signals, and AD-10's diary tab lands on the class page R3 redesigns.

**Why Plan 13 goes after Plan 7:** attendance adds tables whose policies test who may mark and
read attendance. Written before Plan 7, every one of them would be rewritten by it. If a pilot
school needs attendance sooner, it can move ahead of Plan 7 at exactly that cost.

---

## Mockup to plan map

Every element in the mockups, and which plan owns it. "Hidden" means absent until that plan lands.

### Super admin console

| Screen | Element | Plan |
|---|---|---|
| All | Sidebar, page headers, "Production" environment badge | R1 |
| All | Global search | Hidden — no plan. Candidate after Plan 7, which adds All users |
| All | Bell | Hidden until Plan 10 |
| All | "All systems normal", last backup | Hidden — no data source, no plan |
| All | Website forms, Platform settings nav items | Hidden — no stories |
| Overview | Attention strip, stat tiles, pipeline by stage, lead sources, why we lose, school health | R2 |
| Overview | Recent activity | R2, from `lead_events` and school creation dates — both exist |
| Schools | List, status tiles as filters, sparklines, admin name per row | R2 |
| School detail | Header, tiles, teacher visit chart, setup progress, details, school admins | R2 |
| School detail | Sign in as school admin, Audit log tab, Admins & users tab beyond admins | Plan 7 (SA-04, SA-05) |
| School detail | Send check-in email | Plan 10 |
| School detail | Usage and Settings tabs | Hidden — no stories |
| School detail | Delete… | Hidden — no story, no function. Suspend stays |
| Add school | Three-step stepper, expected students, academic year | R2 |
| Add school | "Sends them a welcome link" | Plan 10. Until then the copy says what happens: a one-time password shown once |
| Leads | Drawer on the board, card chips, stage-named move button | R2 |

### School admin console

| Screen | Element | Plan |
|---|---|---|
| All | Sidebar, school branding in the sidebar, page headers | R1 |
| All | Academic-year switcher, "Term 1 · Week 5" | Hidden until Plan 13 |
| All | Search | Hidden — no plan |
| All | Bell | Hidden until Plan 10 |
| Dashboard | Setup checklist (profile, teachers, classes, students) | R3. "Build timetable" joins with Plan 14 |
| Dashboard | Tiles: students, teachers, classes | R3 |
| Dashboard | Tile: attendance today; attendance chart | Plan 13 |
| Dashboard | Needs attention: class without a class teacher, teachers who have not signed in yet | R3 |
| Dashboard | Needs attention: attendance not marked, students absent 3+ days | Plan 13 |
| Dashboard | Recent activity | Hidden — no event source. Its items are diary posts (Plan 5) and attendance marks (Plan 13); R3 or Plan 13 decides whether to build it |
| Teachers | Table with classes and subjects, "Can create classes" pill, filters | R3 |
| Teachers | Invite drawer with class assignment | R3, one-time password flow |
| Teachers | "They'll get a link to set their password" | Plan 10 |
| Students | Directory, search, class filter, Import from CSV | Plan 12 (spec on `feat/diary`) |
| Students | Attendance column and filter, "At risk" status | Plan 13 |
| Students | Move to class, Archive | Plan 12 — its spec defers moving; decide there |
| Students | Message guardians | Plan 10 (SMS) |
| Students | Print ID cards, student IDs like "UHS-0101" | Hidden — no story; decide in Plan 12 |
| Classes | Card grid, class teacher, student and subject counts | R3 |
| Classes | Grade filter tabs | R3 — needs a decision (see below) |
| Classes | Room pill | Plan 14 |
| Classes | "Today 97% present" | Plan 13 |
| Class detail | Students and Subjects & teachers tabs, class teacher card | R3 |
| Class detail | Diary tab (not in the mockup — AD-10 needs it) | Plan 5 |
| Class detail | Attendance tab, "Attendance marked" pill, monthly card, attendance column | Plan 13 |
| Class detail | Timetable tab | Plan 14 |
| Timetable | The whole screen | Plan 14 |
| Attendance | The whole screen | Plan 13 |
| Announcements | Composer, audience chips, schedule, drafts, read % | Plan 6 |
| Announcements | Deliver by SMS or email | Plan 10 |
| Settings | Sub-nav, school profile, brand colour swatches, unsaved-changes bar | R3 |
| Settings | Academic year start and end, terms | Plan 13 |
| Settings | Roles & permissions | Plan 7 |
| Settings | Notifications | Plan 10 |
| Settings | Import & export | Plan 12 |
| Settings | Address and office phone "printed on report cards" | Hidden — nothing prints report cards |

---

## Plan R1 — Design system and both shells

**Goal:** One set of components and two sidebar shells, with every existing page in `/platform`
and `/admin` moved onto them. No new features and no new data.

**Scope:**

- Tokens in `globals.css`: surface, border, text, primary, and the status colours (success,
  warning, danger, neutral, info), defined once and used by both consoles.
- Components in `src/components/ui/`: sidebar with sections and badges, top bar, page header
  with breadcrumb and actions, stat tile, status pill, data table, tabs, segmented control,
  drawer, empty state, confirm dialog.
- `src/app/platform/layout.tsx` and `src/app/admin/layout.tsx` rebuilt on the shell. The school
  admin shell carries the school's logo and name from `getSchoolBranding`, as the header does today.
- Every existing page restyled onto the components, keeping its current content and behaviour.

**Out of scope:** the teacher, student and guardian surfaces. Plan 5 decides their shell, with
these components available. Teachers and guardians are mostly on phones, and a sidebar may be
the wrong frame for them.

**Decisions for the R1 spec:**

| Decision | Note |
|---|---|
| Icons | The mockups use a line icon set. Hand-written SVG components, or `lucide-react` — which would be the project's first new runtime dependency outside Plan 10 |
| Typeface | Keep Geist, or move to the mockups' face. Geist is already loaded; a change touches the marketing page too |
| Drawer mechanics | Server-rendered from a search param (the approach R2 already chose for the lead drawer), so drawers work without JavaScript |

---

## Plan R2 — Super admin redesign

**Spec in progress.** Decisions already taken in brainstorming:

- **Scope:** the shell's `/platform` pages, school activity and status, Schools, school detail,
  Overview, the lead drawer, and the add-school stepper.
- **Activity is daily staff visits.** The proxy records one row per admin or teacher, per school,
  per school-local day, at most once an hour per person via a cookie. Students and guardians are
  not recorded.
- **Approach A:** reskin in place. The lead drawer is a `?lead=<id>` search param, a new
  `platform_school_activity()` RPC sits beside the untouched `platform_school_overview()`, and
  the status rule lives in a pure `src/lib/platform/health.ts`.
- **Status rule, on teachers:** Suspended, then Onboarding (no teacher visit ever), Active
  (a teacher visit in the last 7 local days), Quiet (teachers visited before, not in 7 days).

**Carried from the 2026-09-28 design critique** — each is a requirement of the R2 spec:

- One date range on Overview that every card obeys and names, replacing both the 7/30/90 toggle
  and the fixed per-card windows. It is the same range the leads table uses (SA-16).
- Lead cards: the source in the meta line, one chip for the next action or a warning, and the
  right-hand number labelled as days in stage.
- Opening the drawer sets `seen_at`, clearing the card's "Not opened" and the sidebar badge.
- The move button names its target stage ("Mark as contacted →").
- Lost reasons and follow-ups use the vocabulary and types that exist: `LOST_REASON_LABELS`,
  and `next_follow_up_at` as a date with no time.
- The add-school stepper keeps contact person and contact phone, and fills them in from the lead.
- Danger zone: suspend alone, with its own consequence copy. No Delete.
- Setup progress states the rule behind each tick, and uses only facts the database has.
- The "What happens next" panel's number badges are `shrink-0`, with the text in one inline wrapper.
- Time zones display one way everywhere.

---

## Plan 5 — The diary (amendment)

- Its UI tasks build on R1's components. Its plan (on `feat/diary`, commit `5275a71`) is updated
  to import them, and `feat/diary` rebases onto `main` after R1 merges.
- AD-10's admin read-only feed becomes a **Diary tab on the class page**
  (`src/app/admin/classes/[id]/diary/**`, which the roadmap already names), not a sidebar item.
- Its spec decides the teacher and family shell (see R1, out of scope).

---

## Plan R3 — School admin redesign

**Goal:** The school admin console's new layouts, over data that exists after Plan 5.

**Scope:** the dashboard (setup checklist, stat tiles, needs attention), the teachers table and
invite drawer, the class card grid, the class page's tabs and class teacher card, and the settings
profile with its sub-navigation.

**Notes:**

- "Invited / not accepted" has no meaning in a one-time password flow. The truthful version is
  "hasn't signed in yet", which `profiles.must_change_password` already records.
- The invite drawer's class assignment writes `classes.class_teacher_id` and
  `class_subjects.teacher_id` — the same writes the class page makes today, reached from the
  teacher instead of the class.
- **The settings "short name, used in usernames" is the school slug.** Every student, guardian
  and teacher username ends in it, so editing it breaks every login in the school. It is
  read-only in R3. Changing it is a super admin action with a migration story, if it is ever needed.

**Decisions for the R3 spec:**

| Decision | Note |
|---|---|
| Grade filter on Classes | Classes have a free-text `name` ("Grade 7B"), no grade. Parse it, add a `grade` column, or drop the filter |
| Needs-attention sources before Plan 13 | Which diary signals from Plan 5 belong there (unanswered comments are the obvious one) |

---

## Plan 6 — Announcements (amendment)

The mockup (`admin-announcements.png`) is the UI target: list with All / Sent / Scheduled / Drafts,
audience chips with an estimated head count, attachments, send now or schedule, and read
percentages. SMS and email delivery are Plan 10's. Attachments reuse Plan 5's.

## Plan 7 — Roles, permissions and the audit log (amendment)

Adds four things the mockups show: the school settings Roles & permissions tab, and on the super
admin side "Sign in as school admin" (SA-04) with a confirm dialog that says it is logged, All
users (SA-05), and the Audit log nav item and school tab.

## Plan 10 — Notifications (amendment)

Gains, beyond its current scope: the teacher invite link, the new-school welcome link, the super
admin check-in email, SMS to guardians (announcements, attendance, "Message guardians"), the bell
in both shells, and the school settings Notifications tab. **SMS is a new decision** (below).

## Plan 12 — Bulk admin tooling (amendment)

The students mockup (`admin-students.png`) is the directory's UI target. It shows three things
Plan 12's spec does not cover — moving a student to another class, archiving, and printed ID cards
with student IDs. The spec either takes them in or lists them as deferred; it does not leave them
implied by the mockup.

---

## Plan 13 — Academic year, terms and attendance

**Goal:** Teachers mark daily attendance for their classes; admins see the whole school.

**Stories:** none. **Assign story IDs (AT-01 …) in `classboard-requirements.md` as part of the
spec work.**

**Spec must settle:**

- The year and term model: start and end dates, terms within a year, and what the year switcher
  changes. Year rollover is already due before the first year ends (diary spec § 7).
- What is marked: present, absent, late, and whether "late" has a school-set cut-off (the mockup
  says "arrived after 8:15 am").
- Who marks: the class teacher by default, admins for classes without one (the mockup's
  "You (no class teacher)"), and how that maps to Plan 7's permissions.
- Editing after the day, and who may.
- "At risk" and "frequent absences": the thresholds, and whether they are per month or per term.
- Reminders to teachers who have not marked, in-app first and push when Plan 10 lands.
- Guardians see their own child's attendance, and nobody else's — the same privacy shape as fees.
- The CSV export follows the formula-injection rule.

**Supplies the attendance halves of R3's pages:** the dashboard tile and chart, needs-attention
items, class card "today" pills, the class Attendance tab, and the students directory column.

## Plan 14 — Timetable

**Goal:** Admins build each class's weekly timetable; teachers see their own.

**Depends on Plan 13** for the year and term model: a timetable belongs to a term, and changes
when the term does.

**Stories:** none. **Assign story IDs (TT-01 …) in `classboard-requirements.md` as part of the
spec work.**

**Spec must settle:**

- Periods and breaks: per school, per weekday, or per class.
- Rooms: a `rooms` table, since clash detection by room needs identity, not free text.
- Clashes: a teacher or a room in two places in the same period — warned while editing, and
  blocking publish or not.
- Periods-per-week targets per subject, which the mockup compares against.
- Draft and publish, and what teachers see before a timetable is published.
- The "By teacher" and "By room" views, and "Copy from another class".
- Editing without drag-and-drop (see the redesign constraints).

---

## Decisions to settle before planning starts

Added to the roadmap's table. Each blocks the plan next to it.

| Decision | Blocks | Note |
|---|---|---|
| Icon set and typeface | R1 | The icon choice may be the first new runtime dependency |
| Grade on classes | R3 | Parse the name, add a column, or drop the filter |
| SMS provider and per-message cost | 10 | The first per-message cost in the product. Many guardians here read SMS or WhatsApp rather than email |
| Attendance and timetable story IDs | 13, 14 | Written into `classboard-requirements.md` before either spec |
| Year and term model | 13 | Also serves the academic-year switcher and year rollover |

---

## Self-review

**Mockup coverage.** Every element in the fifteen screens maps to a plan or is marked hidden with
the reason: R1 (shell), R2 (super admin), R3 (school admin over existing data), 5 (diary tab), 6
(announcements), 7 (impersonation, users, audit, roles), 10 (every message that leaves the
product, bell), 12 (students directory), 13 (attendance, terms), 14 (timetable). Hidden with no
plan: global search, system status, website forms, platform settings, school delete, usage and
settings tabs on school detail, printed report-card contact details.

**What this does not change:** the roadmap's order of Plans 5 → 12 and every dependency in it.
R1 and R2 are inserted before Plan 5, R3 after it, and Plans 13 and 14 after Plan 7.
