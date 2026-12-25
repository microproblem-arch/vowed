-- Add-on services, one total per booking, a contact phone, and payments that an Admin confirms.

-- 1. Tables ------------------------------------------------------------------------------------------

-- Optional products and services, such as printed QR codes. An Admin checks availability by hand.
create table public.cfg_addon (
    id uuid primary key default gen_random_uuid(),
    name text not null unique check (char_length(btrim(name)) between 1 and 60),
    description text not null default '' check (char_length(description) <= 300),
    unit_price_sen integer not null check (unit_price_sen >= 0),
    max_quantity integer not null default 1 check (max_quantity >= 1),
    status text not null default 'inactive' check (status in ('active', 'inactive')),
    created_at timestamptz not null default now()
);

-- What a customer agreed to. The name and price are copies, so later changes to the add-on do not reach them.
create table public.trn_booking_addon (
    booking_request_id uuid not null references public.trn_booking_request (id) on delete restrict,
    addon_id uuid not null references public.cfg_addon (id) on delete restrict,
    addon_name text not null,
    unit_price_sen integer not null check (unit_price_sen >= 0),
    quantity integer not null check (quantity >= 1),
    total_sen integer not null generated always as (unit_price_sen * quantity) stored,
    primary key (booking_request_id, addon_id)
);
create index trn_booking_addon_addon_idx on public.trn_booking_addon (addon_id);

alter table public.trn_booking_request
    -- Digits with the country code, such as 60123456789. Empty for bookings from before this migration.
    add column contact_phone text check (contact_phone ~ '^[1-9][0-9]{7,14}$');

alter table public.aud_activity_log
    add column addon_id uuid references public.cfg_addon (id) on delete restrict,
    drop constraint aud_activity_log_action_check,
    add constraint aud_activity_log_action_check check (
        action in (
            'package_created', 'package_updated', 'addon_created', 'addon_updated', 'request_created',
            'request_approved', 'request_corrected', 'request_package_corrected', 'request_addons_corrected',
            'request_declined', 'request_cancelled', 'event_booked', 'event_corrected', 'event_upgraded',
            'event_extended', 'event_date_changed', 'event_published', 'event_cancelled', 'payment_resolved',
            'payment_corrected', 'customer_deactivated', 'customer_reactivated', 'customer_deleted'
        )
    ),
    drop constraint aud_activity_log_reason_given,
    add constraint aud_activity_log_reason_given check (
        reason is not null
        or action not in (
            'event_extended', 'event_date_changed', 'event_cancelled', 'request_declined', 'request_cancelled',
            'payment_resolved', 'payment_corrected'
        )
    );

create function public.log_addon_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if tg_op = 'INSERT' then
        insert into public.aud_activity_log (action, addon_id, actor_user_id, details)
        values ('addon_created', new.id, (select auth.uid()), jsonb_build_object('after', to_jsonb(new)));
    elsif new is distinct from old then
        insert into public.aud_activity_log (action, addon_id, actor_user_id, details)
        values (
            'addon_updated', new.id, (select auth.uid()),
            jsonb_build_object('before', to_jsonb(old), 'after', to_jsonb(new))
        );
    end if;
    return null;
end;
$$;

create trigger cfg_addon_log_change
after insert or update on public.cfg_addon
for each row execute function public.log_addon_change();

-- The add-ons on sale, for customers and the public website.
create function public.list_public_addons()
returns table (id uuid, name text, description text, unit_price_sen integer, max_quantity integer)
language sql
stable
security definer
set search_path = ''
as $$
    select addon.id, addon.name, addon.description, addon.unit_price_sen, addon.max_quantity
    from public.cfg_addon as addon
    where addon.status = 'active'
    order by addon.name;
$$;

-- 2. Total and add-ons of a booking ------------------------------------------------------------------

-- The agreed package price plus every add-on. The only place that adds them up. Null without a package.
create function public.booking_total_sen(target_request_id uuid)
returns integer
language sql
stable
set search_path = ''
as $$
    select (
        request.quoted_price_sen + coalesce((
            select sum(line.total_sen) from public.trn_booking_addon as line
            where line.booking_request_id = request.id
        ), 0)
    )::integer
    from public.trn_booking_request as request
    where request.id = target_request_id;
$$;

