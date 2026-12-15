# Plan 3: Classes, Subject Teachers and Students Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** School admins and permitted teachers create classes; class teachers (and admins) assign subject teachers and add students one by one, which generates a student login and a guardian login shown on a printable/shareable slip; they can remove students and reset student or guardian passwords; teachers get a "My classes" home.

**Architecture:** Builds on Plans 1–2. A new migration adds `classes`, `class_subjects`, `students`, `guardian_students` with composite foreign keys that pin every row to one school, read-only RLS for admins / teachers of the class / the student / the linked guardian, and a names-only `school_teachers()` RPC for teacher pickers. Writes stay in server actions: each action calls a guard (`requireSchoolAdmin`, `requireMember`, or the new `requireClassRole`) and takes the school id from the loaded class or membership — never from the client — then uses the secret-key client. Class pages are shared components rendered under both `/admin/classes/[id]` and `/teacher/classes/[id]`.

**Tech Stack:** Next.js 16.3.5 App Router, React 19, TypeScript, Tailwind v4, `@supabase/supabase-js` + `@supabase/ssr`, Zod 4, Vitest 5, Playwright. Supabase dev project `iokgyepsplyscxmrpzmf` (migrations pushed with `SUPABASE_DB_URL` from `.env.local`; dry-run first).

**Spec:** `docs/superpowers/specs/2026-09-13-school-diary-design.md`

## Roadmap update

The old Plan 3 was too large and is split. Later plans shift by one.

| Plan | Delivers |
|---|---|
| 1. Foundation + Super admin | ✅ merged |
| 2. School admin workspace | ✅ merged |
| **3. Classes, subject teachers & students** (this file) | Classes (admin + permitted teachers), subject teachers, add student one by one with guardian account, login slips (share/print), remove student, reset student/guardian password, teacher "My classes", dashboard class/student counts |
| 4. Bulk students & guardians admin | Paste list / CSV upload with duplicate flags, Students & Guardians page (search, filter by class), move class, sibling linking, archive & promote |
| 5. Diary | Posts, attachments, multi-class posting, student/guardian diary, done marks, calendar, school notices |
| 6. Consents | Consent requests, guardian answers, tracker, deadline rules |
| 7. Notifications | Web push, in-app badges, scheduler, quiet hours |
| 8. PWA + offline + pilot readiness | Installable app, offline cache, forgot-password by email, guardian phone login, full E2E |

## Global Constraints

- Every page and every server action calls a guard itself (`requireSchoolAdmin()`, `requireMember([...])`, or `requireClassRole(classId, roles)`); layouts alone do not protect actions.
- The school id for any write comes from the guard result (membership or the class row loaded server-side), never from form data. Target ids from the client (class, subject, student, teacher) are validated with `z.uuid()` and re-checked to belong to that school/class.
- Writes use `createAdminClient()` only after the guard; rendering reads use `createClient()` so RLS applies.
- Class permissions (spec §7): create class — school admin, or teacher with `can_create_classes` (becomes class teacher). Assign subject teachers, add/remove students, reset student/guardian passwords — school admin or the class teacher of that class. Subject teachers see the class, its subjects and students read-only.
- A class teacher or subject teacher must be an **active teacher membership** of the same school.
- Student roll numbers are required, at most 20 characters, unique per class among active students (case-insensitive). Error text: `Roll number <roll> is already used in this class`.
- Class names are 1–60 characters, unique per school among non-archived classes (case-insensitive). Error text: `A class named "<name>" already exists`.
- Student usernames: `<first name>.<last word of class name>@<school slug>` (e.g. `ali.7b@cityschool`); guardian usernames: the student base plus `.parent` (e.g. `ali.7b.parent@cityschool`). Collisions get a number suffix (existing `nextUsernameCandidate`).
- Guardian full name defaults to `Guardian of <student name>` when not given.
- Removing a student sets `students.active = false` and deactivates the student's membership; the guardian's membership is deactivated when they have no other active linked student (spec §9).
- Temporary passwords are shown once and never stored.
- Existing RLS tests stay unchanged: a teacher still sees only their own membership and profile unless the profile belongs to a student/guardian of a class they teach.
- Pages work at phone width (≈400px). Print output of login slips hides the header, navigation and forms.
- Tests run against the dev Supabase project only. E2E runs on port 3100 (`E2E_PORT` override).

## Decisions made while planning

- **Split:** paste/CSV import, the school-wide Students & Guardians page, moving classes, sibling linking and archive/promote move to Plan 4. Plan 3's slip component already accepts a list so Plan 4 reuses it.
- **Teacher picker:** instead of letting teachers read colleagues' memberships/profiles (which would change Plan 1's pinned RLS), a `security definer` RPC `school_teachers(p_school)` returns `user_id, full_name` of active teachers to admins and teachers of that school only.
- **Academic year:** a new class copies `schools.academic_year` at creation.
- **Admin-created classes** may have no class teacher; the admin can set or change it later. Teacher-created classes always use the creating teacher.
- **Removed teachers:** classes keep `class_teacher_id`, but a removed teacher fails the active-membership check, and lists show "No class teacher" (the RPC returns only active teachers).
- **Guardian phone login** is not in this plan (needs a phone→account lookup with uniqueness rules); moved to Plan 8.
- **Access checks for writes** live in `classRoleFor()` (tested against the DB), consistent with Plans 1–2 using the secret key after guards. RLS covers all reads.
- **Teacher layout:** a branded header with a "Classes" link now; bottom tabs arrive with posting in Plan 5.

## File Structure

```
supabase/migrations/20260915000001_classes_students.sql   tables, constraints, RLS, school_teachers()
tests/db/helpers.ts                     (modify) createTestClass, createTestStudent helpers
tests/db/rls-classes.test.ts            RLS for new tables and school_teachers()

src/lib/accounts/credentials.ts         (modify) studentUsernameBase, guardianUsernameBase
src/lib/accounts/share-message.ts       (modify) studentSlipMessage
src/lib/school/teachers.ts              (modify) export assertActiveTeacher
src/lib/classes/validation.ts           classSchema, subjectSchema, studentSchema + form parsers
src/lib/classes/access.ts               ClassRecord, ClassRole, classRoleFor
src/lib/classes/classes.ts              createClass, updateClass, listClasses, schoolTeacherNames, ClassNameTakenError
src/lib/classes/subjects.ts             listSubjects, addSubject, removeSubject, SubjectTakenError, SubjectNotFoundError
src/lib/students/add-student.ts         addStudent, StudentSlip, RollNoTakenError
src/lib/students/students.ts            listClassStudents, removeStudent, resetStudentPassword, resetGuardianPassword, StudentNotInClassError

src/components/school-header.tsx        branded header shared by admin and teacher layouts
src/components/section-nav.tsx          client nav with active link (replaces src/app/admin/nav.tsx, deleted)
src/lib/classes/guards.ts               requireClassRole, CLASS_MANAGERS, CLASS_READERS
src/components/classes/form-state.ts    FormState, initialFormState
src/components/classes/teacher-select.tsx
src/components/classes/class-cards.tsx
src/components/classes/actions.ts       shared class server actions (subjects, students)
src/components/classes/class-header.tsx class title + tabs
src/components/classes/subjects-panel.tsx + subject-forms.tsx
src/components/classes/students-panel.tsx + student-forms.tsx
src/components/classes/login-slips.tsx  slips with Share on WhatsApp and Print
src/components/classes/create-class-form.tsx

src/app/admin/layout.tsx                (modify) SchoolHeader + SectionNav, Classes link
src/app/admin/page.tsx                  (modify) class and student tiles
src/app/admin/classes/{page.tsx,actions.ts}
src/app/admin/classes/[id]/{layout.tsx,page.tsx,edit-class-form.tsx}
src/app/admin/classes/[id]/subjects/page.tsx
src/app/teacher/layout.tsx              branded teacher shell
src/app/teacher/page.tsx                (replace) My classes
src/app/teacher/actions.ts              createOwnClassAction
src/app/teacher/classes/[id]/{layout.tsx,page.tsx}
src/app/teacher/classes/[id]/subjects/page.tsx

tests/unit/credentials.test.ts          (modify) username bases
tests/unit/share-message.test.ts        (modify) studentSlipMessage
tests/unit/class-validation.test.ts
tests/db/classes.test.ts
tests/db/students.test.ts
e2e/classes.spec.ts
```

---

### Task 1: Classes and students schema with RLS

**Files:**
- Create: `supabase/migrations/20260915000001_classes_students.sql`, `tests/db/rls-classes.test.ts`
- Modify: `tests/db/helpers.ts`

**Interfaces:**
- Consumes: Plan 1 `public.my_role_in(uuid)`, `private` schema, helpers `adminClient`, `anonClient`, `createTestSchool`, `createTestUser`, `addMember`, `signInAs`, `cleanupTestData`
- Produces:
  - Tables `public.classes(id, school_id, name, academic_year, class_teacher_id, archived, created_at)`, `public.class_subjects(id, school_id, class_id, subject, teacher_id, created_at)`, `public.students(id, school_id, class_id, user_id, full_name, roll_no, active, created_at)`, `public.guardian_students(school_id, guardian_user_id, student_id, created_at)`
  - Unique indexes: class name per school (non-archived, case-insensitive), subject per class (case-insensitive), roll number per class (active, case-insensitive), one guardian per student (primary key `student_id`)
  - RPC `public.school_teachers(p_school uuid) returns table (user_id uuid, full_name text)`
  - Test helpers `createTestClass(schoolId, opts?: { name?: string; classTeacherId?: string | null }): Promise<{ id: string; name: string }>` and `createTestStudent(schoolId, classId, opts?: { rollNo?: string; guardianId?: string }): Promise<{ user: TestUser; studentId: string }>`

- [ ] **Step 1: Add the test helpers**

Append to `tests/db/helpers.ts`:

```ts
export async function createTestClass(
  schoolId: string,
  opts: { name?: string; classTeacherId?: string | null } = {},
): Promise<{ id: string; name: string }> {
  const { data, error } = await adminClient()
    .from('classes')
    .insert({
      school_id: schoolId,
      name: opts.name ?? `Class ${randomUUID().slice(0, 6)}`,
      class_teacher_id: opts.classTeacherId ?? null,
    })
    .select('id, name')
    .single()
  if (error) throw error
  return data
}

export async function createTestStudent(
  schoolId: string,
  classId: string,
  opts: { rollNo?: string; guardianId?: string } = {},
): Promise<{ user: TestUser; studentId: string }> {
  const user = await createTestUser({ fullName: 'Test Student' })
  await addMember(schoolId, user.id, 'student')
  const { data, error } = await adminClient()
    .from('students')
    .insert({
      school_id: schoolId,
      class_id: classId,
      user_id: user.id,
      full_name: 'Test Student',
      roll_no: opts.rollNo ?? randomUUID().slice(0, 6),
    })
    .select('id')
    .single()
  if (error) throw error
  if (opts.guardianId) {
    const { error: gErr } = await adminClient()
      .from('guardian_students')
      .insert({ school_id: schoolId, guardian_user_id: opts.guardianId, student_id: data.id })
    if (gErr) throw gErr
  }
  return { user, studentId: data.id }
}
```

- [ ] **Step 2: Write the failing RLS test**

```ts
// tests/db/rls-classes.test.ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  addMember, adminClient, anonClient, cleanupTestData, createTestClass, createTestSchool, createTestStudent,
  createTestUser, signInAs, type TestUser,
} from './helpers'

let s1: { id: string }, s2: { id: string }, suspended: { id: string }
let c7b: { id: string }, c8: { id: string }, cS2: { id: string }, cSusp: { id: string }
let classTeacher: TestUser, subjectTeacher: TestUser, otherTeacher: TestUser, guardian: TestUser
let studentA: { user: TestUser; studentId: string }, studentB: { user: TestUser; studentId: string }
let studentC: { user: TestUser; studentId: string }
let subjectId: string
const c: Record<string, SupabaseClient> = {}

beforeAll(async () => {
  s1 = await createTestSchool()
  s2 = await createTestSchool()
  suspended = await createTestSchool({ status: 'suspended' })

  const admin1 = await createTestUser({ fullName: 'Admin One' })
  const admin2 = await createTestUser({ fullName: 'Admin Two' })
  classTeacher = await createTestUser({ fullName: 'Class Teacher' })
  subjectTeacher = await createTestUser({ fullName: 'Subject Teacher' })
  otherTeacher = await createTestUser({ fullName: 'Other Teacher' })
  guardian = await createTestUser({ fullName: 'Guardian' })
  const suspTeacher = await createTestUser({ fullName: 'Suspended Teacher' })
  await addMember(s1.id, admin1.id, 'admin')
  await addMember(s2.id, admin2.id, 'admin')
  await addMember(s1.id, classTeacher.id, 'teacher')
  await addMember(s1.id, subjectTeacher.id, 'teacher')
  await addMember(s1.id, otherTeacher.id, 'teacher')
  await addMember(s1.id, guardian.id, 'guardian')
  await addMember(suspended.id, suspTeacher.id, 'teacher')

  c7b = await createTestClass(s1.id, { name: 'Grade 7B', classTeacherId: classTeacher.id })
  c8 = await createTestClass(s1.id, { name: 'Grade 8' })
  cS2 = await createTestClass(s2.id)
  cSusp = await createTestClass(suspended.id, { classTeacherId: suspTeacher.id })

  const { data: subject, error } = await adminClient()
    .from('class_subjects')
    .insert({ school_id: s1.id, class_id: c7b.id, subject: 'Maths', teacher_id: subjectTeacher.id })
    .select('id')
    .single()
  if (error) throw error
  subjectId = subject.id

  studentA = await createTestStudent(s1.id, c7b.id, { rollNo: '1', guardianId: guardian.id })
  studentB = await createTestStudent(s1.id, c7b.id, { rollNo: '2' })
  studentC = await createTestStudent(s1.id, c8.id, { rollNo: '1' })

  c.admin1 = await signInAs(admin1)
  c.admin2 = await signInAs(admin2)
  c.classTeacher = await signInAs(classTeacher)
  c.subjectTeacher = await signInAs(subjectTeacher)
  c.otherTeacher = await signInAs(otherTeacher)
  c.guardian = await signInAs(guardian)
  c.studentA = await signInAs(studentA.user)
  c.suspTeacher = await signInAs(suspTeacher)
})

afterAll(cleanupTestData)

async function readIds(client: SupabaseClient, table: string, key = 'id', ids?: string[]) {
  let q = client.from(table).select(key)
  if (ids) q = q.in(key, ids)
  const { data, error } = await q
  if (error) throw error
  return ((data ?? []) as unknown as Record<string, string>[]).map((r) => r[key]).sort()
}

describe('classes RLS', () => {
  it('shows each role only the classes they may read', async () => {
    const all = [c7b.id, c8.id, cS2.id, cSusp.id]
    expect(await readIds(c.admin1, 'classes', 'id', all)).toEqual([c7b.id, c8.id].sort())
    expect(await readIds(c.admin2, 'classes', 'id', all)).toEqual([cS2.id])
    expect(await readIds(c.classTeacher, 'classes', 'id', all)).toEqual([c7b.id])
    expect(await readIds(c.subjectTeacher, 'classes', 'id', all)).toEqual([c7b.id])
    expect(await readIds(c.otherTeacher, 'classes', 'id', all)).toEqual([])
    expect(await readIds(c.studentA, 'classes', 'id', all)).toEqual([c7b.id])
    expect(await readIds(c.guardian, 'classes', 'id', all)).toEqual([c7b.id])
    expect(await readIds(c.suspTeacher, 'classes', 'id', all)).toEqual([])
  })

  it('shows class subjects to readers of the class only', async () => {
    expect(await readIds(c.subjectTeacher, 'class_subjects')).toEqual([subjectId])
    expect(await readIds(c.guardian, 'class_subjects')).toEqual([subjectId])
    expect(await readIds(c.otherTeacher, 'class_subjects')).toEqual([])
    expect(await readIds(c.admin2, 'class_subjects', 'id', [subjectId])).toEqual([])
  })
})

describe('students RLS', () => {
  it('shows students to admins, teachers of the class, the student and their guardian', async () => {
    const all = [studentA.studentId, studentB.studentId, studentC.studentId]
    expect(await readIds(c.admin1, 'students', 'id', all)).toEqual([...all].sort())
    expect(await readIds(c.admin2, 'students', 'id', all)).toEqual([])
    expect(await readIds(c.classTeacher, 'students', 'id', all)).toEqual([studentA.studentId, studentB.studentId].sort())
    expect(await readIds(c.subjectTeacher, 'students', 'id', all)).toEqual([studentA.studentId, studentB.studentId].sort())
    expect(await readIds(c.otherTeacher, 'students', 'id', all)).toEqual([])
    expect(await readIds(c.studentA, 'students', 'id', all)).toEqual([studentA.studentId])
    expect(await readIds(c.guardian, 'students', 'id', all)).toEqual([studentA.studentId])
  })

  it('shows guardian links to admins, teachers of the class and the guardian', async () => {
    expect(await readIds(c.guardian, 'guardian_students', 'student_id')).toEqual([studentA.studentId])
    expect(await readIds(c.classTeacher, 'guardian_students', 'student_id')).toEqual([studentA.studentId])
    expect(await readIds(c.admin1, 'guardian_students', 'student_id', [studentA.studentId])).toEqual([studentA.studentId])
    expect(await readIds(c.otherTeacher, 'guardian_students', 'student_id')).toEqual([])
    expect(await readIds(c.studentA, 'guardian_students', 'student_id')).toEqual([])
  })

  it('lets teachers of a class read its student and guardian profiles, but not colleagues', async () => {
    const targets = [studentA.user.id, guardian.id, otherTeacher.id]
    expect(await readIds(c.classTeacher, 'profiles', 'id', targets)).toEqual([studentA.user.id, guardian.id].sort())
    expect(await readIds(c.otherTeacher, 'profiles', 'id', targets)).toEqual([otherTeacher.id])
  })
})

describe('school_teachers()', () => {
  it('returns active teacher names to admins and teachers of that school only', async () => {
    const names = async (client: SupabaseClient) => {
      const { data, error } = await client.rpc('school_teachers', { p_school: s1.id })
      if (error) throw error
      return (data as { full_name: string }[]).map((r) => r.full_name)
    }
    expect(await names(c.classTeacher)).toEqual(['Class Teacher', 'Other Teacher', 'Subject Teacher'])
    expect(await names(c.admin1)).toHaveLength(3)
    expect(await names(c.admin2)).toEqual([])
    expect(await names(c.studentA)).toEqual([])
    expect((await anonClient().rpc('school_teachers', { p_school: s1.id })).error).not.toBeNull()
  })
})

describe('write denial', () => {
  it('signed-in users cannot write classes, subjects, students or guardian links', async () => {
    expect((await c.admin1.from('classes').insert({ school_id: s1.id, name: 'Hack' })).error).not.toBeNull()
    expect((await c.classTeacher.from('class_subjects').insert({
      school_id: s1.id, class_id: c7b.id, subject: 'Hack', teacher_id: classTeacher.id,
    })).error).not.toBeNull()
    expect((await c.classTeacher.from('students').update({ roll_no: '99' }).eq('id', studentA.studentId).select()).data ?? []).toEqual([])
    expect((await c.guardian.from('guardian_students').delete().eq('student_id', studentA.studentId).select()).data ?? []).toEqual([])
  })

  it('a subject or student must belong to a class of the same school', async () => {
    const { error } = await adminClient()
      .from('class_subjects')
      .insert({ school_id: s2.id, class_id: c7b.id, subject: 'Cross', teacher_id: classTeacher.id })
    expect(error?.code).toBe('23503')
  })

  it('enforces unique class names, subjects and roll numbers case-insensitively', async () => {
    expect((await adminClient().from('classes').insert({ school_id: s1.id, name: 'grade 7b' })).error?.code).toBe('23505')
    expect((await adminClient().from('class_subjects').insert({
      school_id: s1.id, class_id: c7b.id, subject: 'MATHS', teacher_id: classTeacher.id,
    })).error?.code).toBe('23505')
    await expect(createTestStudent(s1.id, c7b.id, { rollNo: '1' })).rejects.toMatchObject({ code: '23505' })
  })
})
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run tests/db/rls-classes.test.ts`
Expected: FAIL — `Could not find the table 'public.classes'` in `beforeAll`.

