-- Admin event management: list and open events with their customer, read an event's history, and correct a
-- paid event without cancelling it.

-- 1. History -----------------------------------------------------------------------------------------

alter table public.aud_activity_log
    drop constraint aud_activity_log_action_check,
    add constraint aud_activity_log_action_check check (
        action in (
            'package_created', 'package_updated', 'request_created', 'request_approved', 'request_corrected',
            'request_package_corrected', 'request_declined', 'request_cancelled', 'event_booked',
            'event_corrected', 'event_upgraded', 'event_extended', 'event_date_changed', 'event_published',
            'event_cancelled', 'payment_resolved', 'customer_deactivated', 'customer_reactivated',
            'customer_deleted'
        )
    );

-- 2. Reading -----------------------------------------------------------------------------------------

-- Has no grants. Only the functions below read it, after checking the Admin.
create view public.vw_event as
select
    event.id,
    event.customer_id,
    customer.full_name as customer_name,
    customer.email as customer_email,
    customer.is_active as customer_is_active,
    event.booking_request_id,
    event.replaces_event_id,
    replacement.id as replaced_by_event_id,
    event.slug,
    event.event_name,
    event.event_date,
    event.start_time,
    event.venue_name,
    event.expected_attendance,
    event.bride_name,
    event.groom_name,
    event.package_name,
    event.upload_days,
    event.retention_days,
    event.features,
    event.uploads_end_on,
    event.retention_ends_on,
    event.kept_uploads_end_on,
    event.kept_retention_ends_on,
    event.published_at,
    event.cancelled_at,
    event.created_at,
    storage.allocation_gb,
    storage.internal_note,
    -- Nothing sets completed_at until the cleanup job exists, so the retention deadline ends an event.
    case
        when event.status = 'cancelled' then 'cancelled'
        when event.status = 'completed' or event.retention_ends_on < public.business_today() then 'ended'
        else event.status
    end as stage
from public.mst_event as event
join public.vw_customer as customer on customer.user_id = event.customer_id
join public.cfg_event_storage as storage on storage.event_id = event.id
left join public.mst_event as replacement on replacement.replaces_event_id = event.id;

-- `current` means draft or published. The weddings closest to today come first.
create function public.list_events(
    event_stage text default null,
    page_limit integer default 25,
    page_offset integer default 0
)
returns setof public.vw_event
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
    select * from public.vw_event as event
    where event_stage is null
        or event.stage = event_stage
        or (event_stage = 'current' and event.stage in ('draft', 'published'))
    order by abs(event.event_date - public.business_today()), event.id
    limit page_limit offset page_offset;
end;
$$;

create function public.get_event(target_event_id uuid)
returns setof public.vw_event
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    perform public.require_customer_admin();

    return query select * from public.vw_event as event where event.id = target_event_id;
    if not found then
        raise sqlstate 'PT404' using message = 'Event not found.', detail = 'EVENT_NOT_FOUND';
    end if;
end;
$$;