create function public.booking_addons(target_request_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
    select coalesce(
        jsonb_agg(
            jsonb_build_object(
                'addon_id', line.addon_id, 'name', line.addon_name, 'unit_price_sen', line.unit_price_sen,
                'quantity', line.quantity, 'total_sen', line.total_sen
            ) order by line.addon_name, line.addon_id
        ),
        '[]'
    )
    from public.trn_booking_addon as line
    where line.booking_request_id = target_request_id;
$$;

-- Changes with every correction, but not with the status. An Admin approves or confirms the version they read,
-- so a correction by someone else meanwhile is never accepted unseen.
create function public.booking_version(target_request_id uuid)
returns text
language sql
stable
set search_path = ''
as $$
    select md5((to_jsonb(request) - 'status')::text || public.booking_addons(request.id)::text)
    from public.trn_booking_request as request
    where request.id = target_request_id;
$$;

-- Makes `chosen_addons`, a list of {addon_id, quantity}, the add-ons of a booking. An add-on that was agreed
-- before keeps its name and price, also when only its quantity changes. A new one gets today's price.
create function public.set_booking_addons(target_request_id uuid, chosen_addons jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
    chosen record;
    addon public.cfg_addon;
    agreed_quantity integer;
begin
    if jsonb_typeof(chosen_addons) is distinct from 'array' then
        raise invalid_parameter_value using message = 'Send the add-ons as a list.';
    end if;
    if (
        select count(*) <> count(distinct item.addon_id)
        from jsonb_to_recordset(chosen_addons) as item (addon_id uuid)
    ) then
        raise invalid_parameter_value using message = 'Name each add-on once.';
    end if;

    delete from public.trn_booking_addon as line
    where line.booking_request_id = target_request_id
        and not exists (
            select 1 from jsonb_to_recordset(chosen_addons) as item (addon_id uuid)
            where item.addon_id = line.addon_id
        );

    for chosen in
        select item.addon_id, item.quantity
        from jsonb_to_recordset(chosen_addons) as item (addon_id uuid, quantity integer)
    loop
        if chosen.quantity is null or chosen.quantity < 1 then
            raise invalid_parameter_value using message = 'Choose a quantity of 1 or more.';
        end if;

        select line.quantity into agreed_quantity
        from public.trn_booking_addon as line
        where line.booking_request_id = target_request_id and line.addon_id = chosen.addon_id;
        -- What was agreed stays valid, and so does less of it, also when the add-on was changed since.
        continue when agreed_quantity = chosen.quantity;

        select * into addon from public.cfg_addon as offered where offered.id = chosen.addon_id;
        if agreed_quantity is null and addon.status is distinct from 'active' then
            raise sqlstate 'PT409' using message = 'This add-on is not for sale.', detail = 'ADDON_UNAVAILABLE';
        end if;
        if chosen.quantity > greatest(addon.max_quantity, agreed_quantity) then
            raise sqlstate 'PT409' using
                message = 'This is more than the maximum quantity.', detail = 'ADDON_QUANTITY_EXCEEDED';
        end if;

        insert into public.trn_booking_addon (
            booking_request_id, addon_id, addon_name, unit_price_sen, quantity
        )
        values (target_request_id, addon.id, addon.name, addon.unit_price_sen, chosen.quantity)
        on conflict (booking_request_id, addon_id) do update set quantity = excluded.quantity;
    end loop;
end;
$$;

-- 3. Sending and recording a booking -----------------------------------------------------------------

-- Saves a booking with its add-ons. It has no grants: the two functions below check who may call it.
-- `reviewed_total_sen` is the total the caller saw, so a price that changed meanwhile is never agreed unseen.
create function public.record_booking_request(
    target_customer_id uuid,
    target_package_id uuid,
    new_event_name text,
    new_event_date date,
    new_venue_name text,
    attendance integer,
    new_contact_phone text,
    chosen_addons jsonb,
    reviewed_total_sen integer,
    new_status text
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

    insert into public.aud_activity_log (action, booking_request_id, package_id, actor_user_id, details)
    values (
        'request_created', new_request_id, target_package_id, (select auth.uid()),
        jsonb_build_object('total_sen', reviewed_total_sen)
    );
    return new_request_id;
end;
$$;

-- A signed-in couple sends a booking, which waits for an Admin. Replaces the direct insert.
create function public.submit_booking_request(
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

-- Change: also takes the phone, the add-ons and the total. It is still approved at once.
drop function public.create_booking_request(uuid, uuid, text, date, text, integer);
create function public.create_booking_request(
    target_customer_id uuid,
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
    perform public.require_customer_admin();
    perform public.lock_customer_for_booking(target_customer_id);
    if not exists (
        select 1 from public.cfg_package as package
        where package.id = target_package_id and package.status <> 'inactive'
    ) then
        raise sqlstate 'PT409' using message = 'This package is not for sale.', detail = 'PACKAGE_UNAVAILABLE';
    end if;
    return public.record_booking_request(
        target_customer_id, target_package_id, new_event_name, new_event_date, new_venue_name, attendance,
        new_contact_phone, chosen_addons, reviewed_total_sen, 'approved'
    );
end;
$$;

-- 4. Corrections and approval ------------------------------------------------------------------------

-- Change: also corrects the phone, and bookings from before this migration get one here.
drop function public.correct_booking_request(uuid, text, date, text, integer);
create function public.correct_booking_request(
    target_request_id uuid,
    new_event_name text,
    new_event_date date,
    new_venue_name text,
    attendance integer,
    new_contact_phone text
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
    if new_contact_phone is null then
        raise invalid_parameter_value using message = 'Enter a contact phone number.';
    end if;

    update public.trn_booking_request as request
    set event_name = btrim(new_event_name),
        event_date = new_event_date,
        venue_name = btrim(new_venue_name),
        expected_attendance = attendance,
        contact_phone = new_contact_phone
    where request.id = target_request_id
    returning request.* into after_change;
    if after_change is not distinct from before_change then
        raise sqlstate 'PT409' using message = 'Nothing would change.', detail = 'NOTHING_TO_CHANGE';
    end if;

    insert into public.aud_activity_log (action, booking_request_id, actor_user_id, details)
    values (
        'request_corrected', target_request_id, (select auth.uid()),
        jsonb_build_object(
            'before', to_jsonb(before_change) - 'package_snapshot',
            'after', to_jsonb(after_change) - 'package_snapshot'
        )
    );
end;
$$;

-- Replaces the add-ons of an unpaid booking, such as when one is not available.
create function public.correct_booking_addons(target_request_id uuid, chosen_addons jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    lines_before jsonb;
    lines_after jsonb;
    total_before integer;
begin
    perform public.lock_open_request(target_request_id);
    lines_before := public.booking_addons(target_request_id);
    total_before := public.booking_total_sen(target_request_id);
    perform public.set_booking_addons(target_request_id, chosen_addons);
    lines_after := public.booking_addons(target_request_id);
    if lines_after = lines_before then
        raise sqlstate 'PT409' using message = 'Nothing would change.', detail = 'NOTHING_TO_CHANGE';
    end if;

    insert into public.aud_activity_log (action, booking_request_id, actor_user_id, details)
    values (
        'request_addons_corrected', target_request_id, (select auth.uid()),
        jsonb_build_object(
            'before', jsonb_build_object('addons', lines_before, 'total_sen', total_before),
            'after', jsonb_build_object(
                'addons', lines_after, 'total_sen', public.booking_total_sen(target_request_id)
            )
        )
    );
end;
$$;

-- Change: names the version that the Admin reviewed instead of the package and its price.
drop function public.approve_booking_request(uuid, uuid, integer);
create function public.approve_booking_request(target_request_id uuid, reviewed_version text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    request public.trn_booking_request := public.lock_open_request(target_request_id);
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
    update public.trn_booking_request set status = 'approved' where id = target_request_id;

    insert into public.aud_activity_log (action, booking_request_id, package_id, actor_user_id, details)
    values (
        'request_approved', target_request_id, request.package_id, (select auth.uid()),
        jsonb_build_object('total_sen', public.booking_total_sen(target_request_id))
    );
end;
$$;

-- 5. Payment -----------------------------------------------------------------------------------------

drop function public.create_booking(
    uuid, uuid, text, date, integer, integer, text, date, uuid, text, uuid
);
drop function public.book_event(
    uuid, uuid, text, date, text, integer, integer, text, date, uuid, uuid, uuid, uuid
);

-- Turns an approved booking into an event, after an Admin checked that the whole total arrived. The only way
-- to create an event. Everything comes from the booking, so nobody can change it while confirming.
create function public.confirm_booking_payment(
    target_request_id uuid,
    reviewed_version text,
    paid_amount_sen integer,
    paid_reference text,
    paid_on date,
    replaced_event_id uuid default null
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

    if replaced_event_id is not null then
        perform 1 from public.mst_event as replaced
        where replaced.id = replaced_event_id
            and replaced.customer_id = request.customer_id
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
        where cancelled.customer_id = request.customer_id
            and cancelled.cancelled_at is not null
            and lower(btrim(purchase.payment_reference)) = lower(btrim(paid_reference))
            and not public.is_event_replaced(cancelled.id)
    ) then
        raise sqlstate 'PT409' using
            message = 'This payment belongs to a cancelled event. Say which event the booking replaces.',
            detail = 'REPLACEMENT_REQUIRED';
    end if;

    update public.trn_booking_request set status = 'booked' where id = target_request_id;
    package := jsonb_populate_record(null::public.cfg_package, request.package_snapshot);

    insert into public.mst_event (
        customer_id, booking_request_id, event_name, event_date, venue_name, expected_attendance,
        package_id, package_name, upload_days, retention_days, features, themes, photo_filters,
        replaces_event_id
    )
    values (
        request.customer_id, request.id, request.event_name, request.event_date, request.venue_name,
        request.expected_attendance, package.id, package.name, package.upload_days, package.retention_days,
        package.features, package.themes, package.photo_filters, replaced_event_id
    )
    returning id into new_event_id;

    insert into public.cfg_event_storage (event_id, allocation_gb)
    values (new_event_id, package.storage_allocation_gb);

    -- A trigger refuses a payment reference that is already recorded.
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
            'addons', public.booking_addons(target_request_id),
            'replaces_event_id', replaced_event_id
        )
    );
    return new_event_id;
end;
$$;

-- Whether `later_event_id` was booked in place of `earlier_event_id`, directly or through others in between.
create function public.is_replacement_of(later_event_id uuid, earlier_event_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
    with recursive replaced as (
        select event.replaces_event_id as id from public.mst_event as event where event.id = later_event_id
        union
        select event.replaces_event_id from public.mst_event as event join replaced on replaced.id = event.id
    )
    select exists (select 1 from replaced where replaced.id = earlier_event_id);
$$;

-- Change: also checks a corrected reference, so the row itself is left out. The package payment of a
-- replacement may share its reference with the event it replaces, whichever of the two is saved last.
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
            and not (new.kind = 'package' and public.is_replacement_of(new.event_id, purchase.event_id))
            and not (purchase.kind = 'package' and public.is_replacement_of(purchase.event_id, new.event_id))
    ) then
        raise sqlstate 'PT409' using
            message = 'This payment reference is already recorded.', detail = 'PAYMENT_ALREADY_RECORDED';
    end if;
    return new;
end;
$$;

drop trigger trn_event_purchase_refuse_repeated_payment on public.trn_event_purchase;
create trigger trn_event_purchase_refuse_repeated_payment
before insert or update of payment_reference on public.trn_event_purchase
for each row execute function public.refuse_repeated_payment();

-- Corrects a typing mistake in the reference or date. The amount always equals what was agreed, so it cannot
-- be changed. It does not create, cancel or change an event.
create function public.correct_payment(
    target_purchase_id uuid,
    new_reference text,
    new_paid_on date,
    change_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    before_change public.trn_event_purchase;
begin
    perform public.require_customer_admin();

    select * into before_change from public.trn_event_purchase where id = target_purchase_id for update;
    if not found then
        raise sqlstate 'PT404' using message = 'Payment not found.', detail = 'PAYMENT_NOT_FOUND';
    end if;
    if (btrim(new_reference), new_paid_on)
        is not distinct from (before_change.payment_reference, before_change.purchased_on) then
        raise sqlstate 'PT409' using message = 'Nothing would change.', detail = 'NOTHING_TO_CHANGE';
    end if;

    update public.trn_event_purchase
    set payment_reference = btrim(new_reference), purchased_on = new_paid_on
    where id = target_purchase_id;

    insert into public.aud_activity_log (action, event_id, actor_user_id, reason, details)
    values (
        'payment_corrected', before_change.event_id, (select auth.uid()), change_reason,
        jsonb_build_object(
            'purchase_id', target_purchase_id,
            'before', jsonb_build_object(
                'payment_reference', before_change.payment_reference, 'purchased_on', before_change.purchased_on
            ),
            'after', jsonb_build_object('payment_reference', btrim(new_reference), 'purchased_on', new_paid_on)
        )
    );
end;
$$;

-- 6. What people see ---------------------------------------------------------------------------------

-- Change: shows the add-ons, total and phone, and no online payment.
drop function public.list_booking_requests(text, uuid, integer, integer);
drop function public.get_booking_request(uuid);
drop view public.vw_booking_request;

-- It has no grants, because it reads customer emails, internal storage and the history.
create view public.vw_booking_request as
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
    ) as closing_reason
from public.trn_booking_request as request
join public.vw_customer as customer on customer.user_id = request.customer_id
left join public.mst_event as event on event.booking_request_id = request.id;

-- 'open' finds bookings that wait for an Admin or for the payment.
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
    where (
            request_status is null
            or request.status = request_status
            or (request_status = 'open' and request.status in ('submitted', 'approved'))
        )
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

-- A customer's newest bookings. The package name comes from the snapshot, which couples cannot read because it
-- holds internal storage.
drop function public.list_own_bookings();
create function public.list_own_bookings()
returns table (
    id uuid,
    event_name text,
    event_date date,
    venue_name text,
    status text,
    package_name text,
    price_sen integer,
    addons jsonb,
    total_sen integer
)
language sql
stable
security definer
set search_path = ''
as $$
    select
        request.id, request.event_name, request.event_date, request.venue_name, request.status,
        request.package_snapshot ->> 'name', request.quoted_price_sen, public.booking_addons(request.id),
        public.booking_total_sen(request.id)
    from public.trn_booking_request as request
    where request.customer_id = (select auth.uid()) and public.is_account_active()
    order by request.created_at desc
    limit 50;
$$;

-- Change: shows corrected phones and payments, and add-ons as text such as "Printed QR code × 20".
create or replace function public.list_event_history(target_event_id uuid)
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
                    'upload_days', 'retention_days', 'storage_gb', 'uploads_end_on', 'retention_ends_on',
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

-- One logged value as the history page shows it.
create function public.history_value(field text, value jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
    select case
        when field = 'addons' then to_jsonb((
            select string_agg((line ->> 'name') || ' × ' || (line ->> 'quantity'), ', ')
            from jsonb_array_elements(value) as line
        ))
        else value
    end;
$$;

-- 7. Access ------------------------------------------------------------------------------------------

alter table public.cfg_addon enable row level security;
alter table public.trn_booking_addon enable row level security;
revoke all on table public.cfg_addon, public.trn_booking_addon, public.vw_booking_request
from public, anon, authenticated, service_role;

-- Admins work on the table directly, as with packages. There is no delete.
grant select on public.cfg_addon to authenticated;
grant insert (name, description, unit_price_sen, max_quantity, status),
    update (name, description, unit_price_sen, max_quantity, status)
on public.cfg_addon to authenticated;

create policy "Admins can manage add-ons"
on public.cfg_addon for all to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

-- Bookings are only sent through submit_booking_request, which also saves the add-ons.
drop policy "Couples can send booking requests" on public.trn_booking_request;
revoke insert on public.trn_booking_request from authenticated;

revoke all on function public.log_addon_change(), public.list_public_addons(), public.booking_total_sen(uuid),
    public.booking_addons(uuid), public.set_booking_addons(uuid, jsonb), public.history_value(text, jsonb),
    public.booking_version(uuid), public.is_replacement_of(uuid, uuid),
    public.record_booking_request(
        uuid, uuid, text, date, text, integer, text, jsonb, integer, text
    ),
    public.submit_booking_request(uuid, text, date, text, integer, text, jsonb, integer),
    public.create_booking_request(uuid, uuid, text, date, text, integer, text, jsonb, integer),
    public.correct_booking_request(uuid, text, date, text, integer, text),
    public.correct_booking_addons(uuid, jsonb), public.approve_booking_request(uuid, text),
    public.confirm_booking_payment(uuid, text, integer, text, date, uuid),
    public.correct_payment(uuid, text, date, text),
    public.list_booking_requests(text, uuid, integer, integer), public.get_booking_request(uuid),
    public.list_own_bookings()
from public, anon, authenticated, service_role;

grant execute on function public.list_public_addons() to anon, authenticated;
grant execute on function
    public.submit_booking_request(uuid, text, date, text, integer, text, jsonb, integer),
    public.create_booking_request(uuid, uuid, text, date, text, integer, text, jsonb, integer),
    public.correct_booking_request(uuid, text, date, text, integer, text),
    public.correct_booking_addons(uuid, jsonb), public.approve_booking_request(uuid, text),
    public.confirm_booking_payment(uuid, text, integer, text, date, uuid),
    public.correct_payment(uuid, text, date, text),
    public.list_booking_requests(text, uuid, integer, integer), public.get_booking_request(uuid),
    public.list_own_bookings()
to authenticated;