- [ ] **Step 4: Write the migration**

```sql
-- supabase/migrations/20260915000001_classes_students.sql

create table public.classes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  academic_year text,
  class_teacher_id uuid references public.profiles (id) on delete set null,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, school_id)
);
create unique index classes_school_name_key on public.classes (school_id, lower(name)) where not archived;
create index classes_class_teacher_idx on public.classes (class_teacher_id);

create table public.class_subjects (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  class_id uuid not null,
  subject text not null check (length(btrim(subject)) between 1 and 60),
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  foreign key (class_id, school_id) references public.classes (id, school_id) on delete cascade
);
create unique index class_subjects_class_subject_key on public.class_subjects (class_id, lower(subject));
create index class_subjects_teacher_idx on public.class_subjects (teacher_id);

create table public.students (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  class_id uuid not null,
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  full_name text not null check (length(btrim(full_name)) between 1 and 120),
  roll_no text not null check (length(btrim(roll_no)) between 1 and 20),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (class_id, school_id) references public.classes (id, school_id) on delete cascade
);
create unique index students_class_roll_key on public.students (class_id, lower(roll_no)) where active;
create index students_class_idx on public.students (class_id);

create table public.guardian_students (
  school_id uuid not null,
  guardian_user_id uuid not null references public.profiles (id) on delete cascade,
  student_id uuid primary key,
  created_at timestamptz not null default now(),
  foreign key (student_id, school_id) references public.students (id, school_id) on delete cascade
);
create index guardian_students_guardian_idx on public.guardian_students (guardian_user_id);

alter table public.classes enable row level security;
alter table public.class_subjects enable row level security;
alter table public.students enable row level security;
alter table public.guardian_students enable row level security;

revoke all on table public.classes, public.class_subjects, public.students, public.guardian_students from anon, authenticated;
grant select on table public.classes, public.class_subjects, public.students, public.guardian_students to authenticated;
grant all on table public.classes, public.class_subjects, public.students, public.guardian_students to service_role;

-- Caller is an active teacher of the class's school and its class teacher or one of its subject teachers.
create function private.teaches_class(p_class uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.classes c
    where c.id = p_class
      and public.my_role_in(c.school_id) = 'teacher'
      and (
        c.class_teacher_id = auth.uid()
        or exists (select 1 from public.class_subjects cs where cs.class_id = c.id and cs.teacher_id = auth.uid())
      )
  );
$$;

create function private.is_guardian_of(p_student uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.guardian_students gs
    where gs.student_id = p_student and gs.guardian_user_id = auth.uid()
  );
$$;

create function private.teaches_student(p_student uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.students st
    where st.id = p_student and private.teaches_class(st.class_id)
  );
$$;

create function private.can_read_class(p_class uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.classes c
    where c.id = p_class
      and (
        public.my_role_in(c.school_id) = 'admin'
        or private.teaches_class(c.id)
        or (
          public.my_role_in(c.school_id) = 'student'
          and exists (select 1 from public.students st where st.class_id = c.id and st.user_id = auth.uid() and st.active)
        )
        or (
          public.my_role_in(c.school_id) = 'guardian'
          and exists (
            select 1 from public.students st
            join public.guardian_students gs on gs.student_id = st.id
            where st.class_id = c.id and st.active and gs.guardian_user_id = auth.uid()
          )
        )
      )
  );
$$;

-- Student and guardian profiles of classes the caller teaches.
create function private.teacher_can_see_profile(p_user uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.students st
    left join public.guardian_students gs on gs.student_id = st.id
    where st.active
      and (st.user_id = p_user or gs.guardian_user_id = p_user)
      and private.teaches_class(st.class_id)
  );
$$;

revoke execute on function private.teaches_class(uuid) from public, anon;
revoke execute on function private.is_guardian_of(uuid) from public, anon;
revoke execute on function private.teaches_student(uuid) from public, anon;
revoke execute on function private.can_read_class(uuid) from public, anon;
revoke execute on function private.teacher_can_see_profile(uuid) from public, anon;
grant execute on function private.teaches_class(uuid) to authenticated;
grant execute on function private.is_guardian_of(uuid) to authenticated;
grant execute on function private.teaches_student(uuid) to authenticated;
grant execute on function private.can_read_class(uuid) to authenticated;
grant execute on function private.teacher_can_see_profile(uuid) to authenticated;

create policy classes_select on public.classes
  for select to authenticated
  using (private.can_read_class(id));

create policy class_subjects_select on public.class_subjects
  for select to authenticated
  using (private.can_read_class(class_id));

create policy students_select on public.students
  for select to authenticated
  using (
    public.my_role_in(school_id) = 'admin'
    or private.teaches_class(class_id)
    or (user_id = auth.uid() and active and public.my_role_in(school_id) = 'student')
    or (active and public.my_role_in(school_id) = 'guardian' and private.is_guardian_of(id))
  );

create policy guardian_students_select on public.guardian_students
  for select to authenticated
  using (
    public.my_role_in(school_id) = 'admin'
    or (guardian_user_id = auth.uid() and public.my_role_in(school_id) = 'guardian')
    or private.teaches_student(student_id)
  );

create policy profiles_select_class_teacher on public.profiles
  for select to authenticated
  using (private.teacher_can_see_profile(id));

-- Names of active teachers, for admins and teachers of that school (pickers and labels).
create function public.school_teachers(p_school uuid)
returns table (user_id uuid, full_name text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.full_name
  from public.memberships m
  join public.profiles p on p.id = m.user_id
  where m.school_id = p_school
    and m.role = 'teacher'
    and m.active
    and public.my_role_in(p_school) in ('admin', 'teacher')
  order by p.full_name;
$$;

revoke execute on function public.school_teachers(uuid) from public, anon;
grant execute on function public.school_teachers(uuid) to authenticated;
```

- [ ] **Step 5: Preview, then push the migration**

Run (Git Bash, from the project root — prints no secrets), first with `--dry-run`, and confirm only `20260915000001_classes_students.sql` is listed:

```bash
node -e "require('dotenv').config({path:'.env.local',quiet:true});const r=require('child_process').spawnSync('npx supabase db push --dry-run --db-url \"'+process.env.SUPABASE_DB_URL+'\"',{shell:true,encoding:'utf8'});console.log((r.stdout+r.stderr).split(process.env.SUPABASE_DB_URL).join('<DB_URL>'));process.exit(r.status)"
```

Then the same command with `--yes` instead of `--dry-run`.
Expected: `Applying migration 20260915000001_classes_students.sql...`

- [ ] **Step 6: Run the tests to verify they pass**

Run: `npx vitest run tests/db/rls-classes.test.ts` → Expected: PASS, 9 tests.
Run: `npx vitest run tests/db/rls-core.test.ts` → Expected: PASS (Plan 1 RLS unchanged).

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/20260915000001_classes_students.sql tests/db/helpers.ts tests/db/rls-classes.test.ts
git commit -m "feat(db): classes, subjects, students and guardian links with RLS"
```

---

### Task 2: Class, subject and access services

**Files:**
- Create: `src/lib/classes/validation.ts`, `src/lib/classes/access.ts`, `src/lib/classes/classes.ts`, `src/lib/classes/subjects.ts`, `tests/unit/class-validation.test.ts`, `tests/db/classes.test.ts`
- Modify: `src/lib/accounts/credentials.ts`, `tests/unit/credentials.test.ts`, `src/lib/school/teachers.ts`

**Interfaces:**
- Consumes: Task 1 tables, `school_teachers()` RPC and helpers `createTestClass`, `createTestStudent`; Plan 2 `NotSchoolTeacherError`, `optionalText`, `toFieldErrors`; Plan 1 `AccountContext`, `Membership`, `Role`
- Produces:
  - `credentials.ts`: `studentUsernameBase(studentName: string, className: string): string`, `guardianUsernameBase(studentBase: string): string`
  - `school/teachers.ts`: `export async function assertActiveTeacher(admin, schoolId: string, userId: string): Promise<void>` (throws `NotSchoolTeacherError`)
  - `classes/validation.ts`: `classSchema` → `ClassInput = { name: string; classTeacherId: string | null }`; `subjectSchema` → `SubjectInput = { subject: string; teacherId: string }`; `studentSchema` → `StudentInput = { fullName: string; rollNo: string; guardianName: string | null; guardianPhone: string | null }`; `classFromForm(fd)`, `subjectFromForm(fd)`, `studentFromForm(fd)` (form field names `name`, `classTeacherId`, `subject`, `teacherId`, `fullName`, `rollNo`, `guardianName`, `guardianPhone`)
  - `classes/access.ts`: `type ClassRole = 'admin' | 'class_teacher' | 'subject_teacher'`; `type ClassRecord = { id: string; schoolId: string; name: string; academicYear: string | null; classTeacherId: string | null; archived: boolean }`; `classRoleFor(admin, ctx: AccountContext, classId: string): Promise<{ klass: ClassRecord; role: ClassRole; school: Membership } | null>`
  - `classes/classes.ts`: `ClassNameTakenError`; `type TeacherName = { userId: string; fullName: string }`; `schoolTeacherNames(supabase, schoolId): Promise<TeacherName[]>`; `type ClassSummary = { id: string; name: string; academicYear: string | null; classTeacherId: string | null; classTeacherName: string | null; studentCount: number; mySubjects: string[] }`; `createClass(admin, schoolId: string, input: ClassInput): Promise<string>`; `updateClass(admin, klass: { id: string; schoolId: string }, input: ClassInput): Promise<void>`; `listClasses(supabase, schoolId: string, userId: string): Promise<ClassSummary[]>`
  - `classes/subjects.ts`: `SubjectTakenError`, `SubjectNotFoundError`; `type SubjectRow = { id: string; subject: string; teacherId: string; teacherName: string | null }`; `listSubjects(supabase, klass: { id: string; schoolId: string }): Promise<SubjectRow[]>`; `addSubject(admin, klass: { id: string; schoolId: string }, input: SubjectInput): Promise<string>`; `removeSubject(admin, classId: string, subjectId: string): Promise<void>`

- [ ] **Step 1: Write the failing unit tests**

Add `guardianUsernameBase` and `studentUsernameBase` to the `@/lib/accounts/credentials` import at the top of `tests/unit/credentials.test.ts`, then append:

```ts
describe('student and guardian username bases', () => {
  it('uses the first name and the last word of the class name', () => {
    expect(studentUsernameBase('Ali Khan', 'Grade 7B')).toBe('ali.7b')
    expect(studentUsernameBase('  Muhammad-Abdullah Rehman ', 'Nursery')).toBe('muhammad.abd.nursery')
    expect(guardianUsernameBase('ali.7b')).toBe('ali.7b.parent')
  })

  it('keeps guardian bases within the 30-character username limit', () => {
    const base = studentUsernameBase('Aaaaaaaaaaaaaaaaaaaaaaaa', 'Class Bbbbbbbbbbbbbbbbbbbb')
    expect(guardianUsernameBase(base).length).toBeLessThanOrEqual(30)
    expect(base).not.toMatch(/\.$/)
  })
})
```

```ts
// tests/unit/class-validation.test.ts
import { describe, expect, it } from 'vitest'
import {
  classFromForm, classSchema, studentFromForm, studentSchema, subjectFromForm, subjectSchema,
} from '@/lib/classes/validation'
import { toFieldErrors } from '@/lib/platform/validation'

function form(values: Record<string, string>) {
  const fd = new FormData()
  for (const [k, v] of Object.entries(values)) fd.set(k, v)
  return fd
}
const UUID = '5f0c7d8e-2b1a-4c3d-9e8f-0a1b2c3d4e5f'

