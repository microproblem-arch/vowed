-- When an Admin changes the package or add-ons of a booking, the customer has to know before anyone approves
-- or confirms a payment. When the total changes as well, the booking also needs a new approval.

-- approved_total_sen: the total that an Admin approved last. The current total is always calculated.
-- customer_update_needed: the package or add-ons changed, and no Admin has confirmed that the customer knows.
alter table public.trn_booking_request
    add column approved_total_sen integer check (approved_total_sen >= 0),
    add column customer_update_needed boolean not null default false;

-- These were approved under the earlier rule, so they stay payable.
update public.trn_booking_request
set approved_total_sen = public.booking_total_sen(id)
where status = 'approved';

alter table public.aud_activity_log
    drop constraint aud_activity_log_action_check,
    add constraint aud_activity_log_action_check check (action in (
        'package_created', 'package_updated', 'addon_created', 'addon_updated', 'addon_group_created',
        'addon_group_updated', 'setting_updated', 'request_created', 'request_approved',
        'request_reapproved', 'request_corrected', 'request_package_corrected', 'request_addons_corrected',
        'request_declined', 'request_cancelled', 'event_booked', 'event_corrected', 'event_upgraded',
        'event_extended', 'event_date_changed', 'event_published', 'event_cancelled', 'payment_resolved',
        'payment_corrected', 'customer_deactivated', 'customer_reactivated', 'customer_deleted'
    ));

-- Status, approval and confirmation are not part of what an Admin reviews.
create or replace function public.booking_version(target_request_id uuid)
returns text
language sql
stable
set search_path = ''
as $$
    select md5(
        (to_jsonb(request) - array['status', 'approved_total_sen', 'customer_update_needed'])::text
        || public.booking_addons(request.id)::text
    )
    from public.trn_booking_request as request
    where request.id = target_request_id;
$$;

create or replace view public.vw_booking_request as
select
    request.id, request.customer_id, customer.full_name as customer_name, customer.email as customer_email,
    customer.is_active as customer_is_active, request.contact_phone, request.event_name, request.event_date,
    request.venue_name, request.expected_attendance, request.features as wanted_features, request.status,
    request.created_at, request.package_id, request.quoted_price_sen, request.package_snapshot,
    public.booking_addons(request.id) as addons, public.booking_total_sen(request.id) as total_sen,
    public.booking_version(request.id) as version, event.id as event_id,
    (
        select log.reason from public.aud_activity_log as log
        where log.booking_request_id = request.id and log.action in ('request_declined', 'request_cancelled')
    ) as closing_reason,
    request.reference,
    request.approved_total_sen,
    request.customer_update_needed
from public.trn_booking_request as request
join public.vw_customer as customer on customer.user_id = request.customer_id
left join public.mst_event as event on event.booking_request_id = request.id;

