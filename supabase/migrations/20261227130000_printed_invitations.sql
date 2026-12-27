-- Packages can include printed invitation cards. Events keep the number that was agreed.

alter table public.cfg_package
    add column printed_invitations integer not null default 0 check (printed_invitations >= 0);

alter table public.mst_event
    add column printed_invitations integer not null default 0 check (printed_invitations >= 0);

grant insert (printed_invitations), update (printed_invitations) on public.cfg_package to authenticated;

create or replace view public.vw_event as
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
    end as stage,
    event.printed_invitations
from public.mst_event as event
join public.vw_customer as customer on customer.user_id = event.customer_id
join public.cfg_event_storage as storage on storage.event_id = event.id
left join public.mst_event as replacement on replacement.replaces_event_id = event.id;

-- The storage limit is part of what customers buy, so they can see it before booking.
drop function public.list_public_packages();
create function public.list_public_packages()
returns table (
    id uuid, name text, description text, recommended_for text, price_sen integer, promo_price_sen integer,
    promo_ends_at timestamptz, upload_days integer, retention_days integer,
    features public.package_feature[], themes public.wedding_theme[], photo_filters public.photo_filter[],
    badge text, printed_invitations integer, storage_gb integer
)
language sql
stable
security definer
set search_path = ''
as $$
    select
        package.id, package.name, package.description, package.recommended_for, package.price_sen,
        case when promo.is_running then package.promo_price_sen end,
        case when promo.is_running then package.promo_ends_at end,
        package.upload_days, package.retention_days, package.features, package.themes,
        package.photo_filters, package.badge, package.printed_invitations, package.storage_allocation_gb
    from public.cfg_package as package
    cross join lateral (
        select now() >= package.promo_starts_at and now() < package.promo_ends_at as is_running
    ) as promo
    where package.status = 'active'
    order by package.display_order, package.name;
$$;

revoke all on function public.list_public_packages() from public, anon, authenticated, service_role;
grant execute on function public.list_public_packages() to anon, authenticated;

create or replace function public.event_entitlements(target_event_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
    select jsonb_build_object(
        'package_name', event.package_name,
        'printed_invitations', event.printed_invitations,
        'upload_days', event.upload_days,
        'retention_days', event.retention_days,
        'storage_gb', storage.allocation_gb,
        'features', event.features,
        'themes', event.themes,
        'photo_filters', event.photo_filters
    )
    from public.mst_event as event
    join public.cfg_event_storage as storage on storage.event_id = event.id
    where event.id = target_event_id;
$$;

create or replace function public.confirm_booking_payment(
    target_request_id uuid, reviewed_version text, paid_amount_sen integer, paid_reference text, paid_on date
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    request public.trn_booking_request;
    package public.cfg_package;
    new_event_id uuid;
begin
    perform public.require_customer_admin();

    select * into request from public.trn_booking_request where id = target_request_id;
    if not found then
        raise sqlstate 'PT404' using message = 'Request not found.', detail = 'REQUEST_NOT_FOUND';
    end if;
    -- The same order as everywhere else: the customer, then the request.
    perform public.lock_customer_for_booking(request.customer_id);
    request := public.lock_open_request(target_request_id);
    if request.status <> 'approved' then
        raise sqlstate 'PT409' using message = 'Approve this request first.', detail = 'REQUEST_NOT_APPROVED';
    end if;
    if reviewed_version is distinct from public.booking_version(target_request_id) then
        raise sqlstate 'PT409' using
            message = 'The request has other details. Read it again first.', detail = 'REQUEST_CHANGED';
    end if;
    if paid_amount_sen is distinct from public.booking_total_sen(target_request_id) then
        raise sqlstate 'PT409' using
            message = 'The payment must equal the booking total.', detail = 'AMOUNT_MISMATCH';
    end if;

    update public.trn_booking_request set status = 'booked' where id = target_request_id;
    package := jsonb_populate_record(null::public.cfg_package, request.package_snapshot);

    insert into public.mst_event (
        customer_id, booking_request_id, event_name, event_date, venue_name, expected_attendance,
        package_id, package_name, printed_invitations, upload_days, retention_days, features, themes, photo_filters
    )
    values (
        request.customer_id, request.id, request.event_name, request.event_date, request.venue_name,
        request.expected_attendance, package.id, package.name,
        -- Bookings from before this column agreed no printed invitations.
        coalesce(package.printed_invitations, 0), package.upload_days, package.retention_days, package.features,
        package.themes, package.photo_filters
    )
    returning id into new_event_id;

    insert into public.cfg_event_storage (event_id, allocation_gb)
    values (new_event_id, package.storage_allocation_gb);

    -- A trigger refuses a payment reference that is already recorded, also for a cancelled event.
    insert into public.trn_event_purchase (
        event_id, kind, package_id, package_name, entitlements, amount_sen, payment_reference, purchased_on,
        verified_by_user_id
    )
    values (
        new_event_id, 'package', package.id, package.name, public.event_entitlements(new_event_id),
        paid_amount_sen, btrim(paid_reference), paid_on, (select auth.uid())
    );

    insert into public.aud_activity_log (
        action, event_id, booking_request_id, package_id, actor_user_id, details
    )
    values (
        'event_booked', new_event_id, target_request_id, package.id, (select auth.uid()),
        jsonb_build_object(
            'amount_sen', paid_amount_sen,
            'after', public.event_entitlements(new_event_id),
            'addons', public.booking_addons(target_request_id)
        )
    );
    return new_event_id;
end;
$$;

create or replace function public.upgrade_event(
    target_event_id uuid, target_package_id uuid, paid_amount_sen integer, paid_reference text, paid_on date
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
        printed_invitations = greatest(current_event.printed_invitations, package.printed_invitations),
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
    if current_event.printed_invitations >= package.printed_invitations
        and current_event.upload_days >= package.upload_days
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

create or replace function public.list_event_history(target_event_id uuid)
returns table (
    id bigint, action text, actor_name text, reason text, changes jsonb, created_at timestamptz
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
                jsonb_build_object(
                    'field', new.key,
                    'before', public.history_value(new.key, old.value),
                    'after', public.history_value(new.key, new.value)
                ) order by new.key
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
                    'printed_invitations', 'upload_days', 'retention_days', 'storage_gb', 'uploads_end_on', 'retention_ends_on',
                    'contact_phone', 'addons', 'payment_reference', 'purchased_on'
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