describe('classSchema', () => {
  it('trims the name and turns a blank class teacher into null', () => {
    const r = classSchema.safeParse(classFromForm(form({ name: ' Grade 7B ', classTeacherId: '' })))
    expect(r.data).toEqual({ name: 'Grade 7B', classTeacherId: null })
    expect(classSchema.safeParse(classFromForm(form({ name: 'Grade 8', classTeacherId: UUID }))).data)
      .toEqual({ name: 'Grade 8', classTeacherId: UUID })
  })

  it('asks for a name and a valid teacher', () => {
    const r = classSchema.safeParse(classFromForm(form({ name: ' ', classTeacherId: 'nope' })))
    expect(toFieldErrors(r.error!)).toEqual({ name: 'Enter the class name', classTeacherId: 'Choose a teacher' })
  })
})

describe('subjectSchema', () => {
  it('requires a subject and a teacher', () => {
    const r = subjectSchema.safeParse(subjectFromForm(form({ subject: '', teacherId: '' })))
    expect(toFieldErrors(r.error!)).toEqual({ subject: 'Enter the subject', teacherId: 'Choose a teacher' })
    expect(subjectSchema.safeParse(subjectFromForm(form({ subject: ' Maths ', teacherId: UUID }))).data)
      .toEqual({ subject: 'Maths', teacherId: UUID })
  })
})

