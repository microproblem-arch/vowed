-- Ends access together with the session, and gives Admin access only after a login with the password.
-- An access token stays valid for up to an hour after its session ended, so the database asks for the session.

-- Change: the session of the token must still exist. Logging out, a new password and deleting the account
-- remove it. Runs as the owner, because API users cannot read the auth schema, and returns only yes or no.
create or replace function public.is_account_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from auth.sessions as session
        join auth.users as auth_user on auth_user.id = session.user_id
        where session.id = ((select auth.jwt()) ->> 'session_id')::uuid
            and session.user_id = (select auth.uid())
            and coalesce(session.not_after > now(), true)
            and coalesce(auth_user.banned_until <= now(), true)
    );
$$;

-- Change: the account must be active, and the session must come from a login with the password. A code by
-- email, also for a forgotten password, only proves access to the inbox. Auth writes "amr" into the token
-- and keeps it when the session is refreshed.
create or replace function public.is_admin()
returns boolean
language sql
stable
set search_path = ''
as $$
    select public.is_account_active()
        and coalesce((select auth.jwt()) -> 'amr' @> '[{"method": "password"}]', false)
        and exists (
            select 1 from public.mst_profile as profile
            where profile.user_id = (select auth.uid()) and profile.role = 'ADMIN'
        );
$$;

-- Change: the rule is in is_admin(). Every Admin function calls this one, directly or through a helper.
create or replace function public.require_customer_admin()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
    if not public.is_admin() then
        raise insufficient_privilege using message = 'Administrator access is required.';
    end if;
end;
$$;

-- Change: uses the same rule as the other tables instead of its own copy.
alter policy "Admins can manage packages" on public.cfg_package
using ((select public.is_admin()))
with check ((select public.is_admin()));

-- Change: the session must still exist. The other functions of couples already ask for this.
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
    if not public.is_account_active() then
        raise insufficient_privilege using message = 'Log in again to send a booking.';
    end if;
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
