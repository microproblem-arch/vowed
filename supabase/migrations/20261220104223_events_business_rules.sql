-- Approved business rules for events: kept deadlines, package corrections on requests, and cancellation.

-- 1. Columns -----------------------------------------------------------------------------------------

-- What the couple asked for. Null when they leave the choice to Dua Dara.
alter table public.trn_booking_request
    add column package_id uuid references public.cfg_package (id) on delete restrict;

alter table public.mst_event
    add column cancelled_at timestamptz,
    -- The earliest last days a published event may have. Set when its date changes, so moving the event
    -- cannot take away time the couple already had.
    add column kept_uploads_end_on date,
    add column kept_retention_ends_on date,
    add constraint mst_event_kept_deadlines_in_order check (
        num_nonnulls(kept_uploads_end_on, kept_retention_ends_on) = 0
        or (
            num_nonnulls(kept_uploads_end_on, kept_retention_ends_on) = 2
            and kept_retention_ends_on > kept_uploads_end_on
        )
    ),
    alter column status set expression as (
        case
            when cancelled_at is not null then 'cancelled'
            when completed_at is not null then 'completed'
            when published_at is not null then 'published'
            else 'draft'
        end
    ),
    -- greatest ignores nulls.
    alter column uploads_end_on set expression as (greatest(event_date + upload_days, kept_uploads_end_on)),
    alter column retention_ends_on set expression as (
        greatest(event_date + retention_days, kept_retention_ends_on)
    );

alter table public.aud_activity_log
    drop constraint aud_activity_log_action_check,
    add constraint aud_activity_log_action_check check (
        action in (
            'package_created', 'package_updated', 'request_package_corrected', 'event_booked',
            'event_upgraded', 'event_extended', 'event_date_changed', 'event_published', 'event_cancelled'
        )
    ),
    drop constraint aud_activity_log_reason_given,
    add constraint aud_activity_log_reason_given check (
        reason is not null or action not in ('event_extended', 'event_date_changed', 'event_cancelled')
    );

-- 2. Booking requests and bookings -------------------------------------------------------------------