describe('studentSchema', () => {
  it('requires name and roll number; guardian details are optional', () => {
    const ok = studentSchema.safeParse(
      studentFromForm(form({ fullName: ' Ali Khan ', rollNo: ' 07 ', guardianName: '', guardianPhone: '' })),
    )
    expect(ok.data).toEqual({ fullName: 'Ali Khan', rollNo: '07', guardianName: null, guardianPhone: null })

    const bad = studentSchema.safeParse(
      studentFromForm(form({ fullName: '', rollNo: '', guardianName: 'Imran Khan', guardianPhone: '0300' })),
    )
    expect(toFieldErrors(bad.error!)).toEqual({ fullName: "Enter the student's name", rollNo: 'Enter the roll number' })
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run tests/unit/credentials.test.ts tests/unit/class-validation.test.ts`
Expected: FAIL — `studentUsernameBase is not a function` and cannot resolve `@/lib/classes/validation`.

- [ ] **Step 3: Implement the username bases and validation**

Append to `src/lib/accounts/credentials.ts`:

```ts
const clip = (local: string, max: number) => local.slice(0, max).replace(/\.+$/g, '') || 'user'

/** `Ali Khan` in `Grade 7B` → `ali.7b`; parts are clipped so the guardian base stays within 30 characters. */
export function studentUsernameBase(studentName: string, className: string): string {
  const first = studentName.trim().split(/\s+/)[0] ?? ''
  const words = className.trim().split(/\s+/)
  const section = words[words.length - 1] ?? ''
  return `${clip(usernameLocal(first), 12)}.${clip(usernameLocal(section), 10)}`
}

export function guardianUsernameBase(studentBase: string): string {
  return `${studentBase}.parent`
}
```

```ts
// src/lib/classes/validation.ts
import { z } from 'zod'
import { optionalText } from '@/lib/platform/validation'

const blankToNullUuid = (message: string) =>
  z
    .string()
    .trim()
    .refine((v) => v === '' || z.uuid().safeParse(v).success, message)
    .transform((v) => (v === '' ? null : v))

export const classSchema = z.object({
  name: z.string().trim().min(1, 'Enter the class name').max(60, 'Use at most 60 characters'),
  classTeacherId: blankToNullUuid('Choose a teacher'),
})

export const subjectSchema = z.object({
  subject: z.string().trim().min(1, 'Enter the subject').max(60, 'Use at most 60 characters'),
  teacherId: z.string().trim().refine((v) => z.uuid().safeParse(v).success, 'Choose a teacher'),
})

export const studentSchema = z.object({
  fullName: z.string().trim().min(1, "Enter the student's name").max(120),
  rollNo: z.string().trim().min(1, 'Enter the roll number').max(20, 'Use at most 20 characters'),
  guardianName: optionalText(120),
  guardianPhone: optionalText(30),
})

export type ClassInput = z.infer<typeof classSchema>
export type SubjectInput = z.infer<typeof subjectSchema>
export type StudentInput = z.infer<typeof studentSchema>

const text = (fd: FormData, key: string) => String(fd.get(key) ?? '')

export function classFromForm(fd: FormData): unknown {
  return { name: text(fd, 'name'), classTeacherId: text(fd, 'classTeacherId') }
}

export function subjectFromForm(fd: FormData): unknown {
  return { subject: text(fd, 'subject'), teacherId: text(fd, 'teacherId') }
}

export function studentFromForm(fd: FormData): unknown {
  return {
    fullName: text(fd, 'fullName'),
    rollNo: text(fd, 'rollNo'),
    guardianName: text(fd, 'guardianName'),
    guardianPhone: text(fd, 'guardianPhone'),
  }
}
```

- [ ] **Step 4: Run the unit tests to verify they pass**

Run: `npx vitest run tests/unit/credentials.test.ts tests/unit/class-validation.test.ts`
Expected: PASS.

- [ ] **Step 5: Write the failing DB tests**

```ts
// tests/db/classes.test.ts
import { afterAll, describe, expect, it } from 'vitest'
import {
  addMember, adminClient, cleanupTestData, createTestClass, createTestSchool, createTestStudent, createTestUser, signInAs,
} from './helpers'
import { classRoleFor } from '@/lib/classes/access'
import { ClassNameTakenError, createClass, listClasses, updateClass } from '@/lib/classes/classes'
import { addSubject, listSubjects, removeSubject, SubjectNotFoundError, SubjectTakenError } from '@/lib/classes/subjects'
import { NotSchoolTeacherError } from '@/lib/school/teachers'
import type { AccountContext, Role } from '@/lib/auth/home-path'

afterAll(cleanupTestData)

function ctx(userId: string, memberships: { schoolId: string; role: Role; status?: 'active' | 'suspended' }[]): AccountContext {
  return {
    userId, fullName: 'Test', isSuperAdmin: false, mustChangePassword: false,
    memberships: memberships.map((m) => ({
      schoolId: m.schoolId, schoolName: 'School', schoolSlug: 'school', schoolStatus: m.status ?? 'active',
      role: m.role, canCreateClasses: false,
    })),
  }
}

async function schoolWithTeachers() {
  const school = await createTestSchool()
  await adminClient().from('schools').update({ academic_year: '2026-27' }).eq('id', school.id)
  const admin = await createTestUser({ fullName: 'Admin' })
  const t1 = await createTestUser({ fullName: 'Bilal Teacher' })
  const t2 = await createTestUser({ fullName: 'Asma Teacher' })
  await addMember(school.id, admin.id, 'admin')
  await addMember(school.id, t1.id, 'teacher')
  await addMember(school.id, t2.id, 'teacher')
  return { school, admin, t1, t2 }
}

describe('createClass / updateClass', () => {
  it('creates a class with the school academic year and a class teacher', async () => {
    const { school, t1 } = await schoolWithTeachers()
    const id = await createClass(adminClient(), school.id, { name: 'Grade 7B', classTeacherId: t1.id })
    const { data } = await adminClient()
      .from('classes').select('school_id, name, academic_year, class_teacher_id, archived').eq('id', id).single()
    expect(data).toEqual({ school_id: school.id, name: 'Grade 7B', academic_year: '2026-27', class_teacher_id: t1.id, archived: false })
  })

  it('rejects duplicate names and class teachers who are not teachers here', async () => {
    const { school } = await schoolWithTeachers()
    await createClass(adminClient(), school.id, { name: 'Grade 7B', classTeacherId: null })
    await expect(createClass(adminClient(), school.id, { name: 'grade 7b', classTeacherId: null }))
      .rejects.toBeInstanceOf(ClassNameTakenError)

    const other = await schoolWithTeachers()
    await expect(createClass(adminClient(), school.id, { name: 'Grade 9', classTeacherId: other.t1.id }))
      .rejects.toBeInstanceOf(NotSchoolTeacherError)
  })

  it('renames a class and changes its class teacher', async () => {
    const { school, t1, t2 } = await schoolWithTeachers()
    const id = await createClass(adminClient(), school.id, { name: 'Grade 7B', classTeacherId: t1.id })
    await createClass(adminClient(), school.id, { name: 'Grade 8', classTeacherId: null })

    await updateClass(adminClient(), { id, schoolId: school.id }, { name: 'Grade 7 Blue', classTeacherId: t2.id })
    const { data } = await adminClient().from('classes').select('name, class_teacher_id').eq('id', id).single()
    expect(data).toEqual({ name: 'Grade 7 Blue', class_teacher_id: t2.id })

    await expect(updateClass(adminClient(), { id, schoolId: school.id }, { name: 'Grade 8', classTeacherId: null }))
      .rejects.toBeInstanceOf(ClassNameTakenError)
  })
})

describe('classRoleFor', () => {
  it('resolves admin, class teacher, subject teacher, or no access', async () => {
    const { school, admin, t1, t2 } = await schoolWithTeachers()
    const klass = await createTestClass(school.id, { classTeacherId: t1.id })
    const outsider = await createTestUser()
    await addMember(school.id, outsider.id, 'teacher')
    const a = adminClient()

    expect((await classRoleFor(a, ctx(admin.id, [{ schoolId: school.id, role: 'admin' }]), klass.id))?.role).toBe('admin')
    expect((await classRoleFor(a, ctx(t1.id, [{ schoolId: school.id, role: 'teacher' }]), klass.id))?.role).toBe('class_teacher')
    expect(await classRoleFor(a, ctx(t2.id, [{ schoolId: school.id, role: 'teacher' }]), klass.id)).toBeNull()

    await addSubject(a, { id: klass.id, schoolId: school.id }, { subject: 'Maths', teacherId: t2.id })
    const subjectRole = await classRoleFor(a, ctx(t2.id, [{ schoolId: school.id, role: 'teacher' }]), klass.id)
    expect(subjectRole).toMatchObject({ role: 'subject_teacher', klass: { id: klass.id, schoolId: school.id }, school: { schoolId: school.id } })

    const otherSchool = await createTestSchool()
    expect(await classRoleFor(a, ctx(admin.id, [{ schoolId: otherSchool.id, role: 'admin' }]), klass.id)).toBeNull()
    expect(await classRoleFor(a, ctx(admin.id, [{ schoolId: school.id, role: 'admin', status: 'suspended' }]), klass.id)).toBeNull()
    expect(await classRoleFor(a, ctx(admin.id, [{ schoolId: school.id, role: 'student' }]), klass.id)).toBeNull()
    expect(await classRoleFor(a, ctx(admin.id, [{ schoolId: school.id, role: 'admin' }]), '00000000-0000-4000-8000-000000000000')).toBeNull()
  })
})

describe('listClasses', () => {
  it('lists what RLS allows, with student counts, class teacher names and my subjects', async () => {
    const { school, admin, t1, t2 } = await schoolWithTeachers()
    const c7 = await createTestClass(school.id, { name: 'Grade 7B', classTeacherId: t1.id })
    const c10 = await createTestClass(school.id, { name: 'Grade 10' })
    await addSubject(adminClient(), { id: c10.id, schoolId: school.id }, { subject: 'Maths', teacherId: t1.id })
    await addSubject(adminClient(), { id: c10.id, schoolId: school.id }, { subject: 'Art', teacherId: t1.id })
    await createTestStudent(school.id, c7.id, { rollNo: '1' })
    await createTestStudent(school.id, c7.id, { rollNo: '2' })

    const asTeacher = await listClasses(await signInAs(t1), school.id, t1.id)
    expect(asTeacher).toEqual([
      { id: c7.id, name: 'Grade 7B', academicYear: null, classTeacherId: t1.id, classTeacherName: 'Bilal Teacher', studentCount: 2, mySubjects: [] },
      { id: c10.id, name: 'Grade 10', academicYear: null, classTeacherId: null, classTeacherName: null, studentCount: 0, mySubjects: ['Art', 'Maths'] },
    ])

    expect(await listClasses(await signInAs(t2), school.id, t2.id)).toEqual([])
    expect((await listClasses(await signInAs(admin), school.id, admin.id)).map((c) => c.name)).toEqual(['Grade 7B', 'Grade 10'])
  })
})

describe('subjects', () => {
  it('adds, lists and removes subjects with checks', async () => {
    const { school, t1, t2 } = await schoolWithTeachers()
    const klass = await createTestClass(school.id, { classTeacherId: t1.id })
    const k = { id: klass.id, schoolId: school.id }

    const mathsId = await addSubject(adminClient(), k, { subject: 'Maths', teacherId: t2.id })
    await addSubject(adminClient(), k, { subject: 'English', teacherId: t1.id })
    await expect(addSubject(adminClient(), k, { subject: 'maths', teacherId: t1.id })).rejects.toBeInstanceOf(SubjectTakenError)

    const outsider = (await schoolWithTeachers()).t1
    await expect(addSubject(adminClient(), k, { subject: 'Art', teacherId: outsider.id })).rejects.toBeInstanceOf(NotSchoolTeacherError)

    expect(await listSubjects(await signInAs(t1), k)).toEqual([
      { id: expect.any(String), subject: 'English', teacherId: t1.id, teacherName: 'Bilal Teacher' },
      { id: mathsId, subject: 'Maths', teacherId: t2.id, teacherName: 'Asma Teacher' },
    ])

    await removeSubject(adminClient(), klass.id, mathsId)
    await expect(removeSubject(adminClient(), klass.id, mathsId)).rejects.toBeInstanceOf(SubjectNotFoundError)
    expect((await listSubjects(await signInAs(t1), k)).map((s) => s.subject)).toEqual(['English'])
  })
})
```

- [ ] **Step 6: Run them to verify they fail**

Run: `npx vitest run tests/db/classes.test.ts`
Expected: FAIL — cannot resolve `@/lib/classes/access`.

- [ ] **Step 7: Export `assertActiveTeacher`**

In `src/lib/school/teachers.ts`, change `async function assertActiveTeacher(` to `export async function assertActiveTeacher(` and give it the return type `: Promise<void>`. No behaviour change.

- [ ] **Step 8: Implement `access.ts`**

```ts
// src/lib/classes/access.ts
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { AccountContext, Membership } from '@/lib/auth/home-path'

export type ClassRole = 'admin' | 'class_teacher' | 'subject_teacher'

export type ClassRecord = {
  id: string
  schoolId: string
  name: string
  academicYear: string | null
  classTeacherId: string | null
  archived: boolean
}

/**
 * How the signed-in account may act on a class, decided from the class row (loaded with the secret key)
 * and the account's active memberships. Returns null when they have no access.
 */
export async function classRoleFor(
  admin: SupabaseClient,
  ctx: AccountContext,
  classId: string,
): Promise<{ klass: ClassRecord; role: ClassRole; school: Membership } | null> {
  const { data, error } = await admin
    .from('classes')
    .select('id, school_id, name, academic_year, class_teacher_id, archived')
    .eq('id', classId)
    .maybeSingle()
  if (error) throw error
  if (!data) return null

  const klass: ClassRecord = {
    id: data.id,
    schoolId: data.school_id,
    name: data.name,
    academicYear: data.academic_year,
    classTeacherId: data.class_teacher_id,
    archived: data.archived,
  }
  const school = ctx.memberships.find((m) => m.schoolId === klass.schoolId && m.schoolStatus === 'active')
  if (!school) return null
  if (school.role === 'admin') return { klass, role: 'admin', school }
  if (school.role !== 'teacher') return null
  if (klass.classTeacherId === ctx.userId) return { klass, role: 'class_teacher', school }

  const { data: subjects, error: sErr } = await admin
    .from('class_subjects')
    .select('id')
    .eq('class_id', classId)
    .eq('teacher_id', ctx.userId)
    .limit(1)
  if (sErr) throw sErr
  return subjects.length > 0 ? { klass, role: 'subject_teacher', school } : null
}
```

- [ ] **Step 9: Implement `classes.ts`**

```ts
// src/lib/classes/classes.ts
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { assertActiveTeacher } from '@/lib/school/teachers'
import type { ClassInput } from './validation'

export class ClassNameTakenError extends Error {
  constructor(name: string) {
    super(`A class named "${name}" already exists`)
  }
}

export type TeacherName = { userId: string; fullName: string }

export type ClassSummary = {
  id: string
  name: string
  academicYear: string | null
  classTeacherId: string | null
  classTeacherName: string | null
  studentCount: number
  mySubjects: string[]
}

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })

/** Active teachers of the school; empty unless the caller is an admin or teacher there. */
export async function schoolTeacherNames(supabase: SupabaseClient, schoolId: string): Promise<TeacherName[]> {
  const { data, error } = await supabase.rpc('school_teachers', { p_school: schoolId })
  if (error) throw error
  return (data as { user_id: string; full_name: string }[]).map((r) => ({ userId: r.user_id, fullName: r.full_name }))
}

export async function createClass(admin: SupabaseClient, schoolId: string, input: ClassInput): Promise<string> {
  if (input.classTeacherId) await assertActiveTeacher(admin, schoolId, input.classTeacherId)
  const { data: school, error: sErr } = await admin.from('schools').select('academic_year').eq('id', schoolId).single()
  if (sErr) throw sErr

  const { data, error } = await admin
    .from('classes')
    .insert({
      school_id: schoolId,
      name: input.name,
      class_teacher_id: input.classTeacherId,
      academic_year: school.academic_year,
    })
    .select('id')
    .single()
  if (error) {
    if (error.code === '23505') throw new ClassNameTakenError(input.name)
    throw error
  }
  return data.id
}

export async function updateClass(
  admin: SupabaseClient,
  klass: { id: string; schoolId: string },
  input: ClassInput,
): Promise<void> {
  if (input.classTeacherId) await assertActiveTeacher(admin, klass.schoolId, input.classTeacherId)
  const { error } = await admin
    .from('classes')
    .update({ name: input.name, class_teacher_id: input.classTeacherId })
    .eq('id', klass.id)
    .eq('school_id', klass.schoolId)
  if (error) {
    if (error.code === '23505') throw new ClassNameTakenError(input.name)
    throw error
  }
}

/** Reads with the caller's session, so RLS returns only the classes they may see. */
export async function listClasses(supabase: SupabaseClient, schoolId: string, userId: string): Promise<ClassSummary[]> {
  const { data: classes, error } = await supabase
    .from('classes')
    .select('id, name, academic_year, class_teacher_id')
    .eq('school_id', schoolId)
    .eq('archived', false)
  if (error) throw error
  if (classes.length === 0) return []

  const classIds = classes.map((c) => c.id as string)
  const [counts, mySubjects, teachers] = await Promise.all([
    Promise.all(
      classIds.map(async (id) => {
        const { count, error: cErr } = await supabase
          .from('students')
          .select('id', { count: 'exact', head: true })
          .eq('class_id', id)
          .eq('active', true)
        if (cErr) throw cErr
        return [id, count ?? 0] as const
      }),
    ),
    supabase.from('class_subjects').select('class_id, subject').in('class_id', classIds).eq('teacher_id', userId),
    schoolTeacherNames(supabase, schoolId),
  ])
  if (mySubjects.error) throw mySubjects.error

  const countById = new Map(counts)
  const teacherById = new Map(teachers.map((t) => [t.userId, t.fullName]))
  return classes
    .map((c) => ({
      id: c.id as string,
      name: c.name as string,
      academicYear: c.academic_year as string | null,
      classTeacherId: c.class_teacher_id as string | null,
      classTeacherName: c.class_teacher_id ? (teacherById.get(c.class_teacher_id) ?? null) : null,
      studentCount: countById.get(c.id) ?? 0,
      mySubjects: mySubjects.data
        .filter((s) => s.class_id === c.id)
        .map((s) => s.subject as string)
        .sort(byName),
    }))
    .sort((a, b) => byName(a.name, b.name))
}
```

- [ ] **Step 10: Implement `subjects.ts`**

```ts
// src/lib/classes/subjects.ts
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { assertActiveTeacher } from '@/lib/school/teachers'
import { schoolTeacherNames } from './classes'
import type { SubjectInput } from './validation'

export class SubjectTakenError extends Error {
  constructor(subject: string) {
    super(`This class already has ${subject}`)
  }
}

export class SubjectNotFoundError extends Error {
  constructor() {
    super('That subject was not found in this class')
  }
}

export type SubjectRow = { id: string; subject: string; teacherId: string; teacherName: string | null }

/** Reads with the caller's session (RLS). */
export async function listSubjects(
  supabase: SupabaseClient,
  klass: { id: string; schoolId: string },
): Promise<SubjectRow[]> {
  const [{ data, error }, teachers] = await Promise.all([
    supabase.from('class_subjects').select('id, subject, teacher_id').eq('class_id', klass.id),
    schoolTeacherNames(supabase, klass.schoolId),
  ])
  if (error) throw error
  const names = new Map(teachers.map((t) => [t.userId, t.fullName]))
  return data
    .map((r) => ({
      id: r.id as string,
      subject: r.subject as string,
      teacherId: r.teacher_id as string,
      teacherName: names.get(r.teacher_id) ?? null,
    }))
    .sort((a, b) => a.subject.localeCompare(b.subject, undefined, { sensitivity: 'base' }))
}

export async function addSubject(
  admin: SupabaseClient,
  klass: { id: string; schoolId: string },
  input: SubjectInput,
): Promise<string> {
  await assertActiveTeacher(admin, klass.schoolId, input.teacherId)
  const { data, error } = await admin
    .from('class_subjects')
    .insert({ school_id: klass.schoolId, class_id: klass.id, subject: input.subject, teacher_id: input.teacherId })
    .select('id')
    .single()
  if (error) {
    if (error.code === '23505') throw new SubjectTakenError(input.subject)
    throw error
  }
  return data.id
}

export async function removeSubject(admin: SupabaseClient, classId: string, subjectId: string): Promise<void> {
  const { data, error } = await admin
    .from('class_subjects')
    .delete()
    .eq('id', subjectId)
    .eq('class_id', classId)
    .select('id')
  if (error) throw error
  if (data.length === 0) throw new SubjectNotFoundError()
}
```

- [ ] **Step 11: Run the tests to verify they pass**

Run: `npx vitest run tests/db/classes.test.ts` → Expected: PASS, 6 tests.
Run: `npm test`, `npm run typecheck`, `npm run lint` → Expected: all pass, no errors or warnings.

- [ ] **Step 12: Commit**

```bash
git add src tests
git commit -m "feat: class, subject and class-access services"
```

---

### Task 3: Student and guardian account services

**Files:**
- Create: `src/lib/students/add-student.ts`, `src/lib/students/students.ts`, `tests/db/students.test.ts`

**Interfaces:**
- Consumes: Task 1 tables and helpers; Task 2 `studentUsernameBase`, `guardianUsernameBase`, `StudentInput`; Plan 2 `addMember`, `MemberResult`, `resetPassword`, `assertResettableBySchool`, `bestEffort`; Plan 1 `resolveLoginEmail`
- Produces:
  - `add-student.ts`: `type SlipAccount = { fullName: string; login: string; temporaryPassword: string }`; `type StudentSlip = { studentId: string; rollNo: string; className: string; student: SlipAccount; guardian: SlipAccount }`; class `RollNoTakenError`; `assertRollNoFree(admin, classId: string, rollNo: string): Promise<void>`; `addStudent(admin, klass: { id: string; schoolId: string; name: string }, schoolSlug: string, input: StudentInput, accountDomain: string): Promise<StudentSlip>`
  - `students.ts`: `type StudentRow = { id: string; userId: string; fullName: string; rollNo: string; login: string; guardian: { userId: string; fullName: string; login: string } | null }`; classes `StudentNotInClassError`, `NoGuardianError`; `listClassStudents(supabase, classId: string): Promise<StudentRow[]>`; `removeStudent(admin, classId: string, studentId: string): Promise<void>`; `resetStudentPassword(admin, classId: string, studentId: string): Promise<{ login: string; temporaryPassword: string }>`; `resetGuardianPassword(admin, classId: string, studentId: string): Promise<{ login: string; temporaryPassword: string }>`

- [ ] **Step 1: Write the failing DB tests**

```ts
// tests/db/students.test.ts
import { afterAll, describe, expect, it } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import {
  addMember, adminClient, cleanupTestData, createTestClass, createTestSchool, createTestUser, signInAs,
} from './helpers'
import { addStudent, RollNoTakenError } from '@/lib/students/add-student'
import {
  listClassStudents, removeStudent, resetGuardianPassword, resetStudentPassword, StudentNotInClassError,
} from '@/lib/students/students'
import { resolveLoginEmail } from '@/lib/auth/login-identifier'

const DOMAIN = process.env.ACCOUNT_EMAIL_DOMAIN!
afterAll(cleanupTestData)

async function canSignIn(login: string, password: string) {
  const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false },
  })
  const { error } = await client.auth.signInWithPassword({ email: resolveLoginEmail(login, DOMAIN)!.email, password })
  return error === null
}

async function setup() {
  const school = await createTestSchool()
  const teacher = await createTestUser({ fullName: 'Class Teacher' })
  await addMember(school.id, teacher.id, 'teacher')
  const created = await createTestClass(school.id, { name: 'Grade 7B', classTeacherId: teacher.id })
  const klass = { id: created.id, schoolId: school.id, name: created.name }
  const add = (fullName: string, rollNo: string, guardian: { name?: string; phone?: string } = {}) =>
    addStudent(adminClient(), klass, school.slug, {
      fullName, rollNo, guardianName: guardian.name ?? null, guardianPhone: guardian.phone ?? null,
    }, DOMAIN)
  return { school, teacher, klass, add }
}

async function membershipActive(schoolId: string, userId: string) {
  const { data } = await adminClient().from('memberships').select('active').eq('school_id', schoolId).eq('user_id', userId).single()
  return data?.active
}

describe('addStudent', () => {
  it('creates a student and a guardian account, linked, with slip logins that work', async () => {
    const { school, klass, add } = await setup()
    const slip = await add('Ali Khan', '1')

    expect(slip).toMatchObject({
      rollNo: '1',
      className: 'Grade 7B',
      student: { fullName: 'Ali Khan', login: `ali.7b@${school.slug}` },
      guardian: { fullName: 'Guardian of Ali Khan', login: `ali.7b.parent@${school.slug}` },
    })
    expect(await canSignIn(slip.student.login, slip.student.temporaryPassword)).toBe(true)
    expect(await canSignIn(slip.guardian.login, slip.guardian.temporaryPassword)).toBe(true)

    const { data: student } = await adminClient()
      .from('students').select('school_id, class_id, user_id, full_name, roll_no, active').eq('id', slip.studentId).single()
    expect(student).toMatchObject({ school_id: school.id, class_id: klass.id, full_name: 'Ali Khan', roll_no: '1', active: true })

    const { data: link } = await adminClient()
      .from('guardian_students').select('guardian_user_id').eq('student_id', slip.studentId).single()
    const { data: roles } = await adminClient()
      .from('memberships').select('user_id, role').eq('school_id', school.id).in('user_id', [student!.user_id, link!.guardian_user_id])
    expect(new Set(roles!.map((r) => r.role))).toEqual(new Set(['student', 'guardian']))
  })

  it('uses the given guardian name and phone, and numbers repeated usernames', async () => {
    const { school, add } = await setup()
    await add('Ali Khan', '1')
    const second = await add('Ali Raza', '2', { name: 'Imran Raza', phone: '0300 1112223' })
    expect(second.student.login).toBe(`ali.7b2@${school.slug}`)
    expect(second.guardian).toMatchObject({ fullName: 'Imran Raza', login: `ali.7b.parent2@${school.slug}` })

    const { data } = await adminClient().from('profiles').select('phone').eq('username', second.guardian.login).single()
    expect(data?.phone).toBe('0300 1112223')
  })

  it('refuses a roll number already used in the class, without creating accounts', async () => {
    const { school, add } = await setup()
    await add('Sara Ahmed', 'A1')
    await expect(add('Sana Ahmed', 'a1')).rejects.toBeInstanceOf(RollNoTakenError)

    const { count } = await adminClient()
      .from('profiles').select('id', { count: 'exact', head: true }).like('username', `%@${school.slug}`)
    expect(count).toBe(2)
  })
})

describe('listClassStudents', () => {
  it('lists active students with guardian logins for the class teacher, sorted by roll number', async () => {
    const { teacher, klass, add } = await setup()
    const ten = await add('Zain Ali', '10')
    const two = await add('Hamza Ali', '2')

    const rows = await listClassStudents(await signInAs(teacher), klass.id)
    expect(rows.map((r) => [r.rollNo, r.fullName, r.login, r.guardian?.login])).toEqual([
      ['2', 'Hamza Ali', two.student.login, two.guardian.login],
      ['10', 'Zain Ali', ten.student.login, ten.guardian.login],
    ])
  })
})

describe('removeStudent', () => {
  it('deactivates the student, and the guardian once they have no other active child', async () => {
    const { school, klass, add } = await setup()
    const first = await add('Ali Khan', '1')
    const sibling = await add('Aisha Khan', '2')

    const guardianOf = async (studentId: string) =>
      (await adminClient().from('guardian_students').select('guardian_user_id').eq('student_id', studentId).single()).data!.guardian_user_id as string
    const userOf = async (studentId: string) =>
      (await adminClient().from('students').select('user_id').eq('id', studentId).single()).data!.user_id as string

    // Link the sibling to the first guardian, as Plan 4's sibling linking will
    const guardianId = await guardianOf(first.studentId)
    await adminClient().from('guardian_students').update({ guardian_user_id: guardianId }).eq('student_id', sibling.studentId)

    await removeStudent(adminClient(), klass.id, first.studentId)
    expect(await membershipActive(school.id, await userOf(first.studentId))).toBe(false)
    expect(await membershipActive(school.id, guardianId)).toBe(true)

    await removeStudent(adminClient(), klass.id, sibling.studentId)
    expect(await membershipActive(school.id, guardianId)).toBe(false)

    await expect(removeStudent(adminClient(), klass.id, first.studentId)).rejects.toBeInstanceOf(StudentNotInClassError)
    await expect(add('New Ali', '1')).resolves.toMatchObject({ rollNo: '1' })
  })
})

describe('password resets', () => {
  it('resets student and guardian passwords for students of the class only', async () => {
    const { school, add, klass } = await setup()
    const slip = await add('Ali Khan', '1')

    const student = await resetStudentPassword(adminClient(), klass.id, slip.studentId)
    expect(student.login).toBe(slip.student.login)
    expect(await canSignIn(student.login, student.temporaryPassword)).toBe(true)

    const guardian = await resetGuardianPassword(adminClient(), klass.id, slip.studentId)
    expect(guardian.login).toBe(slip.guardian.login)
    expect(await canSignIn(guardian.login, guardian.temporaryPassword)).toBe(true)

    const otherClass = await createTestClass(school.id)
    await expect(resetStudentPassword(adminClient(), otherClass.id, slip.studentId)).rejects.toBeInstanceOf(StudentNotInClassError)
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run tests/db/students.test.ts`
Expected: FAIL — cannot resolve `@/lib/students/add-student`.

- [ ] **Step 3: Implement `add-student.ts`**

```ts
// src/lib/students/add-student.ts
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { addMember, type MemberResult } from '@/lib/accounts/add-member'
import { bestEffort } from '@/lib/accounts/best-effort'
import { guardianUsernameBase, studentUsernameBase } from '@/lib/accounts/credentials'
import type { StudentInput } from '@/lib/classes/validation'

export type SlipAccount = { fullName: string; login: string; temporaryPassword: string }

export type StudentSlip = {
  studentId: string
  rollNo: string
  className: string
  student: SlipAccount
  guardian: SlipAccount
}

export class RollNoTakenError extends Error {
  constructor(rollNo: string) {
    super(`Roll number ${rollNo} is already used in this class`)
  }
}

function issued(r: MemberResult): SlipAccount {
  // Accounts without an email are always new, so a temporary password is always issued
  if (r.temporaryPassword === null) throw new Error(`Expected a new account for ${r.login}`)
  return { fullName: r.fullName, login: r.login, temporaryPassword: r.temporaryPassword }
}

export async function assertRollNoFree(admin: SupabaseClient, classId: string, rollNo: string): Promise<void> {
  const { data, error } = await admin.from('students').select('roll_no').eq('class_id', classId).eq('active', true)
  if (error) throw error
  if (data.some((s) => String(s.roll_no).toLowerCase() === rollNo.toLowerCase())) throw new RollNoTakenError(rollNo)
}

export async function addStudent(
  admin: SupabaseClient,
  klass: { id: string; schoolId: string; name: string },
  schoolSlug: string,
  input: StudentInput,
  accountDomain: string,
): Promise<StudentSlip> {
  await assertRollNoFree(admin, klass.id, input.rollNo)
  const base = studentUsernameBase(input.fullName, klass.name)
  const createdUserIds: string[] = []

  try {
    const studentAccount = await addMember(
      admin,
      {
        schoolId: klass.schoolId, schoolSlug, role: 'student',
        fullName: input.fullName, email: null, phone: null, usernameBase: base,
      },
      accountDomain,
    )
    createdUserIds.push(studentAccount.userId)

    const guardianAccount = await addMember(
      admin,
      {
        schoolId: klass.schoolId, schoolSlug, role: 'guardian',
        fullName: input.guardianName ?? `Guardian of ${input.fullName}`,
        email: null, phone: input.guardianPhone, usernameBase: guardianUsernameBase(base),
      },
      accountDomain,
    )
    createdUserIds.push(guardianAccount.userId)

    const { data: row, error } = await admin
      .from('students')
      .insert({
        school_id: klass.schoolId,
        class_id: klass.id,
        user_id: studentAccount.userId,
        full_name: input.fullName,
        roll_no: input.rollNo,
      })
      .select('id')
      .single()
    if (error) {
      if (error.code === '23505') throw new RollNoTakenError(input.rollNo)
      throw error
    }

    const { error: linkErr } = await admin
      .from('guardian_students')
      .insert({ school_id: klass.schoolId, guardian_user_id: guardianAccount.userId, student_id: row.id })
    if (linkErr) throw linkErr

    return {
      studentId: row.id,
      rollNo: input.rollNo,
      className: klass.name,
      student: issued(studentAccount),
      guardian: issued(guardianAccount),
    }
  } catch (e) {
    // Deleting the auth users cascades to profiles, memberships, the student row and the guardian link
    for (const userId of createdUserIds) {
      await bestEffort(`delete auth user ${userId}`, () => admin.auth.admin.deleteUser(userId))
    }
    throw e
  }
}
```

- [ ] **Step 4: Implement `students.ts`**

```ts
// src/lib/students/students.ts
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { assertResettableBySchool, resetPassword } from '@/lib/accounts/security'

export type StudentRow = {
  id: string
  userId: string
  fullName: string
  rollNo: string
  login: string
  guardian: { userId: string; fullName: string; login: string } | null
}

export class StudentNotInClassError extends Error {
  constructor() {
    super('That student is not in this class')
  }
}

export class NoGuardianError extends Error {
  constructor() {
    super('This student has no guardian account')
  }
}

/** Reads with the caller's session (RLS: admins and teachers of the class). */
export async function listClassStudents(supabase: SupabaseClient, classId: string): Promise<StudentRow[]> {
  const { data: students, error } = await supabase
    .from('students')
    .select('id, user_id, full_name, roll_no')
    .eq('class_id', classId)
    .eq('active', true)
  if (error) throw error
  if (students.length === 0) return []

  const { data: links, error: lErr } = await supabase
    .from('guardian_students')
    .select('student_id, guardian_user_id')
    .in('student_id', students.map((s) => s.id))
  if (lErr) throw lErr

  const userIds = [...new Set([...students.map((s) => s.user_id), ...links.map((l) => l.guardian_user_id)])]
  const { data: profiles, error: pErr } = await supabase
    .from('profiles')
    .select('id, full_name, email, username')
    .in('id', userIds)
  if (pErr) throw pErr

  const profileById = new Map(profiles.map((p) => [p.id as string, p]))
  const guardianByStudent = new Map(links.map((l) => [l.student_id as string, l.guardian_user_id as string]))
  const loginOf = (id: string) => {
    const p = profileById.get(id)
    return p ? ((p.email ?? p.username) as string) : ''
  }

  return students
    .map((s) => {
      const guardianId = guardianByStudent.get(s.id)
      const guardianProfile = guardianId ? profileById.get(guardianId) : undefined
      return {
        id: s.id as string,
        userId: s.user_id as string,
        fullName: s.full_name as string,
        rollNo: s.roll_no as string,
        login: loginOf(s.user_id),
        guardian: guardianId && guardianProfile
          ? { userId: guardianId, fullName: guardianProfile.full_name as string, login: loginOf(guardianId) }
          : null,
      }
    })
    .sort((a, b) => a.rollNo.localeCompare(b.rollNo, undefined, { numeric: true, sensitivity: 'base' }))
}

async function activeStudentInClass(admin: SupabaseClient, classId: string, studentId: string) {
  const { data, error } = await admin
    .from('students')
    .select('user_id, school_id')
    .eq('id', studentId)
    .eq('class_id', classId)
    .eq('active', true)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new StudentNotInClassError()

  const { data: link, error: lErr } = await admin
    .from('guardian_students')
    .select('guardian_user_id')
    .eq('student_id', studentId)
    .maybeSingle()
  if (lErr) throw lErr
  return {
    userId: data.user_id as string,
    schoolId: data.school_id as string,
    guardianUserId: (link?.guardian_user_id as string | undefined) ?? null,
  }
}

async function deactivateMembership(admin: SupabaseClient, schoolId: string, userId: string) {
  const { error } = await admin.from('memberships').update({ active: false }).eq('school_id', schoolId).eq('user_id', userId)
  if (error) throw error
}

export async function removeStudent(admin: SupabaseClient, classId: string, studentId: string): Promise<void> {
  const student = await activeStudentInClass(admin, classId, studentId)

  const { error } = await admin.from('students').update({ active: false }).eq('id', studentId)
  if (error) throw error
  await deactivateMembership(admin, student.schoolId, student.userId)

  if (student.guardianUserId) {
    const { data: links, error: lErr } = await admin
      .from('guardian_students')
      .select('student_id')
      .eq('guardian_user_id', student.guardianUserId)
    if (lErr) throw lErr
    const otherIds = links.map((l) => l.student_id as string).filter((id) => id !== studentId)

    let hasActiveChild = false
    if (otherIds.length > 0) {
      const { count, error: cErr } = await admin
        .from('students')
        .select('id', { count: 'exact', head: true })
        .in('id', otherIds)
        .eq('active', true)
      if (cErr) throw cErr
      hasActiveChild = (count ?? 0) > 0
    }
    // A guardian with no remaining active child cannot log in (spec §9)
    if (!hasActiveChild) await deactivateMembership(admin, student.schoolId, student.guardianUserId)
  }
}

export async function resetStudentPassword(
  admin: SupabaseClient,
  classId: string,
  studentId: string,
): Promise<{ login: string; temporaryPassword: string }> {
  const student = await activeStudentInClass(admin, classId, studentId)
  await assertResettableBySchool(admin, student.userId, student.schoolId)
  return resetPassword(admin, student.userId)
}

export async function resetGuardianPassword(
  admin: SupabaseClient,
  classId: string,
  studentId: string,
): Promise<{ login: string; temporaryPassword: string }> {
  const student = await activeStudentInClass(admin, classId, studentId)
  if (!student.guardianUserId) throw new NoGuardianError()
  await assertResettableBySchool(admin, student.guardianUserId, student.schoolId)
  return resetPassword(admin, student.guardianUserId)
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run tests/db/students.test.ts` → Expected: PASS, 6 tests.
Run: `npm run typecheck`, `npm run lint` → Expected: no errors or warnings.

- [ ] **Step 6: Commit**

```bash
git add src/lib/students tests/db/students.test.ts
git commit -m "feat: student and guardian accounts, removal and password resets"
```

---

### Task 4: Branded shells, class lists, class pages and subject teachers

**Files:**
- Create: `src/components/school-header.tsx`, `src/components/section-nav.tsx`, `src/lib/classes/guards.ts`, `src/components/classes/form-state.ts`, `src/components/classes/teacher-select.tsx`, `src/components/classes/create-class-form.tsx`, `src/components/classes/class-cards.tsx`, `src/components/classes/class-header.tsx`, `src/components/classes/subjects-panel.tsx`, `src/components/classes/subject-forms.tsx`, `src/components/classes/actions.ts`, `src/app/admin/classes/page.tsx`, `src/app/admin/classes/actions.ts`, `src/app/admin/classes/[id]/layout.tsx`, `src/app/admin/classes/[id]/page.tsx`, `src/app/admin/classes/[id]/edit-class-form.tsx`, `src/app/admin/classes/[id]/subjects/page.tsx`, `src/app/teacher/layout.tsx`, `src/app/teacher/actions.ts`, `src/app/teacher/classes/[id]/layout.tsx`, `src/app/teacher/classes/[id]/page.tsx`, `src/app/teacher/classes/[id]/subjects/page.tsx`
- Modify: `src/app/admin/layout.tsx`, `src/app/teacher/page.tsx` (replace)
- Delete: `src/app/admin/nav.tsx`

**Interfaces:**
- Consumes: Task 2 services and types; Plan 2 `requireSchoolAdmin`, `getSchoolBranding`, `SchoolBranding`, `NotSchoolTeacherError`; Plan 1 `requireAccount`, `requireMember`, `SubmitButton`, `toFieldErrors`
- Produces:
  - `<SchoolHeader branding roleLabel fullName>{nav}</SchoolHeader>` (keeps test ids `school-name`, `school-logo`; hidden when printing)
  - `<SectionNav links={NavLink[]} label />`, `type NavLink = { href: string; label: string; exact?: boolean }`
  - `classes/guards.ts`: `CLASS_MANAGERS`, `CLASS_READERS`, `requireClassRole(classId: string, roles: ClassRole[]): Promise<{ ctx: AccountContext; klass: ClassRecord; role: ClassRole; school: Membership }>` (404 when not allowed)
  - `form-state.ts`: `type FormState = { errors: Record<string, string>; ok: boolean }`, `initialFormState`
  - Routes: `/admin/classes`, `/admin/classes/[id]`, `/admin/classes/[id]/subjects`, `/teacher` (My classes), `/teacher/classes/[id]`, `/teacher/classes/[id]/subjects`
  - UI: class cards `data-testid="class-card"`; class title `data-testid="class-name"`; subject rows `data-testid="subject-row"`; labels `Class name`, `Class teacher (optional)`, `Subject`, `Teacher`; buttons `Create class`, `Assign subject`, `Save class`; tabs `Students`, `Subjects & teachers`; admin nav adds `Classes`; teacher nav `My classes`

- [ ] **Step 1: Shared header and navigation**

```tsx
// src/components/school-header.tsx
import type { SchoolBranding } from '@/lib/school/branding'

export function SchoolHeader(props: {
  branding: SchoolBranding
  roleLabel: string
  fullName: string
  children?: React.ReactNode
}) {
  const { branding } = props
  return (
    <header
      className="border-b border-gray-200 bg-white print:hidden"
      style={{ borderTop: `4px solid ${branding.brandColor}` }}
    >
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          {branding.logoUrl && (
            // Logos are small public Storage images; next/image would need remote host config for each project
            // eslint-disable-next-line @next/next/no-img-element
            <img src={branding.logoUrl} alt="" data-testid="school-logo" className="h-10 w-10 rounded object-contain" />
          )}
          <div className="min-w-0">
            <p className="truncate font-semibold" data-testid="school-name">{branding.name}</p>
            <p className="text-xs text-gray-500">{props.roleLabel}</p>
          </div>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <span className="hidden text-gray-600 sm:inline">{props.fullName}</span>
          <a href="/logout" className="underline">Log out</a>
        </div>
      </div>
      {props.children && <div className="mx-auto max-w-5xl px-4">{props.children}</div>}
    </header>
  )
}
```

```tsx
// src/components/section-nav.tsx
'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

export type NavLink = { href: string; label: string; exact?: boolean }

export function SectionNav({ links, label }: { links: NavLink[]; label: string }) {
  const pathname = usePathname()
  return (
    <nav className="flex flex-wrap gap-1" aria-label={label}>
      {links.map((link) => {
        const active = link.exact
          ? pathname === link.href
          : pathname === link.href || pathname.startsWith(`${link.href}/`)
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? 'page' : undefined}
            className={`border-b-2 px-3 py-2 text-sm font-medium ${
              active ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-600 hover:text-gray-900'
            }`}
          >
            {link.label}
          </Link>
        )
      })}
    </nav>
  )
}
```

- [ ] **Step 2: Use them in the admin layout and add the teacher layout**

Delete `src/app/admin/nav.tsx`. Replace `src/app/admin/layout.tsx` with:

```tsx
// src/app/admin/layout.tsx
import { requireSchoolAdmin } from '@/lib/auth/guards'
import { getSchoolBranding } from '@/lib/school/branding'
import { SchoolHeader } from '@/components/school-header'
import { SectionNav, type NavLink } from '@/components/section-nav'

const LINKS: NavLink[] = [
  { href: '/admin', label: 'Dashboard', exact: true },
  { href: '/admin/teachers', label: 'Teachers' },
  { href: '/admin/classes', label: 'Classes' },
  { href: '/admin/settings', label: 'Settings' },
]

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { ctx, school } = await requireSchoolAdmin()
  const branding = await getSchoolBranding(school.schoolId)

  return (
    <div className="min-h-dvh">
      <SchoolHeader branding={branding} roleLabel="School admin" fullName={ctx.fullName}>
        <SectionNav links={LINKS} label="School admin" />
      </SchoolHeader>
      <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
    </div>
  )
}
```

```tsx
// src/app/teacher/layout.tsx
import { requireMember } from '@/lib/auth/guards'
import { getSchoolBranding } from '@/lib/school/branding'
import { SchoolHeader } from '@/components/school-header'
import { SectionNav, type NavLink } from '@/components/section-nav'

const LINKS: NavLink[] = [{ href: '/teacher', label: 'My classes' }]

export default async function TeacherLayout({ children }: { children: React.ReactNode }) {
  const { ctx, memberships } = await requireMember(['teacher'])
  // Multi-school teachers use their first school, as school admins do (no switcher yet)
  const branding = await getSchoolBranding(memberships[0].schoolId)

  return (
    <div className="min-h-dvh">
      <SchoolHeader branding={branding} roleLabel="Teacher" fullName={ctx.fullName}>
        <SectionNav links={LINKS} label="Teacher" />
      </SchoolHeader>
      <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
    </div>
  )
}
```

- [ ] **Step 3: Class guard and shared form pieces**

```ts
// src/lib/classes/guards.ts
import 'server-only'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { requireAccount } from '@/lib/auth/guards'
import { createAdminClient } from '@/lib/supabase/admin'
import { classRoleFor, type ClassRole } from './access'

export const CLASS_MANAGERS: ClassRole[] = ['admin', 'class_teacher']
export const CLASS_READERS: ClassRole[] = ['admin', 'class_teacher', 'subject_teacher']

/** Guards class pages and actions. Unknown classes and classes the account may not use are a 404. */
export async function requireClassRole(classId: string, roles: ClassRole[]) {
  const ctx = await requireAccount()
  if (!z.uuid().safeParse(classId).success) notFound()
  const access = await classRoleFor(createAdminClient(), ctx, classId)
  if (!access || !roles.includes(access.role)) notFound()
  return { ctx, ...access }
}
```

```ts
// src/components/classes/form-state.ts
export type FormState = { errors: Record<string, string>; ok: boolean }

export const initialFormState: FormState = { errors: {}, ok: false }
```

```tsx
// src/components/classes/teacher-select.tsx
import type { TeacherName } from '@/lib/classes/classes'

export function TeacherSelect(props: {
  name: string
  label: string
  teachers: TeacherName[]
  emptyLabel: string
  defaultValue?: string
  error?: string
}) {
  return (
    <label className="block">
      <span className="text-sm font-medium">{props.label}</span>
      <select name={props.name} defaultValue={props.defaultValue ?? ''} className="input">
        <option value="">{props.emptyLabel}</option>
        {props.teachers.map((t) => (
          <option key={t.userId} value={t.userId}>{t.fullName}</option>
        ))}
      </select>
      {props.error && <p className="field-error">{props.error}</p>}
    </label>
  )
}
```

```tsx
// src/components/classes/create-class-form.tsx
'use client'
import { useActionState } from 'react'
import { SubmitButton } from '@/components/submit-button'
import type { TeacherName } from '@/lib/classes/classes'
import { initialFormState, type FormState } from './form-state'
import { TeacherSelect } from './teacher-select'

export function CreateClassForm(props: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>
  /** Admins pick a class teacher; teachers become the class teacher themselves */
  teachers?: TeacherName[]
}) {
  const [state, action] = useActionState(props.action, initialFormState)
  return (
    <form action={action} className="card grid gap-3 sm:grid-cols-3">
      <label className="block">
        <span className="text-sm font-medium">Class name</span>
        <input name="name" required placeholder="Grade 7B" className="input" />
        {state.errors.name && <p className="field-error">{state.errors.name}</p>}
      </label>
      {props.teachers && (
        <TeacherSelect
          name="classTeacherId"
          label="Class teacher (optional)"
          teachers={props.teachers}
          emptyLabel="No class teacher yet"
          error={state.errors.classTeacherId}
        />
      )}
      <div className="flex items-end">
        <SubmitButton pendingText="Creating…" className="btn-primary">Create class</SubmitButton>
      </div>
    </form>
  )
}
```

```tsx
// src/components/classes/class-cards.tsx
import Link from 'next/link'
import type { ClassSummary } from '@/lib/classes/classes'

export function ClassCards(props: {
  classes: ClassSummary[]
  basePath: string
  emptyText: string
  /** When set, each card shows how this teacher is involved in the class */
  userId?: string
}) {
  if (props.classes.length === 0) return <p className="text-gray-600">{props.emptyText}</p>
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {props.classes.map((c) => {
        const involvement = [c.classTeacherId === props.userId ? 'Class teacher' : null, ...c.mySubjects]
          .filter((v): v is string => v !== null)
        return (
          <li key={c.id}>
            <Link href={`${props.basePath}/${c.id}`} className="card block hover:border-blue-400" data-testid="class-card">
              <p className="font-semibold">{c.name}</p>
              <p className="text-sm text-gray-600">
                {c.studentCount} {c.studentCount === 1 ? 'student' : 'students'} · {c.classTeacherName ?? 'No class teacher'}
              </p>
              {props.userId && involvement.length > 0 && (
                <p className="mt-1 text-xs font-medium text-blue-700">{involvement.join(' · ')}</p>
              )}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
```

```tsx
// src/components/classes/class-header.tsx
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { schoolTeacherNames } from '@/lib/classes/classes'
import type { ClassRecord } from '@/lib/classes/access'
import { SectionNav } from '@/components/section-nav'

export async function ClassHeader(props: { klass: ClassRecord; basePath: string; backHref: string; backLabel: string }) {
  const { klass } = props
  const teachers = klass.classTeacherId ? await schoolTeacherNames(await createClient(), klass.schoolId) : []
  const classTeacher = teachers.find((t) => t.userId === klass.classTeacherId)?.fullName

  return (
    <div className="space-y-3 print:hidden">
      <Link href={props.backHref} className="text-sm text-blue-700 underline">← {props.backLabel}</Link>
      <div>
        <h1 className="text-2xl font-semibold" data-testid="class-name">{klass.name}</h1>
        <p className="text-sm text-gray-600">
          Class teacher: {classTeacher ?? 'none'}
          {klass.academicYear && <> · {klass.academicYear}</>}
        </p>
      </div>
      <div className="border-b border-gray-200">
        <SectionNav
          label="Class sections"
          links={[
            { href: props.basePath, label: 'Students', exact: true },
            { href: `${props.basePath}/subjects`, label: 'Subjects & teachers' },
          ]}
        />
      </div>
    </div>
  )
}
```

- [ ] **Step 4: Subject teacher actions, forms and panel**

```ts
// src/components/classes/actions.ts
'use server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { CLASS_MANAGERS, requireClassRole } from '@/lib/classes/guards'
import { createAdminClient } from '@/lib/supabase/admin'
import { toFieldErrors } from '@/lib/platform/validation'
import { subjectFromForm, subjectSchema } from '@/lib/classes/validation'
import { addSubject, removeSubject, SubjectNotFoundError, SubjectTakenError } from '@/lib/classes/subjects'
import { NotSchoolTeacherError } from '@/lib/school/teachers'
import type { FormState } from './form-state'

const uuid = z.uuid()

export async function addSubjectAction(classId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { klass } = await requireClassRole(classId, CLASS_MANAGERS)
  const parsed = subjectSchema.safeParse(subjectFromForm(formData))
  if (!parsed.success) return { errors: toFieldErrors(parsed.error), ok: false }
  try {
    await addSubject(createAdminClient(), klass, parsed.data)
  } catch (e) {
    if (e instanceof SubjectTakenError) return { errors: { subject: e.message }, ok: false }
    if (e instanceof NotSchoolTeacherError) return { errors: { teacherId: e.message }, ok: false }
    throw e
  }
  revalidatePath('/', 'layout')
  return { errors: {}, ok: true }
}

export async function removeSubjectAction(classId: string, subjectId: string, _fd: FormData): Promise<void> {
  const { klass } = await requireClassRole(classId, CLASS_MANAGERS)
  try {
    await removeSubject(createAdminClient(), klass.id, uuid.parse(subjectId))
  } catch (e) {
    // Already removed (e.g. a double click): nothing left to do
    if (!(e instanceof SubjectNotFoundError)) throw e
  }
  revalidatePath('/', 'layout')
}
```

```tsx
// src/components/classes/subject-forms.tsx
'use client'
import { useActionState } from 'react'
import { SubmitButton } from '@/components/submit-button'
import type { TeacherName } from '@/lib/classes/classes'
import { addSubjectAction, removeSubjectAction } from './actions'
import { initialFormState, type FormState } from './form-state'
import { TeacherSelect } from './teacher-select'

export function AddSubjectForm({ classId, teachers }: { classId: string; teachers: TeacherName[] }) {
  const [state, action] = useActionState<FormState, FormData>(addSubjectAction.bind(null, classId), initialFormState)
  return (
    <form action={action} className="card grid gap-3 sm:grid-cols-3">
      <label className="block">
        <span className="text-sm font-medium">Subject</span>
        <input name="subject" required placeholder="Maths" className="input" />
        {state.errors.subject && <p className="field-error">{state.errors.subject}</p>}
      </label>
      <TeacherSelect name="teacherId" label="Teacher" teachers={teachers} emptyLabel="Choose a teacher" error={state.errors.teacherId} />
      <div className="flex items-end">
        <SubmitButton pendingText="Assigning…" className="btn-primary">Assign subject</SubmitButton>
      </div>
    </form>
  )
}

export function RemoveSubjectButton(props: { classId: string; subjectId: string; subject: string }) {
  return (
    <form
      action={removeSubjectAction.bind(null, props.classId, props.subjectId)}
      onSubmit={(e) => {
        if (!confirm(`Remove ${props.subject} from this class?`)) e.preventDefault()
      }}
    >
      <SubmitButton pendingText="Removing…" className="btn-secondary">Remove</SubmitButton>
    </form>
  )
}
```

```tsx
// src/components/classes/subjects-panel.tsx
import { createClient } from '@/lib/supabase/server'
import { schoolTeacherNames, type TeacherName } from '@/lib/classes/classes'
import { listSubjects } from '@/lib/classes/subjects'
import type { ClassRecord } from '@/lib/classes/access'
import { AddSubjectForm, RemoveSubjectButton } from './subject-forms'

export async function SubjectsPanel({ klass, canManage }: { klass: ClassRecord; canManage: boolean }) {
  const supabase = await createClient()
  const [subjects, teachers] = await Promise.all([
    listSubjects(supabase, klass),
    canManage ? schoolTeacherNames(supabase, klass.schoolId) : Promise.resolve<TeacherName[]>([]),
  ])

  return (
    <div className="space-y-6">
      {canManage && (
        <section className="space-y-2">
          <h2 className="font-medium">Assign a subject teacher</h2>
          <AddSubjectForm classId={klass.id} teachers={teachers} />
        </section>
      )}
      <section className="space-y-3">
        <h2 className="font-medium">Subjects ({subjects.length})</h2>
        {subjects.length === 0 ? (
          <p className="text-gray-600">No subjects yet.</p>
        ) : (
          <ul className="divide-y divide-gray-200 rounded-lg border border-gray-200 bg-white">
            {subjects.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 p-3" data-testid="subject-row">
                <div className="min-w-0">
                  <p className="font-medium">{s.subject}</p>
                  <p className="text-sm text-gray-600">{s.teacherName ?? 'Teacher no longer at the school'}</p>
                </div>
                {canManage && <RemoveSubjectButton classId={klass.id} subjectId={s.id} subject={s.subject} />}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
```

- [ ] **Step 5: Admin class list, create and edit**

```ts
// src/app/admin/classes/actions.ts
'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireSchoolAdmin } from '@/lib/auth/guards'
import { requireClassRole } from '@/lib/classes/guards'
import { createAdminClient } from '@/lib/supabase/admin'
import { toFieldErrors } from '@/lib/platform/validation'
import { classFromForm, classSchema } from '@/lib/classes/validation'
import { ClassNameTakenError, createClass, updateClass } from '@/lib/classes/classes'
import { NotSchoolTeacherError } from '@/lib/school/teachers'
import type { FormState } from '@/components/classes/form-state'

function knownClassError(e: unknown): FormState | null {
  if (e instanceof ClassNameTakenError) return { errors: { name: e.message }, ok: false }
  if (e instanceof NotSchoolTeacherError) return { errors: { classTeacherId: e.message }, ok: false }
  return null
}

export async function createClassAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { school } = await requireSchoolAdmin()
  const parsed = classSchema.safeParse(classFromForm(formData))
  if (!parsed.success) return { errors: toFieldErrors(parsed.error), ok: false }

  let classId: string
  try {
    classId = await createClass(createAdminClient(), school.schoolId, parsed.data)
  } catch (e) {
    const known = knownClassError(e)
    if (known) return known
    throw e
  }
  revalidatePath('/', 'layout')
  redirect(`/admin/classes/${classId}`)
}

export async function updateClassAction(classId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { klass } = await requireClassRole(classId, ['admin'])
  const parsed = classSchema.safeParse(classFromForm(formData))
  if (!parsed.success) return { errors: toFieldErrors(parsed.error), ok: false }
  try {
    await updateClass(createAdminClient(), klass, parsed.data)
  } catch (e) {
    const known = knownClassError(e)
    if (known) return known
    throw e
  }
  revalidatePath('/', 'layout')
  return { errors: {}, ok: true }
}
```

```tsx
// src/app/admin/classes/page.tsx
import { requireSchoolAdmin } from '@/lib/auth/guards'
import { createClient } from '@/lib/supabase/server'
import { listClasses, schoolTeacherNames } from '@/lib/classes/classes'
import { ClassCards } from '@/components/classes/class-cards'
import { CreateClassForm } from '@/components/classes/create-class-form'
import { createClassAction } from './actions'

export default async function AdminClassesPage() {
  const { ctx, school } = await requireSchoolAdmin()
  const supabase = await createClient()
  const [classes, teachers] = await Promise.all([
    listClasses(supabase, school.schoolId, ctx.userId),
    schoolTeacherNames(supabase, school.schoolId),
  ])

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Classes</h1>
      <section className="space-y-2">
        <h2 className="font-medium">Create a class</h2>
        <CreateClassForm action={createClassAction} teachers={teachers} />
      </section>
      <section className="space-y-3">
        <h2 className="font-medium">All classes ({classes.length})</h2>
        <ClassCards classes={classes} basePath="/admin/classes" emptyText="No classes yet." />
      </section>
    </div>
  )
}
```

```tsx
// src/app/admin/classes/[id]/layout.tsx
import { requireClassRole } from '@/lib/classes/guards'
import { ClassHeader } from '@/components/classes/class-header'

export default async function AdminClassLayout(props: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await props.params
  const { klass } = await requireClassRole(id, ['admin'])
  return (
    <div className="space-y-6">
      <ClassHeader klass={klass} basePath={`/admin/classes/${klass.id}`} backHref="/admin/classes" backLabel="Classes" />
      {props.children}
    </div>
  )
}
```

```tsx
// src/app/admin/classes/[id]/edit-class-form.tsx
'use client'
import { useActionState } from 'react'
import { SubmitButton } from '@/components/submit-button'
import { TeacherSelect } from '@/components/classes/teacher-select'
import { initialFormState, type FormState } from '@/components/classes/form-state'
import type { ClassRecord } from '@/lib/classes/access'
import type { TeacherName } from '@/lib/classes/classes'
import { updateClassAction } from '../actions'

export function EditClassForm({ klass, teachers }: { klass: ClassRecord; teachers: TeacherName[] }) {
  const [state, action] = useActionState<FormState, FormData>(updateClassAction.bind(null, klass.id), initialFormState)
  return (
    <form action={action} className="mt-3 grid gap-3 sm:grid-cols-3">
      <label className="block">
        <span className="text-sm font-medium">Class name</span>
        <input name="name" required defaultValue={klass.name} className="input" />
        {state.errors.name && <p className="field-error">{state.errors.name}</p>}
      </label>
      <TeacherSelect
        name="classTeacherId"
        label="Class teacher"
        teachers={teachers}
        emptyLabel="No class teacher"
        defaultValue={klass.classTeacherId ?? ''}
        error={state.errors.classTeacherId}
      />
      <div className="flex items-end gap-3">
        <SubmitButton pendingText="Saving…" className="btn-primary">Save class</SubmitButton>
        {state.ok && <span className="text-sm text-green-700">Saved.</span>}
      </div>
    </form>
  )
}
```

```tsx
// src/app/admin/classes/[id]/page.tsx
import { requireClassRole } from '@/lib/classes/guards'
import { createClient } from '@/lib/supabase/server'
import { schoolTeacherNames } from '@/lib/classes/classes'
import { EditClassForm } from './edit-class-form'

export default async function AdminClassPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { klass } = await requireClassRole(id, ['admin'])
  const teachers = await schoolTeacherNames(await createClient(), klass.schoolId)

  return (
    <div className="space-y-6">
      <details className="card print:hidden">
        <summary className="cursor-pointer font-medium">Edit class</summary>
        <EditClassForm klass={klass} teachers={teachers} />
      </details>
    </div>
  )
}
```

```tsx
// src/app/admin/classes/[id]/subjects/page.tsx
import { requireClassRole } from '@/lib/classes/guards'
import { SubjectsPanel } from '@/components/classes/subjects-panel'

export default async function AdminClassSubjectsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { klass } = await requireClassRole(id, ['admin'])
  return <SubjectsPanel klass={klass} canManage />
}
```

- [ ] **Step 6: Teacher "My classes", create class, and class pages**

```ts
// src/app/teacher/actions.ts
'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireMember } from '@/lib/auth/guards'
import { createAdminClient } from '@/lib/supabase/admin'
import { toFieldErrors } from '@/lib/platform/validation'
import { classFromForm, classSchema } from '@/lib/classes/validation'
import { ClassNameTakenError, createClass } from '@/lib/classes/classes'
import type { FormState } from '@/components/classes/form-state'

export async function createOwnClassAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { ctx, memberships } = await requireMember(['teacher'])
  const school = memberships[0]
  if (!school.canCreateClasses) {
    return { errors: { name: 'Ask your school admin for permission to create classes.' }, ok: false }
  }
  const parsed = classSchema.safeParse(classFromForm(formData))
  if (!parsed.success) return { errors: toFieldErrors(parsed.error), ok: false }

  let classId: string
  try {
    // The creating teacher is always the class teacher; any submitted classTeacherId is ignored
    classId = await createClass(createAdminClient(), school.schoolId, { name: parsed.data.name, classTeacherId: ctx.userId })
  } catch (e) {
    if (e instanceof ClassNameTakenError) return { errors: { name: e.message }, ok: false }
    throw e
  }
  revalidatePath('/', 'layout')
  redirect(`/teacher/classes/${classId}`)
}
```

```tsx
// src/app/teacher/page.tsx
import { requireMember } from '@/lib/auth/guards'
import { createClient } from '@/lib/supabase/server'
import { listClasses } from '@/lib/classes/classes'
import { ClassCards } from '@/components/classes/class-cards'
import { CreateClassForm } from '@/components/classes/create-class-form'
import { createOwnClassAction } from './actions'

export default async function MyClassesPage() {
  const { ctx, memberships } = await requireMember(['teacher'])
  const school = memberships[0]
  const classes = await listClasses(await createClient(), school.schoolId, ctx.userId)

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">My classes</h1>
      <ClassCards
        classes={classes}
        basePath="/teacher/classes"
        userId={ctx.userId}
        emptyText={
          school.canCreateClasses
            ? 'You have no classes yet. Create your first class below.'
            : 'You have no classes yet. Your school admin will add you to a class.'
        }
      />
      {school.canCreateClasses && (
        <section className="space-y-2">
          <h2 className="font-medium">Create a class</h2>
          <p className="text-sm text-gray-600">You will be its class teacher.</p>
          <CreateClassForm action={createOwnClassAction} />
        </section>
      )}
    </div>
  )
}
```

```tsx
// src/app/teacher/classes/[id]/layout.tsx
import { CLASS_READERS, requireClassRole } from '@/lib/classes/guards'
import { ClassHeader } from '@/components/classes/class-header'

export default async function TeacherClassLayout(props: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await props.params
  const { klass } = await requireClassRole(id, CLASS_READERS)
  return (
    <div className="space-y-6">
      <ClassHeader klass={klass} basePath={`/teacher/classes/${klass.id}`} backHref="/teacher" backLabel="My classes" />
      {props.children}
    </div>
  )
}
```

```tsx
// src/app/teacher/classes/[id]/page.tsx
import { CLASS_READERS, requireClassRole } from '@/lib/classes/guards'

export default async function TeacherClassPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { role } = await requireClassRole(id, CLASS_READERS)
  return (
    <div className="space-y-6">
      <p className="text-sm text-gray-600 print:hidden">
        {role === 'class_teacher' ? 'You are the class teacher of this class.' : 'You teach a subject in this class.'}
      </p>
    </div>
  )
}
```

```tsx
// src/app/teacher/classes/[id]/subjects/page.tsx
import { CLASS_READERS, requireClassRole } from '@/lib/classes/guards'
import { SubjectsPanel } from '@/components/classes/subjects-panel'

export default async function TeacherClassSubjectsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { klass, role } = await requireClassRole(id, CLASS_READERS)
  return <SubjectsPanel klass={klass} canManage={role === 'class_teacher'} />
}
```

- [ ] **Step 7: Verify**

Run: `npm run typecheck`, `npm run lint`, `npm test` → Expected: no errors, 0 warnings, all unit tests pass.
Run: `npm run test:e2e -- e2e/platform.spec.ts e2e/school-admin.spec.ts` → Expected: PASS, 7 tests (header refactor keeps `school-name`, `school-logo` and nav link names).

- [ ] **Step 8: Commit**

```bash
git add -A src
git commit -m "feat: class lists, class pages and subject teachers for admins and teachers"
```

---

### Task 5: Students tab — add student, login slips, remove, reset passwords

**Files:**
- Create: `src/components/classes/login-slips.tsx`, `src/components/classes/student-forms.tsx`, `src/components/classes/students-panel.tsx`
- Modify: `src/lib/accounts/share-message.ts`, `tests/unit/share-message.test.ts`, `src/components/classes/actions.ts`, `src/app/admin/classes/[id]/page.tsx`, `src/app/teacher/classes/[id]/page.tsx`

**Interfaces:**
- Consumes: Task 3 `addStudent`, `StudentSlip`, `RollNoTakenError`, `listClassStudents`, `StudentRow`, `removeStudent`, `resetStudentPassword`, `resetGuardianPassword`, `StudentNotInClassError`, `NoGuardianError`; Task 4 `requireClassRole`, `CLASS_MANAGERS`, `CLASS_READERS`, `ClassRecord`; Plan 2 `CrossSchoolAccountError`, `CredentialsCard`; Plan 1 `whatsappShareUrl`, `serverEnv`, `SubmitButton`
- Produces:
  - `share-message.ts`: `studentSlipMessage(i: { schoolName: string; className: string; appUrl: string; student: { fullName: string; login: string; temporaryPassword: string }; guardian: { login: string; temporaryPassword: string } }): string`
  - `actions.ts` (additions): `type AddStudentState = { errors: Record<string, string>; slips: StudentSlip[] }`; `type StudentRowState = { error: string | null; reset: { login: string; temporaryPassword: string } | null }`; `addStudentAction(classId, prev, fd)`, `removeStudentAction(classId, studentId, prev, fd)`, `resetStudentPasswordAction(classId, studentId, prev, fd)`, `resetGuardianPasswordAction(classId, studentId, prev, fd)`
  - `<LoginSlips schoolName slips={StudentSlip[]} />` — reused by Plan 4 bulk import
  - UI: labels `Student name`, `Roll number`, `Parent name (optional)`, `Parent phone (optional)`; buttons `Add student`, `Print slips`, `Share on WhatsApp`, `Reset student password`, `Reset parent password`, `Remove`; test ids `login-slips`, `login-slip`, `slip-student-login`, `slip-student-password`, `slip-guardian-login`, `slip-guardian-password`, `student-row`

- [ ] **Step 1: Write the failing unit test for the slip message**

In `tests/unit/share-message.test.ts`, add `studentSlipMessage` to the `@/lib/accounts/share-message` import, then append:

```ts
describe('studentSlipMessage', () => {
  it('puts the parent login first, then the student login', () => {
    expect(
      studentSlipMessage({
        schoolName: 'City School',
        className: 'Grade 7B',
        appUrl: 'https://classboard.example',
        student: { fullName: 'Ali Khan', login: 'ali.7b@city', temporaryPassword: 'Stu123' },
        guardian: { login: 'ali.7b.parent@city', temporaryPassword: 'Par456' },
      }),
    ).toBe(
      [
        'City School – ClassBoard logins for Ali Khan (Grade 7B)',
        'Open: https://classboard.example/login',
        '',
        'Parent login: ali.7b.parent@city',
        'Parent temporary password: Par456',
        '',
        'Student login: ali.7b@city',
        'Student temporary password: Stu123',
        '',
        'You will be asked to set a new password.',
      ].join('\n'),
    )
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run tests/unit/share-message.test.ts`
Expected: FAIL — `studentSlipMessage is not a function`.

- [ ] **Step 3: Implement `studentSlipMessage`**

Append to `src/lib/accounts/share-message.ts`:

```ts
export function studentSlipMessage(i: {
  schoolName: string
  className: string
  appUrl: string
  student: { fullName: string; login: string; temporaryPassword: string }
  guardian: { login: string; temporaryPassword: string }
}): string {
  return [
    `${i.schoolName} – ClassBoard logins for ${i.student.fullName} (${i.className})`,
    `Open: ${i.appUrl}/login`,
    '',
    `Parent login: ${i.guardian.login}`,
    `Parent temporary password: ${i.guardian.temporaryPassword}`,
    '',
    `Student login: ${i.student.login}`,
    `Student temporary password: ${i.student.temporaryPassword}`,
    '',
    'You will be asked to set a new password.',
  ].join('\n')
}
```

Run: `npx vitest run tests/unit/share-message.test.ts` → Expected: PASS.

- [ ] **Step 4: Student server actions**

In `src/components/classes/actions.ts`, extend the imports:

```ts
import { serverEnv } from '@/lib/env'
import { studentFromForm, studentSchema, subjectFromForm, subjectSchema } from '@/lib/classes/validation'
import { addStudent, RollNoTakenError, type StudentSlip } from '@/lib/students/add-student'
import {
  NoGuardianError, removeStudent, resetGuardianPassword, resetStudentPassword, StudentNotInClassError,
} from '@/lib/students/students'
import { CrossSchoolAccountError } from '@/lib/accounts/security'
```

(replacing the existing `import { subjectFromForm, subjectSchema } from '@/lib/classes/validation'` line), then append:

```ts
export type AddStudentState = { errors: Record<string, string>; slips: StudentSlip[] }
export type StudentRowState = { error: string | null; reset: { login: string; temporaryPassword: string } | null }

export async function addStudentAction(classId: string, prev: AddStudentState, formData: FormData): Promise<AddStudentState> {
  const { klass, school } = await requireClassRole(classId, CLASS_MANAGERS)
  const parsed = studentSchema.safeParse(studentFromForm(formData))
  // Slips already on screen stay there; they are only displayed, never trusted
  if (!parsed.success) return { errors: toFieldErrors(parsed.error), slips: prev.slips }
  try {
    const slip = await addStudent(createAdminClient(), klass, school.schoolSlug, parsed.data, serverEnv().accountEmailDomain)
    revalidatePath('/', 'layout')
    return { errors: {}, slips: [...prev.slips, slip] }
  } catch (e) {
    if (e instanceof RollNoTakenError) return { errors: { rollNo: e.message }, slips: prev.slips }
    throw e
  }
}

const rowError = (e: unknown): StudentRowState | null =>
  e instanceof StudentNotInClassError || e instanceof NoGuardianError || e instanceof CrossSchoolAccountError
    ? { error: e.message, reset: null }
    : null

export async function removeStudentAction(
  classId: string, studentId: string, _prev: StudentRowState, _fd: FormData,
): Promise<StudentRowState> {
  const { klass } = await requireClassRole(classId, CLASS_MANAGERS)
  try {
    await removeStudent(createAdminClient(), klass.id, uuid.parse(studentId))
  } catch (e) {
    const known = rowError(e)
    if (known) return known
    throw e
  }
  revalidatePath('/', 'layout')
  return { error: null, reset: null }
}

export async function resetStudentPasswordAction(
  classId: string, studentId: string, _prev: StudentRowState, _fd: FormData,
): Promise<StudentRowState> {
  const { klass } = await requireClassRole(classId, CLASS_MANAGERS)
  try {
    return { error: null, reset: await resetStudentPassword(createAdminClient(), klass.id, uuid.parse(studentId)) }
  } catch (e) {
    const known = rowError(e)
    if (known) return known
    throw e
  }
}

export async function resetGuardianPasswordAction(
  classId: string, studentId: string, _prev: StudentRowState, _fd: FormData,
): Promise<StudentRowState> {
  const { klass } = await requireClassRole(classId, CLASS_MANAGERS)
  try {
    return { error: null, reset: await resetGuardianPassword(createAdminClient(), klass.id, uuid.parse(studentId)) }
  } catch (e) {
    const known = rowError(e)
    if (known) return known
    throw e
  }
}
```

- [ ] **Step 5: Login slips**

```tsx
// src/components/classes/login-slips.tsx
'use client'
import { studentSlipMessage, whatsappShareUrl } from '@/lib/accounts/share-message'
import type { StudentSlip } from '@/lib/students/add-student'

export function LoginSlips({ schoolName, slips }: { schoolName: string; slips: StudentSlip[] }) {
  if (slips.length === 0) return null

  return (
    <section className="space-y-3" data-testid="login-slips">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <p className="font-medium">Login slips ({slips.length})</p>
        <button type="button" className="btn-secondary" onClick={() => window.print()}>Print slips</button>
      </div>
      <p className="text-sm text-gray-600 print:hidden">These passwords are shown only once. Share or print them now.</p>
      <ul className="grid gap-3 sm:grid-cols-2 print:grid-cols-2">
        {slips.map((slip) => (
          <li
            key={slip.studentId}
            className="card space-y-2 break-inside-avoid border-green-300 bg-green-50 print:border-gray-400 print:bg-white print:shadow-none"
            data-testid="login-slip"
          >
            <p className="font-semibold">
              {schoolName}: {slip.student.fullName}
              <span className="block text-sm font-normal text-gray-600">{slip.className} · Roll {slip.rollNo}</span>
            </p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              <dt className="text-gray-600">Parent login</dt>
              <dd className="break-all font-mono" data-testid="slip-guardian-login">{slip.guardian.login}</dd>
              <dt className="text-gray-600">Parent password</dt>
              <dd className="font-mono" data-testid="slip-guardian-password">{slip.guardian.temporaryPassword}</dd>
              <dt className="text-gray-600">Student login</dt>
              <dd className="break-all font-mono" data-testid="slip-student-login">{slip.student.login}</dd>
              <dt className="text-gray-600">Student password</dt>
              <dd className="font-mono" data-testid="slip-student-password">{slip.student.temporaryPassword}</dd>
            </dl>
            <p className="text-xs text-gray-600">Log in with these details, then choose a new password.</p>
            <button
              type="button"
              className="btn-secondary print:hidden"
              onClick={() =>
                window.open(
                  whatsappShareUrl(studentSlipMessage({ schoolName, appUrl: window.location.origin, ...slip })),
                  '_blank',
                  'noopener',
                )
              }
            >
              Share on WhatsApp
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
```

- [ ] **Step 6: Student forms**

```tsx
// src/components/classes/student-forms.tsx
'use client'
import { useActionState } from 'react'
import { SubmitButton } from '@/components/submit-button'
import { CredentialsCard } from '@/components/credentials-card'
import type { StudentRow } from '@/lib/students/students'
import {
  addStudentAction, removeStudentAction, resetGuardianPasswordAction, resetStudentPasswordAction,
  type AddStudentState, type StudentRowState,
} from './actions'
import { LoginSlips } from './login-slips'

const emptyRow: StudentRowState = { error: null, reset: null }

export function AddStudentForm({ classId, schoolName }: { classId: string; schoolName: string }) {
  const [state, action] = useActionState<AddStudentState, FormData>(
    addStudentAction.bind(null, classId),
    { errors: {}, slips: [] },
  )
  const e = state.errors

  return (
    <div className="space-y-4">
      <LoginSlips schoolName={schoolName} slips={state.slips} />
      <form action={action} className="card grid gap-3 sm:grid-cols-2 print:hidden">
        <label className="block">
          <span className="text-sm font-medium">Student name</span>
          <input name="fullName" required className="input" />
          {e.fullName && <p className="field-error">{e.fullName}</p>}
        </label>
        <label className="block">
          <span className="text-sm font-medium">Roll number</span>
          <input name="rollNo" required className="input" />
          {e.rollNo && <p className="field-error">{e.rollNo}</p>}
        </label>
        <label className="block">
          <span className="text-sm font-medium">Parent name (optional)</span>
          <input name="guardianName" className="input" />
          {e.guardianName && <p className="field-error">{e.guardianName}</p>}
        </label>
        <label className="block">
          <span className="text-sm font-medium">Parent phone (optional)</span>
          <input name="guardianPhone" type="tel" className="input" />
          {e.guardianPhone && <p className="field-error">{e.guardianPhone}</p>}
        </label>
        <p className="text-xs text-gray-500 sm:col-span-2">A student login and a parent login are created.</p>
        <div className="sm:col-span-2">
          <SubmitButton pendingText="Adding…" className="btn-primary">Add student</SubmitButton>
        </div>
      </form>
    </div>
  )
}

function ConfirmButton(props: {
  action: (formData: FormData) => void
  confirmText: string
  label: string
  pendingText: string
}) {
  return (
    <form
      action={props.action}
      onSubmit={(e) => {
        if (!confirm(props.confirmText)) e.preventDefault()
      }}
    >
      <SubmitButton pendingText={props.pendingText} className="btn-secondary">{props.label}</SubmitButton>
    </form>
  )
}

export function StudentRowActions(props: { classId: string; student: StudentRow; schoolName: string }) {
  const { student } = props
  const [studentReset, resetStudent] = useActionState<StudentRowState, FormData>(
    resetStudentPasswordAction.bind(null, props.classId, student.id), emptyRow,
  )
  const [guardianReset, resetGuardian] = useActionState<StudentRowState, FormData>(
    resetGuardianPasswordAction.bind(null, props.classId, student.id), emptyRow,
  )
  const [removal, remove] = useActionState<StudentRowState, FormData>(
    removeStudentAction.bind(null, props.classId, student.id), emptyRow,
  )
  const error = studentReset.error ?? guardianReset.error ?? removal.error

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <ConfirmButton
          action={resetStudent}
          confirmText={`Reset the password for ${student.fullName}? They will be signed out everywhere.`}
          label="Reset student password"
          pendingText="Resetting…"
        />
        {student.guardian && (
          <ConfirmButton
            action={resetGuardian}
            confirmText={`Reset the password for ${student.guardian.fullName}? They will be signed out everywhere.`}
            label="Reset parent password"
            pendingText="Resetting…"
          />
        )}
        <ConfirmButton
          action={remove}
          confirmText={`Remove ${student.fullName} from this class? Their parent loses access if no other child is linked.`}
          label="Remove"
          pendingText="Removing…"
        />
      </div>
      {error && <p className="field-error">{error}</p>}
      {studentReset.reset && (
        <CredentialsCard schoolName={props.schoolName} fullName={student.fullName} {...studentReset.reset} />
      )}
      {guardianReset.reset && student.guardian && (
        <CredentialsCard schoolName={props.schoolName} fullName={student.guardian.fullName} {...guardianReset.reset} />
      )}
    </div>
  )
}
```

- [ ] **Step 7: Students panel and class pages**

```tsx
// src/components/classes/students-panel.tsx
import { createClient } from '@/lib/supabase/server'
import { listClassStudents } from '@/lib/students/students'
import type { ClassRecord } from '@/lib/classes/access'
import { AddStudentForm, StudentRowActions } from './student-forms'

export async function StudentsPanel(props: { klass: ClassRecord; canManage: boolean; schoolName: string }) {
  const { klass, canManage, schoolName } = props
  const students = await listClassStudents(await createClient(), klass.id)

  return (
    <div className="space-y-6">
      {canManage && (
        <section className="space-y-2">
          <h2 className="font-medium print:hidden">Add a student</h2>
          <AddStudentForm classId={klass.id} schoolName={schoolName} />
        </section>
      )}
      <section className="space-y-3 print:hidden">
        <h2 className="font-medium">Students ({students.length})</h2>
        {students.length === 0 ? (
          <p className="text-gray-600">No students yet.</p>
        ) : (
          <ul className="space-y-3">
            {students.map((s) => (
              <li key={s.id} className="card space-y-3" data-testid="student-row">
                <div className="min-w-0 space-y-0.5">
                  <p className="font-medium">
                    <span className="text-gray-500">{s.rollNo}.</span> {s.fullName}
                  </p>
                  <p className="break-all text-sm text-gray-600">
                    Student login: <span className="font-mono">{s.login}</span>
                  </p>
                  {s.guardian && (
                    <p className="break-all text-sm text-gray-600">
                      Parent: {s.guardian.fullName} · <span className="font-mono">{s.guardian.login}</span>
                    </p>
                  )}
                </div>
                {canManage && <StudentRowActions classId={klass.id} student={s} schoolName={schoolName} />}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
```

Replace `src/app/admin/classes/[id]/page.tsx` with:

```tsx
// src/app/admin/classes/[id]/page.tsx
import { requireClassRole } from '@/lib/classes/guards'
import { createClient } from '@/lib/supabase/server'
import { schoolTeacherNames } from '@/lib/classes/classes'
import { StudentsPanel } from '@/components/classes/students-panel'
import { EditClassForm } from './edit-class-form'

export default async function AdminClassPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { klass, school } = await requireClassRole(id, ['admin'])
  const teachers = await schoolTeacherNames(await createClient(), klass.schoolId)

  return (
    <div className="space-y-6">
      <details className="card print:hidden">
        <summary className="cursor-pointer font-medium">Edit class</summary>
        <EditClassForm klass={klass} teachers={teachers} />
      </details>
      <StudentsPanel klass={klass} canManage schoolName={school.schoolName} />
    </div>
  )
}
```

Replace `src/app/teacher/classes/[id]/page.tsx` with:

```tsx
// src/app/teacher/classes/[id]/page.tsx
import { CLASS_READERS, requireClassRole } from '@/lib/classes/guards'
import { StudentsPanel } from '@/components/classes/students-panel'

export default async function TeacherClassPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { klass, role, school } = await requireClassRole(id, CLASS_READERS)
  return (
    <div className="space-y-6">
      <p className="text-sm text-gray-600 print:hidden">
        {role === 'class_teacher' ? 'You are the class teacher of this class.' : 'You teach a subject in this class.'}
      </p>
      <StudentsPanel klass={klass} canManage={role === 'class_teacher'} schoolName={school.schoolName} />
    </div>
  )
}
```

- [ ] **Step 8: Verify**

Run: `npm run typecheck`, `npm run lint`, `npm test` → Expected: no errors, 0 warnings, all unit tests pass.
Run: `npx vitest run tests/db/students.test.ts tests/db/classes.test.ts` → Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add src tests/unit/share-message.test.ts
git commit -m "feat: add students with guardian logins, login slips, removal and resets"
```

---

### Task 6: Dashboard counts and end-to-end class flows

**Files:**
- Create: `e2e/classes.spec.ts`
- Modify: `src/app/admin/page.tsx`

**Interfaces:**
- Consumes: UI labels and test ids from Tasks 4–5; Plan 2 dashboard tiles; Plan 1 `e2e/login.ts` (`login`), `tests/db/helpers.ts` (`adminClient`, `addMember`, `createTestClass`, `createTestSchool`, `createTestUser`)
- Produces: dashboard tiles `tile-classes`, `tile-students`; `npm run test:e2e` covers teacher class creation, subject teachers, adding a student, guardian first login, removal blocking the guardian, admin class creation, and a 404 for classes a teacher does not teach

- [ ] **Step 1: Add class and student tiles to the dashboard**

In `src/app/admin/page.tsx`, replace the `Promise.all` block and the `tiles` array with:

```tsx
  const count = (table: 'classes' | 'students') =>
    supabase.from(table).select('id', { count: 'exact', head: true }).eq('school_id', school.schoolId)

  const [admins, teachers, creators, classes, students] = await Promise.all([
    active().eq('role', 'admin'),
    active().eq('role', 'teacher'),
    active().eq('role', 'teacher').eq('can_create_classes', true),
    count('classes').eq('archived', false),
    count('students').eq('active', true),
  ])
  for (const r of [admins, teachers, creators, classes, students]) if (r.error) throw r.error

  const tiles = [
    { label: 'Teachers', value: teachers.count ?? 0, testId: 'tile-teachers' },
    { label: 'Classes', value: classes.count ?? 0, testId: 'tile-classes' },
    { label: 'Students', value: students.count ?? 0, testId: 'tile-students' },
    { label: 'Can create classes', value: creators.count ?? 0, testId: 'tile-creators' },
    { label: 'Admins', value: admins.count ?? 0, testId: 'tile-admins' },
  ]
```

and change the tile grid class from `grid grid-cols-1 gap-3 sm:grid-cols-3` to `grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5`.

- [ ] **Step 2: Write the E2E specs**

```ts
// e2e/classes.spec.ts
import { expect, test, type Browser, type Page } from '@playwright/test'
import { addMember, adminClient, createTestClass, createTestSchool, createTestUser } from '../tests/db/helpers'
import { login } from './login'

async function teacherIn(schoolId: string, fullName: string, canCreateClasses = false) {
  const user = await createTestUser({ fullName })
  await addMember(schoolId, user.id, 'teacher')
  if (canCreateClasses) {
    await adminClient().from('memberships').update({ can_create_classes: true }).eq('school_id', schoolId).eq('user_id', user.id)
  }
  return user
}

async function signedInPage(browser: Browser, loginId: string, password: string, home: RegExp) {
  const context = await browser.newContext()
  const page = await context.newPage()
  await login(page, loginId, password)
  await expect(page).toHaveURL(home)
  return page
}

async function firstLogin(page: Page, loginId: string, temporaryPassword: string) {
  await login(page, loginId, temporaryPassword)
  await expect(page).toHaveURL(/\/change-password$/)
  await page.getByLabel('Current (temporary) password').fill(temporaryPassword)
  await page.getByLabel('New password').fill('FamilyPass123')
  await page.getByLabel('Type it again').fill('FamilyPass123')
  await page.getByRole('button', { name: 'Save password' }).click()
}

async function addStudent(page: Page, fullName: string, rollNo: string) {
  await page.getByLabel('Student name').fill(fullName)
  await page.getByLabel('Roll number').fill(rollNo)
  await page.getByRole('button', { name: 'Add student' }).click()
  const slip = page.getByTestId('login-slip').filter({ hasText: fullName })
  await expect(slip).toBeVisible()
  return {
    studentLogin: await slip.getByTestId('slip-student-login').innerText(),
    studentPassword: await slip.getByTestId('slip-student-password').innerText(),
    guardianLogin: await slip.getByTestId('slip-guardian-login').innerText(),
    guardianPassword: await slip.getByTestId('slip-guardian-password').innerText(),
  }
}

test('a permitted teacher creates a class, assigns a subject teacher and adds a student', async ({ page, browser }) => {
  const school = await createTestSchool()
  const classTeacher = await teacherIn(school.id, 'Bilal Teacher', true)
  const subjectTeacher = await teacherIn(school.id, 'Asma Subject')

  await login(page, classTeacher.email, classTeacher.password)
  await expect(page).toHaveURL(/\/teacher$/)
  await page.getByLabel('Class name').fill('Grade 7B')
  await page.getByRole('button', { name: 'Create class' }).click()
  await expect(page).toHaveURL(/\/teacher\/classes\/[0-9a-f-]{36}$/)
  await expect(page.getByTestId('class-name')).toHaveText('Grade 7B')

  await page.getByRole('link', { name: 'Subjects & teachers' }).click()
  await page.getByLabel('Subject').fill('Maths')
  // A label wrapping a <select> also includes option text, so target the control by name
  await page.locator('select[name="teacherId"]').selectOption({ label: 'Asma Subject' })
  await page.getByRole('button', { name: 'Assign subject' }).click()
  await expect(page.getByTestId('subject-row')).toContainText('Asma Subject')

  await page.getByRole('link', { name: 'Students', exact: true }).click()
  const slip = await addStudent(page, 'Ali Khan', '1')
  expect(slip.studentLogin).toBe(`ali.7b@${school.slug}`)
  expect(slip.guardianLogin).toBe(`ali.7b.parent@${school.slug}`)
  await expect(page.getByTestId('student-row')).toContainText('Ali Khan')

  const guardianContext = await browser.newContext()
  const guardianPage = await guardianContext.newPage()
  await firstLogin(guardianPage, slip.guardianLogin, slip.guardianPassword)
  await expect(guardianPage).toHaveURL(/\/diary$/)
  await guardianContext.close()

  const subjectPage = await signedInPage(browser, subjectTeacher.email, subjectTeacher.password, /\/teacher$/)
  const card = subjectPage.getByTestId('class-card').filter({ hasText: 'Grade 7B' })
  await expect(card).toContainText('1 student')
  await expect(card).toContainText('Maths')
  await card.click()
  await expect(subjectPage.getByTestId('student-row')).toContainText('Ali Khan')
  await expect(subjectPage.getByRole('button', { name: 'Add student' })).toHaveCount(0)
  await subjectPage.context().close()
})

test('an admin creates a class; removing its only student blocks the guardian', async ({ page, browser }) => {
  const school = await createTestSchool()
  const admin = await createTestUser({ fullName: 'Principal' })
  await addMember(school.id, admin.id, 'admin')
  await teacherIn(school.id, 'Bilal Teacher')

  await login(page, admin.email, admin.password)
  await expect(page).toHaveURL(/\/admin$/)
  await page.getByRole('link', { name: 'Classes', exact: true }).click()
  await page.getByLabel('Class name').fill('Grade 8')
  await page.locator('select[name="classTeacherId"]').selectOption({ label: 'Bilal Teacher' })
  await page.getByRole('button', { name: 'Create class' }).click()
  await expect(page.getByTestId('class-name')).toHaveText('Grade 8')
  await expect(page.getByText('Class teacher: Bilal Teacher')).toBeVisible()

  const slip = await addStudent(page, 'Sara Ahmed', '5')
  const guardianContext = await browser.newContext()
  const guardianPage = await guardianContext.newPage()
  await firstLogin(guardianPage, slip.guardianLogin, slip.guardianPassword)
  await expect(guardianPage).toHaveURL(/\/diary$/)

  page.once('dialog', (d) => d.accept())
  await page.getByTestId('student-row').filter({ hasText: 'Sara Ahmed' }).getByRole('button', { name: 'Remove' }).click()
  await expect(page.getByTestId('student-row')).toHaveCount(0)

  await guardianPage.reload()
  await expect(guardianPage).toHaveURL(/\/login\?error=no-access$/)
  await guardianContext.close()

  await page.getByRole('link', { name: 'Dashboard' }).click()
  await expect(page.getByTestId('tile-classes')).toContainText('1')
  await expect(page.getByTestId('tile-students')).toContainText('0')
})

test('a teacher cannot open a class they do not teach', async ({ page }) => {
  const school = await createTestSchool()
  const teacher = await teacherIn(school.id, 'Outside Teacher')
  const klass = await createTestClass(school.id, { name: 'Grade 9' })

  await login(page, teacher.email, teacher.password)
  await expect(page).toHaveURL(/\/teacher$/)
  await page.goto(`/teacher/classes/${klass.id}`)
  await expect(page.getByText('This page could not be found')).toBeVisible()
  await expect(page.getByText('Grade 9')).toHaveCount(0)
})
```

- [ ] **Step 3: Run the E2E suite**

Run: `npm run test:e2e`
Expected: PASS — 4 platform + 3 school admin + 3 class tests.

If a failure appears, debug it with superpowers:systematic-debugging before changing code (read `test-results/*/error-context.md` first).

- [ ] **Step 4: Run everything**

Run: `npm run typecheck; npm run lint; npm test; npm run test:db; npm run test:e2e`
Expected: all pass, 0 lint warnings.

- [ ] **Step 5: Commit**

```bash
git add src/app/admin/page.tsx e2e/classes.spec.ts
git commit -m "feat: class and student dashboard counts; test: end-to-end class flows"
```

---

## Done criteria for Plan 3

- A school admin creates classes (optionally with a class teacher), edits name and class teacher, and sees all classes with student counts; the dashboard shows class and student counts.
- A teacher with "can create classes" creates a class and becomes its class teacher; every teacher sees "My classes" with their role in each class.
- Admins and class teachers assign and remove subject teachers; subject teachers see the class, its subjects and students read-only; other teachers get a 404.
- Admins and class teachers add a student one by one, which creates a student login and a guardian login shown on printable, shareable slips; duplicate roll numbers are refused.
- Removing a student blocks the student, and the guardian when no other child is linked; student and guardian passwords can be reset (sessions revoked, forced change).
- RLS: admins see their school's classes and students; teachers see only classes they teach; students see their own record; guardians see only linked children; nothing crosses schools.
- `npm run typecheck`, `npm run lint` (0 warnings), `npm test`, `npm run test:db`, `npm run test:e2e` all pass.
