-- Signs a user out everywhere: deleting sessions cascades to their refresh tokens.
create function public.admin_revoke_sessions(p_user uuid)
returns void
language sql volatile security definer set search_path = ''
as $$
  delete from auth.sessions where user_id = p_user;
$$;

revoke execute on function public.admin_revoke_sessions(uuid) from public, anon, authenticated;
grant execute on function public.admin_revoke_sessions(uuid) to service_role;

-- Public read so logos render in headers; uploads happen only with the secret key.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('school-logos', 'school-logos', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;