-- Corrects the package on a request before the purchase is confirmed. Afterwards, use upgrade_event, or
-- cancel_event and a new booking.
create function public.correct_request_package(target_request_id uuid, new_package_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    previous_package_id uuid;
begin
    perform public.require_customer_admin();

    select request.package_id into previous_package_id
    from public.trn_booking_request as request
    where request.id = target_request_id and request.status = 'submitted'
    for update;
    if not found then
        raise sqlstate 'PT409' using message = 'This request is no longer open.', detail = 'REQUEST_NOT_OPEN';
    end if;
    if not exists (
        select 1 from public.cfg_package as package
        where package.id = new_package_id and package.status <> 'inactive'
    ) then
        raise sqlstate 'PT409' using message = 'This package is not for sale.', detail = 'PACKAGE_UNAVAILABLE';
    end if;
    if new_package_id = previous_package_id then
        raise sqlstate 'PT409' using message = 'Nothing would change.', detail = 'NOTHING_TO_CHANGE';
    end if;

    update public.trn_booking_request set package_id = new_package_id where id = target_request_id;

    insert into public.aud_activity_log (action, package_id, actor_user_id, details)
    values (
        'request_package_corrected', new_package_id, (select auth.uid()),
        jsonb_build_object(
            'booking_request_id', target_request_id, 'before', previous_package_id, 'after', new_package_id
        )
    );
end;
$$;

-- Changes: the package must match the one on the request, and a cancelled event no longer blocks booking
-- the same event again with the same payment.
create or replace function public.create_booking(
    target_customer_id uuid,
    target_package_id uuid,
    new_event_name text,
    new_event_date date,
    attendance integer,
    paid_amount_sen integer,
    paid_reference text,
    paid_on date,
    target_request_id uuid default null,
    new_venue_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    package public.cfg_package;
    requested_package_id uuid;
    new_event_id uuid;
begin
    perform public.require_customer_admin();

    -- The lock makes the duplicate check below safe when a form is submitted twice.
    perform 1 from public.mst_profile as profile
    where profile.user_id = target_customer_id and profile.role = 'COUPLE'
    for no key update;
    if not found then
        raise sqlstate 'PT404' using message = 'Customer not found.', detail = 'CUSTOMER_NOT_FOUND';
    end if;

    select * into package from public.cfg_package where id = target_package_id and status <> 'inactive';
    if not found then
        raise sqlstate 'PT409' using message = 'This package is not for sale.', detail = 'PACKAGE_UNAVAILABLE';
    end if;

    if exists (
        select 1
        from public.mst_event as event
        join public.trn_event_purchase as purchase on purchase.event_id = event.id
        where event.customer_id = target_customer_id
            and event.event_date = new_event_date
            and event.event_name = btrim(new_event_name)
            and event.cancelled_at is null
            and purchase.payment_reference = btrim(paid_reference)
    ) then
        raise sqlstate 'PT409' using message = 'This booking already exists.', detail = 'DUPLICATE_BOOKING';
    end if;

    if target_request_id is not null then
        update public.trn_booking_request
        set status = 'booked'
        where id = target_request_id and customer_id = target_customer_id and status = 'submitted'
        returning package_id into requested_package_id;
        if not found then
            raise sqlstate 'PT409' using message = 'This request is no longer open.', detail = 'REQUEST_NOT_OPEN';
        end if;
        if requested_package_id <> package.id then
            raise sqlstate 'PT409' using
                message = 'The request is for another package. Correct the request first.',
                detail = 'PACKAGE_NOT_REQUESTED';
        end if;
    end if;

    insert into public.mst_event (
        customer_id, booking_request_id, event_name, event_date, venue_name, expected_attendance,
        package_id, package_name, upload_days, retention_days, features, themes, photo_filters
    )
    values (
        target_customer_id, target_request_id, btrim(new_event_name), new_event_date, btrim(new_venue_name),
        attendance, package.id, package.name, package.upload_days, package.retention_days, package.features,
        package.themes, package.photo_filters
    )
    returning id into new_event_id;

    insert into public.cfg_event_storage (event_id, allocation_gb)
    values (new_event_id, package.storage_allocation_gb);

    insert into public.trn_event_purchase (
        event_id, kind, package_id, package_name, entitlements, amount_sen, payment_reference, purchased_on,
        verified_by_user_id
    )
    values (
        new_event_id, 'package', package.id, package.name, public.event_entitlements(new_event_id),
        paid_amount_sen, btrim(paid_reference), paid_on, (select auth.uid())
    );

    insert into public.aud_activity_log (action, event_id, package_id, actor_user_id, details)
    values (
        'event_booked', new_event_id, package.id, (select auth.uid()),
        jsonb_build_object('amount_sen', paid_amount_sen, 'after', public.event_entitlements(new_event_id))
    );
    return new_event_id;
end;
$$;

-- 3. Event lifecycle ---------------------------------------------------------------------------------

-- Change: a cancelled event cannot be changed.
create or replace function public.lock_event_for_admin(target_event_id uuid)
returns public.mst_event
language plpgsql
set search_path = ''
as $$
declare
    locked_event public.mst_event;
begin
    perform public.require_customer_admin();

    select event.* into locked_event
    from public.mst_event as event where event.id = target_event_id
    for update;
    if not found then
        raise sqlstate 'PT404' using message = 'Event not found.', detail = 'EVENT_NOT_FOUND';
    end if;
    if locked_event.status = 'completed' then
        raise sqlstate 'PT409' using message = 'This event is completed.', detail = 'EVENT_COMPLETED';
    end if;
    if locked_event.status = 'cancelled' then
        raise sqlstate 'PT409' using message = 'This event is cancelled.', detail = 'EVENT_CANCELLED';
    end if;
    return locked_event;
end;
$$;

-- Moves a postponed or corrected event. A draft's deadlines always follow the new date. A published
-- event keeps its current deadlines as a minimum, unless the Admin explicitly allows shorter ones.
drop function public.update_event_date(uuid, date, text);
create function public.update_event_date(
    target_event_id uuid,
    new_event_date date,
    change_reason text,
    allow_shorter_deadlines boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    current_event public.mst_event := public.lock_event_for_admin(target_event_id);
    changed_event public.mst_event;
    keeps_deadlines constant boolean :=
        current_event.status = 'published' and allow_shorter_deadlines is not true;
begin
    if new_event_date is null or new_event_date < public.business_today() then
        raise invalid_parameter_value using message = 'Choose today or a later date.';
    end if;
    if new_event_date = current_event.event_date then
        raise sqlstate 'PT409' using message = 'Nothing would change.', detail = 'NOTHING_TO_CHANGE';
    end if;

    update public.mst_event as event
    set event_date = new_event_date,
        kept_uploads_end_on = case when keeps_deadlines then current_event.uploads_end_on end,
        kept_retention_ends_on = case when keeps_deadlines then current_event.retention_ends_on end
    where event.id = target_event_id
    returning event.* into changed_event;

    insert into public.aud_activity_log (action, event_id, actor_user_id, reason, details)
    values (
        'event_date_changed', target_event_id, (select auth.uid()), change_reason,
        jsonb_build_object(
            'before', jsonb_build_object(
                'event_date', current_event.event_date,
                'uploads_end_on', current_event.uploads_end_on,
                'retention_ends_on', current_event.retention_ends_on
            ),
            'after', jsonb_build_object(
                'event_date', changed_event.event_date,
                'uploads_end_on', changed_event.uploads_end_on,
                'retention_ends_on', changed_event.retention_ends_on
            ),
            'shorter_deadlines_allowed', allow_shorter_deadlines is true
        )
    );
end;
$$;

-- Stops an event for good. Guests lose access at once. The event, its purchases and its content stay.
-- Refunds are handled outside Vowed.
create function public.cancel_event(target_event_id uuid, change_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    current_event public.mst_event := public.lock_event_for_admin(target_event_id);
begin
    update public.mst_event set cancelled_at = now() where id = target_event_id;

    insert into public.aud_activity_log (action, event_id, actor_user_id, reason, details)
    values (
        'event_cancelled', target_event_id, (select auth.uid()), change_reason,
        jsonb_build_object('status_before', current_event.status)
    );
end;
$$;

-- Change: a cancelled event cannot be published, and its old link is not returned.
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

-- 4. Access ------------------------------------------------------------------------------------------

grant insert (package_id) on public.trn_booking_request to authenticated;

-- Couples may only ask for a package that is on sale. Admins can also assign a hidden one.
alter policy "Couples can send booking requests" on public.trn_booking_request
with check (
    customer_id = (select auth.uid())
    and exists (
        select 1 from public.mst_profile as profile
        where profile.user_id = (select auth.uid()) and profile.role = 'COUPLE'
    )
    and (
        package_id is null
        or package_id in (select on_sale.id from public.list_public_packages() as on_sale)
    )
);

alter policy "Couples can edit their own events until completion" on public.mst_event
using (customer_id = (select auth.uid()) and completed_at is null and cancelled_at is null);
alter policy "Couples can edit their own events until completion" on public.mst_event
rename to "Couples can edit their own events until completed or cancelled";

revoke all on function public.correct_request_package(uuid, uuid),
    public.update_event_date(uuid, date, text, boolean), public.cancel_event(uuid, text)
from public, anon, authenticated, service_role;
grant execute on function public.correct_request_package(uuid, uuid),
    public.update_event_date(uuid, date, text, boolean), public.cancel_event(uuid, text)
to authenticated;
