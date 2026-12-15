create table public.profiles (
    user_id uuid primary key references auth.users (id) on delete cascade,
    full_name text not null check (btrim(full_name) <> ''),
    role text not null check (role in ('ADMIN', 'COUPLE')),
    created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Reset default grants so browser clients can read profiles only through the policy below.
revoke all on table public.profiles from public, anon, authenticated, service_role;
grant select on table public.profiles to authenticated;
grant select, insert, update, delete on table public.profiles to service_role;

create policy "Users can read their own profile"
on public.profiles
for select
to authenticated
using ((select auth.uid()) = user_id);
