-- Lets someone who registered on the website create their own customer profile. Public registration itself
-- is switched on or off in Auth, and this migration does not change that setting.

-- Shows Admins that no invitation was sent. Only complete_registration sets it to true.
alter table public.mst_profile
    add column self_registered boolean not null default false;

-- Change: adds self_registered as the last column.
create or replace view public.vw_customer as
select
    profile.user_id,
    auth_user.email::text as email,
    profile.full_name,
    profile.created_at,
    coalesce(auth_user.banned_until <= now(), true) as is_active,
    profile.invitation_status,
    profile.invitation_sent_at,
    profile.activated_at,
    (
        profile.invitation_status <> 'ACTIVATED'
        and coalesce(auth_user.banned_until <= now(), true)
        -- An UNKNOWN customer who used their link may already have a working password.
        and (profile.invitation_status <> 'UNKNOWN' or auth_user.email_confirmed_at is null)
    ) as can_resend_invitation,
    profile.invitation_attempted_at + interval '5 minutes' as resend_available_at,
    -- Purchases and history belong to an event, so a customer without events has neither.
    (
        not exists (select 1 from public.mst_event as event where event.customer_id = profile.user_id)
        and not exists (
            select 1 from public.trn_booking_request as request
            where request.customer_id = profile.user_id
        )
    ) as can_delete,
    profile.self_registered
from public.mst_profile as profile
join auth.users as auth_user on auth_user.id = profile.user_id
where profile.role = 'COUPLE';

-- Runs as the owner, because API users cannot read auth.users.
create function public.require_verified_email()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    if not exists (
        select 1 from auth.users as auth_user
        where auth_user.id = (select auth.uid()) and auth_user.email_confirmed_at is not null
    ) then
        raise sqlstate 'PT409' using
            message = 'Confirm your email address first.', detail = 'EMAIL_NOT_VERIFIED';
    end if;
end;
$$;

-- The last step of registering. The account always comes from the session and always becomes a couple.
-- An existing profile is never changed, so the call can be repeated after a lost answer, and an Admin or
-- an invited customer keeps their role and name.
create function public.complete_registration(new_full_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    trimmed_name text := regexp_replace(new_full_name, '^[[:space:]]+|[[:space:]]+$', '', 'g');
begin
    if not public.is_account_active() then
        raise insufficient_privilege using message = 'Log in again to finish registering.';
    end if;
    perform public.require_verified_email();
    if exists (select 1 from public.mst_profile as profile where profile.user_id = (select auth.uid())) then
        return;
    end if;
    if trimmed_name is null or char_length(trimmed_name) not between 1 and 120 then
        raise invalid_parameter_value using message = 'Full name must contain 1 to 120 characters.';
    end if;

    insert into public.mst_profile (
        user_id, full_name, role, invitation_status, activated_at, self_registered
    )
    values ((select auth.uid()), trimmed_name, 'COUPLE', 'ACTIVATED', now(), true)
    -- Another call for the same account may have finished first.
    on conflict (user_id) do nothing;
end;
$$;

-- Change: the email must be verified. Sending an invitation again makes it unverified.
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
    perform public.require_verified_email();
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

revoke all on function public.require_verified_email(), public.complete_registration(text)
from public, anon, authenticated, service_role;
grant execute on function public.complete_registration(text) to authenticated;

-- Only the functions that write the history need its numbering, and they run as the owner.
revoke all on sequence public.aud_activity_log_id_seq from anon, authenticated;
