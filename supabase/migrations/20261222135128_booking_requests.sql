-- Booking requests keep the price and package contents that were agreed, and Admins can record, correct,
-- decline and cancel them before the payment is confirmed. A payment is recorded only once.

-- 1. Agreed package ----------------------------------------------------------------------------------

alter table public.trn_booking_request
    -- The price when the package was chosen, with a promotion that was running at that moment.
    add column quoted_price_sen integer check (quoted_price_sen >= 0),
    -- The whole cfg_package row at that moment. It includes internal storage, so it is not granted.
    add column package_snapshot jsonb,
    drop constraint trn_booking_request_status_check,
    -- declined: refused by an Admin. cancelled: stopped by an Admin before payment. withdrawn: by the couple.
    add constraint trn_booking_request_status_check check (
        status in ('submitted', 'booked', 'declined', 'cancelled', 'withdrawn')
    );

-- Runs for couples and Admins alike, so neither can send their own price or contents.
create function public.snapshot_requested_package()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    -- Sets both to null when no package is chosen.
    select
        case
            when now() >= package.promo_starts_at and now() < package.promo_ends_at
                then package.promo_price_sen
            else package.price_sen
        end,
        to_jsonb(package)
    into new.quoted_price_sen, new.package_snapshot
    from public.cfg_package as package
    where package.id = new.package_id;
    return new;
end;
$$;

create trigger trn_booking_request_snapshot_package
before insert or update of package_id on public.trn_booking_request
for each row execute function public.snapshot_requested_package();

-- Open requests from before this migration get today's values, the only ones known. Closed ones stay empty.
update public.trn_booking_request set package_id = package_id
where status = 'submitted' and package_id is not null;

alter table public.trn_booking_request
    add constraint trn_booking_request_snapshot_complete check (
        status <> 'submitted' or num_nonnulls(package_id, quoted_price_sen, package_snapshot) in (0, 3)
    );

-- Stops a form that is submitted twice, by a couple or an Admin.
create unique index trn_booking_request_one_open_idx
on public.trn_booking_request (customer_id, event_date, lower(btrim(event_name)))
where status = 'submitted';

-- 2. History -----------------------------------------------------------------------------------------

alter table public.aud_activity_log
    add column booking_request_id uuid references public.trn_booking_request (id) on delete restrict,
    drop constraint aud_activity_log_action_check,
    add constraint aud_activity_log_action_check check (
        action in (
            'package_created', 'package_updated', 'request_created', 'request_corrected',
            'request_package_corrected', 'request_declined', 'request_cancelled', 'event_booked',
            'event_upgraded', 'event_extended', 'event_date_changed', 'event_published', 'event_cancelled',
            'customer_deactivated', 'customer_reactivated', 'customer_deleted'
        )
    ),
    drop constraint aud_activity_log_reason_given,
    add constraint aud_activity_log_reason_given check (
        reason is not null
        or action not in (
            'event_extended', 'event_date_changed', 'event_cancelled', 'request_declined', 'request_cancelled'
        )
    );

create index aud_activity_log_booking_request_idx on public.aud_activity_log (booking_request_id, created_at desc);

-- 3. One record per payment --------------------------------------------------------------------------

create index trn_event_purchase_reference_idx on public.trn_event_purchase (lower(btrim(payment_reference)));

-- Covers bookings and upgrades. Only a booking that replaces a cancelled event may repeat its reference, not
-- a later upgrade of it.
create function public.refuse_repeated_payment()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
    reference constant text := lower(btrim(new.payment_reference));
begin
    -- Two Admins could record the same payment at the same moment.
    perform pg_advisory_xact_lock(hashtextextended('payment:' || reference, 0));

    if exists (
        with recursive replaced as (
            select event.replaces_event_id as id from public.mst_event as event where event.id = new.event_id
            union
            select event.replaces_event_id from public.mst_event as event join replaced on replaced.id = event.id
        )
        select 1 from public.trn_event_purchase as purchase
        where lower(btrim(purchase.payment_reference)) = reference
            and not (new.kind = 'package' and exists (select 1 from replaced where replaced.id = purchase.event_id))
    ) then
        raise sqlstate 'PT409' using
            message = 'This payment reference is already recorded.', detail = 'PAYMENT_ALREADY_RECORDED';
    end if;
    return new;
end;
$$;

create trigger trn_event_purchase_refuse_repeated_payment
before insert on public.trn_event_purchase
for each row execute function public.refuse_repeated_payment();