-- The newest 100 entries about one event and the booking it came from. `changes` lists only fields that an
-- Admin may see, so a value that is logged later does not appear here by itself.
create function public.list_event_history(target_event_id uuid)
returns table (
    id bigint,
    action text,
    actor_name text,
    reason text,
    changes jsonb,
    created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    perform public.require_customer_admin();

    return query
    select
        log.id,
        log.action,
        case
            when log.actor_user_id is null then 'Online payment'
            else coalesce(actor.full_name, 'Deleted account')
        end,
        log.reason,
        (
            select jsonb_agg(
                jsonb_build_object('field', new.key, 'before', old.value, 'after', new.value) order by new.key
            )
            from jsonb_each(
                case when jsonb_typeof(log.details -> 'before') = 'object' then log.details -> 'before' end
            ) as old
            join jsonb_each(
                case when jsonb_typeof(log.details -> 'after') = 'object' then log.details -> 'after' end
            ) as new on new.key = old.key
            where new.value is distinct from old.value
                and new.key in (
                    'event_name', 'event_date', 'venue_name', 'expected_attendance', 'package_name',
                    'upload_days', 'retention_days', 'storage_gb', 'uploads_end_on', 'retention_ends_on'
                )
        ),
        log.created_at
    from public.aud_activity_log as log
    left join public.mst_profile as actor on actor.user_id = log.actor_user_id
    where log.event_id = target_event_id
        or log.booking_request_id = (
            select event.booking_request_id from public.mst_event as event where event.id = target_event_id
        )
    order by log.id desc
    limit 100;
end;
$$;

-- 3. Changes -----------------------------------------------------------------------------------------

-- The event date has its own function, because deadlines count from it.
create function public.correct_event_details(
    target_event_id uuid,
    new_event_name text,
    new_venue_name text,
    attendance integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    before_change public.mst_event := public.lock_event_for_admin(target_event_id);
    after_change public.mst_event;
begin
    if coalesce(btrim(new_venue_name), '') = '' then
        raise invalid_parameter_value using message = 'Enter the venue.';
    end if;

    update public.mst_event as event
    set event_name = btrim(new_event_name),
        venue_name = btrim(new_venue_name),
        expected_attendance = attendance
    where event.id = target_event_id
    returning event.* into after_change;
    if after_change is not distinct from before_change then
        raise sqlstate 'PT409' using message = 'Nothing would change.', detail = 'NOTHING_TO_CHANGE';
    end if;

    insert into public.aud_activity_log (action, event_id, actor_user_id, details)
    values (
        'event_corrected', target_event_id, (select auth.uid()),
        jsonb_build_object(
            'before', jsonb_build_object(
                'event_name', before_change.event_name,
                'venue_name', before_change.venue_name,
                'expected_attendance', before_change.expected_attendance
            ),
            'after', jsonb_build_object(
                'event_name', after_change.event_name,
                'venue_name', after_change.venue_name,
                'expected_attendance', after_change.expected_attendance
            )
        )
    );
end;
$$;

-- Change: a deactivated customer cannot pay for an upgrade, as with bookings.
create or replace function public.upgrade_event(
    target_event_id uuid,
    target_package_id uuid,
    paid_amount_sen integer,
    paid_reference text,
    paid_on date
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    current_event public.mst_event := public.lock_event_for_admin(target_event_id);
    package public.cfg_package;
    entitlements_before jsonb := public.event_entitlements(target_event_id);
    entitlements_after jsonb;
begin
    perform public.lock_customer_for_booking(current_event.customer_id);

    select * into package from public.cfg_package where id = target_package_id and status <> 'inactive';
    if not found then
        raise sqlstate 'PT409' using message = 'This package is not for sale.', detail = 'PACKAGE_UNAVAILABLE';
    end if;

    update public.mst_event
    set package_id = package.id,
        package_name = package.name,
        upload_days = greatest(current_event.upload_days, package.upload_days),
        retention_days = greatest(current_event.retention_days, package.retention_days),
        features = array(select distinct unnest(current_event.features || package.features) order by 1),
        themes = array(select distinct unnest(current_event.themes || package.themes) order by 1),
        photo_filters = array(
            select distinct unnest(current_event.photo_filters || package.photo_filters) order by 1
        )
    where id = target_event_id;

    update public.cfg_event_storage
    set allocation_gb = greatest(allocation_gb, package.storage_allocation_gb)
    where event_id = target_event_id;

    -- Also stops a repeated request from being recorded twice: the second one adds nothing.
    select public.event_entitlements(target_event_id) into entitlements_after;
    if current_event.upload_days >= package.upload_days
        and current_event.retention_days >= package.retention_days
        and current_event.features @> package.features
        and current_event.themes @> package.themes
        and current_event.photo_filters @> package.photo_filters
        and entitlements_after -> 'storage_gb' = entitlements_before -> 'storage_gb' then
        raise sqlstate 'PT409' using
            message = 'This package adds nothing to the event.', detail = 'NOTHING_TO_UPGRADE';
    end if;

    insert into public.trn_event_purchase (
        event_id, kind, package_id, package_name, entitlements, amount_sen, payment_reference, purchased_on,
        verified_by_user_id
    )
    values (
        target_event_id, 'upgrade', package.id, package.name, entitlements_after, paid_amount_sen,
        btrim(paid_reference), paid_on, (select auth.uid())
    );

    insert into public.aud_activity_log (action, event_id, package_id, actor_user_id, details)
    values (
        'event_upgraded', target_event_id, package.id, (select auth.uid()),
        jsonb_build_object(
            'amount_sen', paid_amount_sen, 'before', entitlements_before, 'after', entitlements_after
        )
    );
end;
$$;

-- 4. Access ------------------------------------------------------------------------------------------

revoke all on table public.vw_event from public, anon, authenticated, service_role;
revoke all on function public.list_events(text, integer, integer), public.get_event(uuid),
    public.list_event_history(uuid), public.correct_event_details(uuid, text, text, integer)
from public, anon, authenticated, service_role;
grant execute on function public.list_events(text, integer, integer), public.get_event(uuid),
    public.list_event_history(uuid), public.correct_event_details(uuid, text, text, integer)
to authenticated;
