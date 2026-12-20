-- Invitation status, resending, deactivation and deletion of customer accounts.
-- Release together with the Angular app and the create-customer and resend-invitation functions.

-- 1. Invitation status -------------------------------------------------------------------------------

-- PENDING: sending was started and its result is not known.
-- SENT: Auth accepted the email for sending. This does not prove that it was delivered.
-- FAILED: Auth reported that it could not send the email.
-- ACTIVATED: the customer saved a password.
-- UNKNOWN: an account from before this was recorded, or one that was never invited.
alter table public.mst_profile
    add column invitation_status text not null default 'UNKNOWN'
        check (invitation_status in ('PENDING', 'SENT', 'FAILED', 'ACTIVATED', 'UNKNOWN')),
    add column invitation_attempted_at timestamptz,
    -- The last email that Auth accepted. A later failed attempt keeps it.
    add column invitation_sent_at timestamptz,
    add column activated_at timestamptz,
    add constraint mst_profile_sent_has_time check (
        invitation_status <> 'SENT' or invitation_sent_at is not null
    ),
    add constraint mst_profile_activated_has_time check (
        (invitation_status = 'ACTIVATED') = (activated_at is not null)
    );

-- Auth sets invited_at once it has sent an invitation. A confirmed email only shows that the link was
-- used, not that a password was saved, so those accounts stay UNKNOWN.
update public.mst_profile as profile
set invitation_status = 'SENT',
    invitation_attempted_at = auth_user.invited_at,
    invitation_sent_at = auth_user.invited_at
from auth.users as auth_user
where auth_user.id = profile.user_id
    and profile.role = 'COUPLE'
    and auth_user.invited_at is not null
    and auth_user.email_confirmed_at is null;

-- Records activation where the password is saved, so it does not depend on the browser reporting it.
create function public.record_customer_activation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    update public.mst_profile
    set invitation_status = 'ACTIVATED', activated_at = now()
    where user_id = new.id and role = 'COUPLE' and activated_at is null;
    return null;
end;
$$;

-- The email must already be confirmed: Auth can set a temporary password while it accepts the link.
create trigger record_customer_activation
after update of encrypted_password on auth.users
for each row
when (
    old.encrypted_password is distinct from new.encrypted_password
    and old.email_confirmed_at is not null
)
execute function public.record_customer_activation();

-- 2. Deactivated accounts ----------------------------------------------------------------------------

-- Auth refuses sign-in and session refresh while banned_until is in the future. An access token that was
-- already issued stays valid for up to an hour, so the row policies below also check the account. The
-- token of a deleted account is refused as well.
create function public.is_account_active()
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

-- Guests, wishes, photos and files are read through mst_event, so its policy covers them.
create policy "Deactivated accounts have no access"
on public.mst_profile as restrictive for all to authenticated
using ((select public.is_account_active()));

create policy "Deactivated accounts have no access"
on public.mst_event as restrictive for all to authenticated
using ((select public.is_account_active()));

create policy "Deactivated accounts have no access"
on public.trn_booking_request as restrictive for all to authenticated
using ((select public.is_account_active()));