-- Call after every change to the package or add-ons. Returns whether it ended an approval.
create function public.mark_booking_changed(target_request_id uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
    update public.trn_booking_request as request
    set customer_update_needed = true
    where request.id = target_request_id;

    update public.trn_booking_request as request
    set status = 'submitted'
    where request.id = target_request_id
        and request.status = 'approved'
        and request.approved_total_sen is distinct from public.booking_total_sen(request.id);
    return found;
end;
$$;

revoke all on function public.mark_booking_changed(uuid) from public, anon, authenticated, service_role;

create or replace function public.record_booking_request(
    target_customer_id uuid, target_package_id uuid, new_event_name text, new_event_date date,
    new_venue_name text, attendance integer, new_contact_phone text, chosen_addons jsonb,
    reviewed_total_sen integer, new_status text
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
    new_request_id uuid;
begin
    if new_event_date is null or new_event_date < public.business_today() then
        raise invalid_parameter_value using message = 'Choose today or a later date.';
    end if;
    if new_contact_phone is null then
        raise invalid_parameter_value using message = 'Enter a contact phone number.';
    end if;

    insert into public.trn_booking_request (
        customer_id, package_id, event_name, event_date, venue_name, expected_attendance, contact_phone, status
    )
    values (
        target_customer_id, target_package_id, btrim(new_event_name), new_event_date, btrim(new_venue_name),
        attendance, new_contact_phone, new_status
    )
    returning id into new_request_id;
    perform public.set_booking_addons(new_request_id, chosen_addons);

    if public.booking_total_sen(new_request_id) is distinct from reviewed_total_sen then
        raise sqlstate 'PT409' using message = 'A price has changed. Check the total again.', detail = 'PRICE_CHANGED';
    end if;

    if new_status = 'approved' then
        update public.trn_booking_request set approved_total_sen = reviewed_total_sen where id = new_request_id;
    end if;

    insert into public.aud_activity_log (action, booking_request_id, package_id, actor_user_id, details)
    values (
        'request_created', new_request_id, target_package_id, (select auth.uid()),
        jsonb_build_object('total_sen', reviewed_total_sen)
    );
    return new_request_id;
end;
$$;

create or replace function public.correct_booking_addons(target_request_id uuid, chosen_addons jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    lines_before jsonb;
    lines_after jsonb;
    total_before integer;
    approval_ended boolean;
begin
    perform public.lock_open_request(target_request_id);
    lines_before := public.booking_addons(target_request_id);
    total_before := public.booking_total_sen(target_request_id);
    perform public.set_booking_addons(target_request_id, chosen_addons);
    lines_after := public.booking_addons(target_request_id);
    if lines_after = lines_before then
        raise sqlstate 'PT409' using message = 'Nothing would change.', detail = 'NOTHING_TO_CHANGE';
    end if;

    approval_ended := public.mark_booking_changed(target_request_id);

    insert into public.aud_activity_log (action, booking_request_id, actor_user_id, details)
    values (
        'request_addons_corrected', target_request_id, (select auth.uid()),
        jsonb_build_object(
            'approval_ended', approval_ended,
            'before', jsonb_build_object('addons', lines_before, 'total_sen', total_before),
            'after', jsonb_build_object(
                'addons', lines_after, 'total_sen', public.booking_total_sen(target_request_id)
            )
        )
    );
end;
$$;

create or replace function public.correct_request_package(target_request_id uuid, new_package_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    before_change public.trn_booking_request := public.lock_open_request(target_request_id);
    after_change public.trn_booking_request;
    total_before integer := public.booking_total_sen(target_request_id);
    approval_ended boolean;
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
    returning request.* into after_change;
    approval_ended := public.mark_booking_changed(target_request_id);

    insert into public.aud_activity_log (action, booking_request_id, package_id, actor_user_id, details)
    values (
        'request_package_corrected', target_request_id, new_package_id, (select auth.uid()),
        jsonb_build_object(
            'approval_ended', approval_ended,
            'before', jsonb_build_object(
                'package_id', before_change.package_id,
                'package_name', before_change.package_snapshot ->> 'name',
                'total_sen', total_before
            ),
            'after', jsonb_build_object(
                'package_id', new_package_id,
                'package_name', after_change.package_snapshot ->> 'name',
                'total_sen', public.booking_total_sen(target_request_id)
            )
        )
    );
end;
$$;

-- Dropped first, because a second version with another parameter would make current calls ambiguous.
drop function public.approve_booking_request(uuid, text);
create function public.approve_booking_request(
    target_request_id uuid, reviewed_version text, customer_informed boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    request public.trn_booking_request := public.lock_open_request(target_request_id);
    new_total_sen integer := public.booking_total_sen(target_request_id);
    is_reapproval boolean := request.approved_total_sen is not null;
begin
    if request.status = 'approved' then
        raise sqlstate 'PT409' using message = 'Nothing would change.', detail = 'NOTHING_TO_CHANGE';
    end if;
    if request.package_id is null then
        raise sqlstate 'PT409' using message = 'Choose a package first.', detail = 'PACKAGE_REQUIRED';
    end if;
    if reviewed_version is distinct from public.booking_version(target_request_id) then
        raise sqlstate 'PT409' using
            message = 'The request has other details. Read it again first.', detail = 'REQUEST_CHANGED';
    end if;
    if request.customer_update_needed and customer_informed is not true then
        raise sqlstate 'PT409' using
            message = 'Tell the customer about the changes first.', detail = 'CUSTOMER_NOT_INFORMED';
    end if;

    update public.trn_booking_request
    set status = 'approved', approved_total_sen = new_total_sen, customer_update_needed = false
    where id = target_request_id;

    insert into public.aud_activity_log (action, booking_request_id, package_id, actor_user_id, details)
    values (
        case when is_reapproval then 'request_reapproved' else 'request_approved' end,
        target_request_id, request.package_id, (select auth.uid()),
        case
            when is_reapproval then jsonb_build_object(
                'before', jsonb_build_object('total_sen', request.approved_total_sen),
                'after', jsonb_build_object('total_sen', new_total_sen)
            )
            else jsonb_build_object('total_sen', new_total_sen)
        end || case
            when request.customer_update_needed then jsonb_build_object('customer_informed', true) else '{}'
        end
    );
end;
$$;

drop function public.confirm_booking_payment(uuid, text, integer, text, date);
create function public.confirm_booking_payment(
    target_request_id uuid, reviewed_version text, paid_amount_sen integer, paid_reference text, paid_on date,
    customer_informed boolean default false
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
    if request.customer_update_needed and customer_informed is not true then
        raise sqlstate 'PT409' using
            message = 'Tell the customer about the changes first.', detail = 'CUSTOMER_NOT_INFORMED';
    end if;
    if paid_amount_sen is distinct from public.booking_total_sen(target_request_id) then
        raise sqlstate 'PT409' using
            message = 'The payment must equal the booking total.', detail = 'AMOUNT_MISMATCH';
    end if;

    update public.trn_booking_request set status = 'booked', customer_update_needed = false
    where id = target_request_id;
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
        ) || case
            when request.customer_update_needed then jsonb_build_object('customer_informed', true) else '{}'
        end
    );
    return new_event_id;
end;
$$;

revoke all on function
    public.approve_booking_request(uuid, text, boolean),
    public.confirm_booking_payment(uuid, text, integer, text, date, boolean)
from public, anon, authenticated, service_role;
grant execute on function
    public.approve_booking_request(uuid, text, boolean),
    public.confirm_booking_payment(uuid, text, integer, text, date, boolean)
to authenticated;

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
                    'printed_invitations', 'total_sen', 'upload_days', 'retention_days', 'storage_gb', 'uploads_end_on',
                    'retention_ends_on', 'contact_phone', 'addons', 'payment_reference', 'purchased_on'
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

drop function public.list_own_bookings();
create function public.list_own_bookings()
returns table (
    id uuid, event_name text, event_date date, venue_name text, status text, package_name text,
    price_sen integer, addons jsonb, total_sen integer, reference text,
    printed_invitations integer, storage_gb integer, approved_total_sen integer, customer_update_needed boolean
)
language sql
stable
security definer
set search_path = ''
as $$
    select
        request.id, request.event_name, request.event_date, request.venue_name, request.status,
        request.package_snapshot ->> 'name', request.quoted_price_sen, public.booking_addons(request.id),
        public.booking_total_sen(request.id), request.reference,
        coalesce((request.package_snapshot ->> 'printed_invitations')::integer, 0),
        (request.package_snapshot ->> 'storage_allocation_gb')::integer,
        request.approved_total_sen, request.customer_update_needed
    from public.trn_booking_request as request
    where request.customer_id = (select auth.uid()) and public.is_account_active()
    order by request.created_at desc
    limit 50;
$$;

revoke all on function public.list_own_bookings() from public, anon, authenticated, service_role;
grant execute on function public.list_own_bookings() to authenticated;
