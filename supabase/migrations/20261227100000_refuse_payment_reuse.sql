-- A payment pays for one event only, also after that event was cancelled. A new booking needs its own payment
-- for its full total. Refunds are handled outside Vowed, and a moved wedding uses update_event_date.
--
-- Nothing is deleted. mst_event.replaces_event_id and revenue_purchase stay, because an event that was booked
-- again under the old rule must keep counting once. Nothing sets that column any more.

-- Change: no exception for an event that replaces a cancelled one.
create or replace function public.refuse_repeated_payment()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
    reference constant text := lower(btrim(new.payment_reference));
begin
    if tg_op = 'UPDATE' and lower(btrim(old.payment_reference)) = reference then
        return new; -- Only the date or the spelling was corrected.
    end if;

    -- Two Admins could record the same payment at the same moment.
    perform pg_advisory_xact_lock(hashtextextended('payment:' || reference, 0));

    if exists (
        select 1 from public.trn_event_purchase as purchase
        where lower(btrim(purchase.payment_reference)) = reference
            and purchase.id <> new.id
    ) then
        raise sqlstate 'PT409' using
            message = 'This payment reference is already recorded.', detail = 'PAYMENT_ALREADY_RECORDED';
    end if;
    return new;
end;
$$;

drop function public.is_replacement_of(uuid, uuid);

-- Change: without replaced_event_id. REPLACEMENT_REQUIRED and EVENT_NOT_REPLACEABLE no longer exist, and a
-- repeated reference always returns PAYMENT_ALREADY_RECORDED.
drop function public.confirm_booking_payment(uuid, text, integer, text, date, uuid);
drop function public.is_event_replaced(uuid);
create function public.confirm_booking_payment(
    target_request_id uuid,
    reviewed_version text,
    paid_amount_sen integer,
    paid_reference text,
    paid_on date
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
        package_id, package_name, upload_days, retention_days, features, themes, photo_filters
    )
    values (
        request.customer_id, request.id, request.event_name, request.event_date, request.venue_name,
        request.expected_attendance, package.id, package.name, package.upload_days, package.retention_days,
        package.features, package.themes, package.photo_filters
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

revoke all on function public.confirm_booking_payment(uuid, text, integer, text, date)
from public, anon, authenticated, service_role;
grant execute on function public.confirm_booking_payment(uuid, text, integer, text, date) to authenticated;