-- Row policies do not apply inside these two functions. Change: each also requires an active account.
create or replace function public.withdraw_booking_request(target_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    update public.trn_booking_request
    set status = 'withdrawn'
    where id = target_request_id and customer_id = (select auth.uid()) and status = 'submitted'
        and public.is_account_active();
    if not found then
        raise sqlstate 'PT409' using message = 'This request is no longer open.', detail = 'REQUEST_NOT_OPEN';
    end if;
end;
$$;

create or replace function public.publish_event(target_event_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
    own_event public.mst_event;
    readable_names text;
    new_slug text;
begin
    select event.* into own_event
    from public.mst_event as event
    where event.id = target_event_id and event.customer_id = (select auth.uid())
        and public.is_account_active()
    for update;
    if not found then
        raise sqlstate 'PT404' using message = 'Event not found.', detail = 'EVENT_NOT_FOUND';
    end if;
    if own_event.cancelled_at is not null then
        raise sqlstate 'PT409' using message = 'This event is cancelled.', detail = 'EVENT_CANCELLED';
    end if;
    if own_event.published_at is not null then
        return own_event.slug;
    end if;
    if own_event.uploads_end_on < public.business_today() then
        raise sqlstate 'PT409' using message = 'The upload period has ended.', detail = 'UPLOAD_PERIOD_ENDED';
    end if;

    -- The random ending stops anyone from finding the event by guessing names.
    readable_names := regexp_replace(
        lower(concat_ws('-', own_event.bride_name, own_event.groom_name)), '[^a-z0-9]+', '-', 'g'
    );
    new_slug := btrim(
        btrim(left(readable_names, 60), '-') || '-' || left(replace(gen_random_uuid()::text, '-', ''), 10), '-'
    );

    begin
        update public.mst_event set slug = new_slug, published_at = now() where id = target_event_id;
    exception when check_violation then
        raise sqlstate 'PT409' using
            message = 'Complete the invitation before publishing.', detail = 'EVENT_NOT_READY';
    end;

    insert into public.aud_activity_log (action, event_id, actor_user_id)
    values ('event_published', target_event_id, (select auth.uid()));
    return new_slug;
end;
$$;

-- 3. Customer records --------------------------------------------------------------------------------

alter table public.aud_activity_log
    -- No foreign key, so the history outlives a deleted customer.
    add column customer_id uuid,
    drop constraint aud_activity_log_action_check,
    add constraint aud_activity_log_action_check check (
        action in (
            'package_created', 'package_updated', 'request_package_corrected', 'event_booked',
            'event_upgraded', 'event_extended', 'event_date_changed', 'event_published', 'event_cancelled',
            'customer_deactivated', 'customer_reactivated', 'customer_deleted'
        )
    );

-- Deleting a login anywhere, also in the dashboard or through the Admin API, must not remove requests.
alter table public.trn_booking_request
    drop constraint trn_booking_request_customer_id_fkey,
    add constraint trn_booking_request_customer_id_fkey
        foreign key (customer_id) references public.mst_profile (user_id) on delete restrict;

-- What an Admin sees of a customer, and which actions are allowed. The functions below enforce the same
-- values. It has no grants, because it reads auth.users.
create view public.vw_customer as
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
    ) as can_delete
from public.mst_profile as profile
join auth.users as auth_user on auth_user.id = profile.user_id
where profile.role = 'COUPLE';

-- These return more columns than before, so they are created again.
drop function public.list_customers(integer, integer);
drop function public.update_customer(uuid, text);
drop function public.get_customer(uuid);

create function public.list_customers(page_limit integer default 25, page_offset integer default 0)
returns setof public.vw_customer
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    perform public.require_customer_admin();

    if page_limit is null or page_limit not between 1 and 100 or page_offset is null or page_offset < 0 then
        raise invalid_parameter_value using message = 'Use a limit from 1 to 100 and a nonnegative offset.';
    end if;

    return query
    select * from public.vw_customer as customer
    order by customer.created_at desc, customer.user_id desc
    limit page_limit offset page_offset;
end;
$$;

create function public.get_customer(customer_id uuid)
returns setof public.vw_customer
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    perform public.require_customer_admin();

    if customer_id is null then
        raise invalid_parameter_value using message = 'A customer ID is required.';
    end if;

    return query select * from public.vw_customer as customer where customer.user_id = customer_id;

    if not found then
        raise sqlstate 'PT404' using message = 'Customer not found.', detail = 'CUSTOMER_NOT_FOUND';
    end if;
end;
$$;

-- Locks a customer that an Admin wants to change, so changes to one customer run one at a time.
create function public.lock_customer_for_admin(target_customer_id uuid)
returns public.vw_customer
language plpgsql
set search_path = ''
as $$
declare
    customer public.vw_customer;
begin
    perform public.require_customer_admin();

    -- Auth changes the user first and the activation trigger then changes the profile. Locking in the same
    -- order avoids a deadlock when a customer saves a password at this moment.
    perform 1 from auth.users where id = target_customer_id for update;
    perform 1 from public.mst_profile as profile
    where profile.user_id = target_customer_id and profile.role = 'COUPLE'
    for update;
    if not found then
        raise sqlstate 'PT404' using message = 'Customer not found.', detail = 'CUSTOMER_NOT_FOUND';
    end if;

    -- Read after the lock, so it includes changes that the lock waited for.
    select * into customer from public.vw_customer where user_id = target_customer_id;
    return customer;
end;
$$;

create function public.update_customer(customer_id uuid, new_full_name text)
returns setof public.vw_customer
language plpgsql
security definer
set search_path = ''
as $$
declare
    trimmed_name text := regexp_replace(new_full_name, '^[[:space:]]+|[[:space:]]+$', '', 'g');
begin
    perform public.require_customer_admin();

    if customer_id is null then
        raise invalid_parameter_value using message = 'A customer ID is required.';
    end if;
    if trimmed_name is null or char_length(trimmed_name) not between 1 and 120 then
        raise invalid_parameter_value using message = 'Full name must contain 1 to 120 characters.';
    end if;

    update public.mst_profile as profile
    set full_name = trimmed_name
    where profile.user_id = customer_id and profile.role = 'COUPLE';

    return query select * from public.get_customer(customer_id);
end;
$$;

-- 4. Admin actions -----------------------------------------------------------------------------------

-- Called by the resend-invitation function before it asks Auth to send. Returns the customer's email.
create function public.start_invitation_resend(customer_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
    customer public.vw_customer := public.lock_customer_for_admin(customer_id);
begin
    if not customer.can_resend_invitation then
        raise sqlstate 'PT409' using
            message = 'This customer cannot be invited again.', detail = 'INVITATION_NOT_ALLOWED';
    end if;
    if customer.resend_available_at > now() then
        raise sqlstate 'PT429' using
            message = 'An invitation was requested less than 5 minutes ago.', detail = 'INVITATION_TOO_SOON';
    end if;

    -- A customer who used the link without saving a password counts as confirmed, and Auth does not invite
    -- confirmed users. Their email becomes unconfirmed again, and the unfinished session ends.
    update auth.users set email_confirmed_at = null
    where id = customer.user_id and email_confirmed_at is not null;
    if found then
        delete from auth.sessions where user_id = customer.user_id;
    end if;

    update public.mst_profile
    set invitation_status = 'PENDING', invitation_attempted_at = now()
    where user_id = customer.user_id;

    return customer.email;
end;
$$;

-- Deactivating also ends the customer's sessions. Their events and guests are not affected.
-- This writes the column that the Auth Admin API writes for a ban. The API cannot end another user's
-- sessions, and it could not save the history in the same transaction.
create function public.set_customer_active(customer_id uuid, active boolean)
returns setof public.vw_customer
language plpgsql
security definer
set search_path = ''
as $$
declare
    customer public.vw_customer := public.lock_customer_for_admin(customer_id);
begin
    if active is null then
        raise invalid_parameter_value using message = 'Choose whether the account is active.';
    end if;

    if active <> customer.is_active then
        update auth.users
        -- Auth cannot read 'infinity' as a date.
        set banned_until = case when active then null else now() + interval '100 years' end
        where id = customer.user_id;
        if not active then
            delete from auth.sessions where user_id = customer.user_id;
        end if;

        insert into public.aud_activity_log (action, customer_id, actor_user_id)
        values (
            case when active then 'customer_reactivated' else 'customer_deactivated' end,
            customer.user_id, (select auth.uid())
        );
    end if;

    return query select * from public.vw_customer as updated where updated.user_id = customer.user_id;
end;
$$;

-- Writes the history and removes the login and profile in one transaction, so it cannot stop halfway.
-- With the Auth Admin API, a booking could arrive between the check and the deletion.
create function public.delete_customer(customer_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    customer public.vw_customer := public.lock_customer_for_admin(customer_id);
begin
    if not customer.can_delete then
        raise sqlstate 'PT409' using
            message = 'This customer has events or booking requests. Deactivate the account instead.',
            detail = 'CUSTOMER_HAS_RECORDS';
    end if;

    insert into public.aud_activity_log (action, customer_id, actor_user_id, details)
    values (
        'customer_deleted', customer.user_id, (select auth.uid()),
        jsonb_build_object(
            'full_name', customer.full_name,
            'created_at', customer.created_at,
            'invitation_status', customer.invitation_status
        )
    );

    -- The profile, identities and sessions are deleted with it.
    delete from auth.users where id = customer.user_id;
end;
$$;

-- 5. Permissions -------------------------------------------------------------------------------------

revoke all on table public.vw_customer from public, anon, authenticated, service_role;
revoke all on function public.record_customer_activation(), public.is_account_active(),
    public.list_customers(integer, integer), public.get_customer(uuid),
    public.lock_customer_for_admin(uuid), public.update_customer(uuid, text),
    public.start_invitation_resend(uuid), public.set_customer_active(uuid, boolean),
    public.delete_customer(uuid)
from public, anon, authenticated, service_role;

grant execute on function public.is_account_active(), public.list_customers(integer, integer),
    public.get_customer(uuid), public.update_customer(uuid, text),
    public.start_invitation_resend(uuid), public.set_customer_active(uuid, boolean),
    public.delete_customer(uuid)
to authenticated;
