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