-- 4. Shared steps ------------------------------------------------------------------------------------

-- Locks a customer who is about to get a booking. Deactivating or deleting the customer waits for it.
create function public.lock_customer_for_booking(target_customer_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
    perform public.require_customer_admin();

    perform 1 from public.mst_profile as profile
    where profile.user_id = target_customer_id and profile.role = 'COUPLE'
    for no key update;
    if not found then
        raise sqlstate 'PT404' using message = 'Customer not found.', detail = 'CUSTOMER_NOT_FOUND';
    end if;
    -- Read after the lock, so it includes a deactivation that the lock waited for.
    if not (select customer.is_active from public.vw_customer as customer
        where customer.user_id = target_customer_id) then
        raise sqlstate 'PT409' using
            message = 'This customer is deactivated.', detail = 'CUSTOMER_DEACTIVATED';
    end if;
end;
$$;

-- Locks a request that is not paid yet, so changes to one request run one at a time.
create function public.lock_open_request(target_request_id uuid)
returns public.trn_booking_request
language plpgsql
set search_path = ''
as $$
declare
    open_request public.trn_booking_request;
begin
    perform public.require_customer_admin();

    select request.* into open_request
    from public.trn_booking_request as request
    where request.id = target_request_id and request.status = 'submitted'
    for update;
    if not found then
        raise sqlstate 'PT409' using message = 'This request is no longer open.', detail = 'REQUEST_NOT_OPEN';
    end if;
    return open_request;
end;
$$;

-- 5. Requests, before payment ------------------------------------------------------------------------

-- Records a booking that a customer agreed with Dua Dara. It then follows the same steps as one that the
-- couple submitted.
create function public.create_booking_request(
    target_customer_id uuid,
    target_package_id uuid,
    new_event_name text,
    new_event_date date,
    new_venue_name text,
    attendance integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    new_request_id uuid;
begin
    perform public.lock_customer_for_booking(target_customer_id);

    if new_event_date is null or new_event_date < public.business_today() then
        raise invalid_parameter_value using message = 'Choose today or a later date.';
    end if;
    if not exists (
        select 1 from public.cfg_package as package
        where package.id = target_package_id and package.status <> 'inactive'
    ) then
        raise sqlstate 'PT409' using message = 'This package is not for sale.', detail = 'PACKAGE_UNAVAILABLE';
    end if;

    insert into public.trn_booking_request (
        customer_id, package_id, event_name, event_date, venue_name, expected_attendance
    )
    values (
        target_customer_id, target_package_id, btrim(new_event_name), new_event_date, btrim(new_venue_name),
        attendance
    )
    returning id into new_request_id;

    insert into public.aud_activity_log (action, booking_request_id, package_id, actor_user_id)
    values ('request_created', new_request_id, target_package_id, (select auth.uid()));
    return new_request_id;
end;
$$;

-- Corrects the wedding details. The package has its own function, because changing it changes the price.
create function public.correct_booking_request(
    target_request_id uuid,
    new_event_name text,
    new_event_date date,
    new_venue_name text,
    attendance integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    before_change public.trn_booking_request := public.lock_open_request(target_request_id);
    after_change public.trn_booking_request;
begin
    -- A past date may stay while other details are corrected.
    if new_event_date is distinct from before_change.event_date
        and (new_event_date is null or new_event_date < public.business_today()) then
        raise invalid_parameter_value using message = 'Choose today or a later date.';
    end if;

    update public.trn_booking_request as request
    set event_name = btrim(new_event_name),
        event_date = new_event_date,
        venue_name = btrim(new_venue_name),
        expected_attendance = attendance
    where request.id = target_request_id
    returning request.* into after_change;
    if after_change is not distinct from before_change then
        raise sqlstate 'PT409' using message = 'Nothing would change.', detail = 'NOTHING_TO_CHANGE';
    end if;

    insert into public.aud_activity_log (action, booking_request_id, actor_user_id, details)
    select 'request_corrected', target_request_id, (select auth.uid()),
        jsonb_build_object('before', details.before, 'after', details.after)
    from (
        select
            to_jsonb(before_change) - 'package_snapshot' as before,
            to_jsonb(after_change) - 'package_snapshot' as after
    ) as details;
end;
$$;

-- Change: the new package's price and contents replace the agreed ones, and the history names the request.
create or replace function public.correct_request_package(target_request_id uuid, new_package_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    before_change public.trn_booking_request := public.lock_open_request(target_request_id);
    new_price_sen integer;
begin
    if not exists (
        select 1 from public.cfg_package as package
        where package.id = new_package_id and package.status <> 'inactive'
    ) then
        raise sqlstate 'PT409' using message = 'This package is not for sale.', detail = 'PACKAGE_UNAVAILABLE';
    end if;
    if new_package_id = before_change.package_id then
        raise sqlstate 'PT409' using message = 'Nothing would change.', detail = 'NOTHING_TO_CHANGE';
    end if;

    update public.trn_booking_request as request set package_id = new_package_id
    where request.id = target_request_id
    returning request.quoted_price_sen into new_price_sen;

    insert into public.aud_activity_log (action, booking_request_id, package_id, actor_user_id, details)
    values (
        'request_package_corrected', target_request_id, new_package_id, (select auth.uid()),
        jsonb_build_object(
            'before', before_change.package_id, 'after', new_package_id,
            'price_sen_before', before_change.quoted_price_sen, 'price_sen_after', new_price_sen
        )
    );
end;
$$;

-- Change: declining needs a reason and is recorded.
drop function public.decline_booking_request(uuid);
create function public.decline_booking_request(target_request_id uuid, change_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    perform public.lock_open_request(target_request_id);
    update public.trn_booking_request set status = 'declined' where id = target_request_id;

    insert into public.aud_activity_log (action, booking_request_id, actor_user_id, reason)
    values ('request_declined', target_request_id, (select auth.uid()), change_reason);
end;
$$;

-- Stops a booking that was not paid, such as when the customer changes their mind. A paid booking is an
-- event, and cancel_event stops it.
create function public.cancel_booking_request(target_request_id uuid, change_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    perform public.lock_open_request(target_request_id);
    update public.trn_booking_request set status = 'cancelled' where id = target_request_id;

    insert into public.aud_activity_log (action, booking_request_id, actor_user_id, reason)
    values ('request_cancelled', target_request_id, (select auth.uid()), change_reason);
end;
$$;

-- 6. Confirming the payment --------------------------------------------------------------------------

-- Changes: a request is booked with its agreed package contents, also when that package was edited or
-- deactivated since. A deactivated customer cannot get a booking.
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
    new_venue_name text default null,
    replaced_event_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    package public.cfg_package;
    request public.trn_booking_request;
    new_event_id uuid;
begin
    -- The lock makes the duplicate check below safe when a form is submitted twice.
    perform public.lock_customer_for_booking(target_customer_id);

    if target_request_id is not null then
        request := public.lock_open_request(target_request_id);
        if request.customer_id <> target_customer_id then
            raise sqlstate 'PT409' using message = 'This request is no longer open.', detail = 'REQUEST_NOT_OPEN';
        end if;
        if request.package_id <> target_package_id then
            raise sqlstate 'PT409' using
                message = 'The request is for another package. Correct the request first.',
                detail = 'PACKAGE_NOT_REQUESTED';
        end if;
        -- Someone else corrected the request after this Admin opened it.
        if (btrim(request.event_name), request.event_date, btrim(request.venue_name), request.expected_attendance)
            is distinct from (btrim(new_event_name), new_event_date, btrim(new_venue_name), attendance) then
            raise sqlstate 'PT409' using
                message = 'The request has other details. Read it again first.', detail = 'REQUEST_CHANGED';
        end if;
        update public.trn_booking_request set status = 'booked' where id = target_request_id;
    end if;

    if request.package_snapshot is not null then
        package := jsonb_populate_record(null::public.cfg_package, request.package_snapshot);
    else
        select * into package from public.cfg_package where id = target_package_id and status <> 'inactive';
        if not found then
            raise sqlstate 'PT409' using
                message = 'This package is not for sale.', detail = 'PACKAGE_UNAVAILABLE';
        end if;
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

    if replaced_event_id is not null then
        perform 1 from public.mst_event as replaced
        where replaced.id = replaced_event_id
            and replaced.customer_id = target_customer_id
            and replaced.cancelled_at is not null
            and not public.is_event_replaced(replaced.id);
        if not found then
            raise sqlstate 'PT409' using
                message = 'Only a cancelled event of this customer can be replaced, and only once.',
                detail = 'EVENT_NOT_REPLACEABLE';
        end if;
    elsif exists (
        select 1
        from public.mst_event as cancelled
        join public.trn_event_purchase as purchase on purchase.event_id = cancelled.id
        where cancelled.customer_id = target_customer_id
            and cancelled.cancelled_at is not null
            and lower(btrim(purchase.payment_reference)) = lower(btrim(paid_reference))
            and not public.is_event_replaced(cancelled.id)
    ) then
        raise sqlstate 'PT409' using
            message = 'This payment belongs to a cancelled event. Say which event the booking replaces.',
            detail = 'REPLACEMENT_REQUIRED';
    end if;

    insert into public.mst_event (
        customer_id, booking_request_id, event_name, event_date, venue_name, expected_attendance,
        package_id, package_name, upload_days, retention_days, features, themes, photo_filters,
        replaces_event_id
    )
    values (
        target_customer_id, target_request_id, btrim(new_event_name), new_event_date, btrim(new_venue_name),
        attendance, package.id, package.name, package.upload_days, package.retention_days, package.features,
        package.themes, package.photo_filters, replaced_event_id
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

    insert into public.aud_activity_log (
        action, event_id, booking_request_id, package_id, actor_user_id, details
    )
    values (
        'event_booked', new_event_id, target_request_id, package.id, (select auth.uid()),
        jsonb_build_object(
            'amount_sen', paid_amount_sen,
            'after', public.event_entitlements(new_event_id),
            'replaces_event_id', replaced_event_id
        )
    );
    return new_event_id;
end;
$$;

-- 7. What an Admin sees ------------------------------------------------------------------------------

-- It has no grants, because it reads customer emails, internal storage and the history.
create view public.vw_booking_request as
select
    request.id, request.customer_id, customer.full_name as customer_name, customer.email as customer_email,
    customer.is_active as customer_is_active, request.event_name, request.event_date, request.venue_name,
    request.expected_attendance, request.features as wanted_features, request.status, request.created_at,
    request.package_id, request.quoted_price_sen, request.package_snapshot, event.id as event_id,
    (
        select log.reason from public.aud_activity_log as log
        where log.booking_request_id = request.id and log.action in ('request_declined', 'request_cancelled')
    ) as closing_reason
from public.trn_booking_request as request
join public.vw_customer as customer on customer.user_id = request.customer_id
left join public.mst_event as event on event.booking_request_id = request.id;

create function public.list_booking_requests(
    request_status text default null,
    target_customer_id uuid default null,
    page_limit integer default 25,
    page_offset integer default 0
)
returns setof public.vw_booking_request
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
    select * from public.vw_booking_request as request
    where (request_status is null or request.status = request_status)
        and (target_customer_id is null or request.customer_id = target_customer_id)
    order by request.created_at desc, request.id desc
    limit page_limit offset page_offset;
end;
$$;

create function public.get_booking_request(target_request_id uuid)
returns setof public.vw_booking_request
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    perform public.require_customer_admin();

    return query select * from public.vw_booking_request as request where request.id = target_request_id;
    if not found then
        raise sqlstate 'PT404' using message = 'Request not found.', detail = 'REQUEST_NOT_FOUND';
    end if;
end;
$$;

-- 8. Access ------------------------------------------------------------------------------------------

-- Every column except package_snapshot. Couples share the authenticated role with Admins.
revoke select on public.trn_booking_request from authenticated;
grant select (
    id, customer_id, event_name, event_date, venue_name, expected_attendance, features, status, created_at,
    package_id, quoted_price_sen
) on public.trn_booking_request to authenticated;

revoke all on table public.vw_booking_request from public, anon, authenticated, service_role;
revoke all on function public.snapshot_requested_package(), public.refuse_repeated_payment(),
    public.lock_customer_for_booking(uuid), public.lock_open_request(uuid),
    public.create_booking_request(uuid, uuid, text, date, text, integer),
    public.correct_booking_request(uuid, text, date, text, integer),
    public.decline_booking_request(uuid, text), public.cancel_booking_request(uuid, text),
    public.list_booking_requests(text, uuid, integer, integer), public.get_booking_request(uuid)
from public, anon, authenticated, service_role;

grant execute on function public.create_booking_request(uuid, uuid, text, date, text, integer),
    public.correct_booking_request(uuid, text, date, text, integer),
    public.decline_booking_request(uuid, text), public.cancel_booking_request(uuid, text),
    public.list_booking_requests(text, uuid, integer, integer), public.get_booking_request(uuid)
to authenticated;
