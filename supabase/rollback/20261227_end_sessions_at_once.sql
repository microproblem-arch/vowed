-- EMERGENCY ONLY. Undoes 20261227170000_end_sessions_at_once.sql. NOT a migration: never move it into
-- supabase/migrations, and never run it without the approval of the project owner.
--
-- It brings back known weaknesses: an ended or banned Admin session works again for up to an hour, and a code
-- by email gives Admin access. Stop and report the problem first. If only the password rule is the problem,
-- prefer a new migration that corrects that rule and keeps the session check.
--
-- When approved, copy the statements into a new forward migration, so the history stays complete.
-- It changes rules only, and touches no customer, booking, payment or event.

begin;

create or replace function public.is_account_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1 from auth.users as auth_user
        where auth_user.id = (select auth.uid())
            and coalesce(auth_user.banned_until <= now(), true)
    );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
set search_path = ''
as $$
    select exists (
        select 1 from public.mst_profile as profile
        where profile.user_id = (select auth.uid()) and profile.role = 'ADMIN'
    );
$$;

create or replace function public.require_customer_admin()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
    if not exists (
        select 1
        from public.mst_profile as profile
        where profile.user_id = (select auth.uid()) and profile.role = 'ADMIN'
    ) then
        raise insufficient_privilege using message = 'Administrator access is required.';
    end if;
end;
$$;

alter policy "Admins can manage packages" on public.cfg_package
using (
    exists (
        select 1 from public.mst_profile as profile
        where profile.user_id = (select auth.uid()) and profile.role = 'ADMIN'
    )
)
with check (
    exists (
        select 1 from public.mst_profile as profile
        where profile.user_id = (select auth.uid()) and profile.role = 'ADMIN'
    )
);

create or replace function public.submit_booking_request(
    target_package_id uuid,
    new_event_name text,
    new_event_date date,
    new_venue_name text,
    attendance integer,
    new_contact_phone text,
    chosen_addons jsonb,
    reviewed_total_sen integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
    -- Refuses anyone who is not an active couple.
    perform public.lock_customer_for_booking((select auth.uid()));
    if not exists (
        select 1 from public.cfg_package as package
        where package.id = target_package_id and package.status = 'active'
    ) then
        raise sqlstate 'PT409' using message = 'This package is not for sale.', detail = 'PACKAGE_UNAVAILABLE';
    end if;
    return public.record_booking_request(
        (select auth.uid()), target_package_id, new_event_name, new_event_date, new_venue_name, attendance,
        new_contact_phone, chosen_addons, reviewed_total_sen, 'submitted'
    );
end;
$$;

commit;
