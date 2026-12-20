-- Links a new booking to the cancelled event it replaces, so one payment is not counted as revenue twice.

alter table public.mst_event
    add column replaces_event_id uuid unique references public.mst_event (id) on delete restrict;

create function public.is_event_replaced(target_event_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
    select exists (
        select 1 from public.mst_event as replacement where replacement.replaces_event_id = target_event_id
    );
$$;

-- Change: a booking can name the cancelled event it replaces, and must do so when it reuses that event's
-- payment reference. The amount is everything paid for the new event, including what was paid before.
drop function public.create_booking(uuid, uuid, text, date, integer, integer, text, date, uuid, text);
create function public.create_booking(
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
            and purchase.payment_reference = btrim(paid_reference)
            and not public.is_event_replaced(cancelled.id)
    ) then
        raise sqlstate 'PT409' using
            message = 'This payment belongs to a cancelled event. Say which event the booking replaces.',
            detail = 'REPLACEMENT_REQUIRED';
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

    insert into public.aud_activity_log (action, event_id, package_id, actor_user_id, details)
    values (
        'event_booked', new_event_id, package.id, (select auth.uid()),
        jsonb_build_object(
            'amount_sen', paid_amount_sen,
            'after', public.event_entitlements(new_event_id),
            'replaces_event_id', replaced_event_id
        )
    );
    return new_event_id;
end;
$$;

-- The purchases that count as revenue. The original rows stay in trn_event_purchase. A cancelled event that
-- was not replaced still counts, because refunds are handled outside Vowed.
create view public.revenue_purchase
with (security_invoker = true)
as
select purchase.*
from public.trn_event_purchase as purchase
where not exists (
    select 1 from public.mst_event as replacement where replacement.replaces_event_id = purchase.event_id
);

revoke all on table public.revenue_purchase from public, anon, authenticated, service_role;
grant select on public.revenue_purchase to authenticated;

revoke all on function public.is_event_replaced(uuid),
    public.create_booking(uuid, uuid, text, date, integer, integer, text, date, uuid, text, uuid)
from public, anon, authenticated, service_role;
grant execute on function public.create_booking(uuid, uuid, text, date, integer, integer, text, date, uuid, text, uuid)
to authenticated;
