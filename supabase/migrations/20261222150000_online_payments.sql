-- An Admin approves a booking, and the customer can then pay online. The only provider is a simulated FPX
-- bank. Confirming a payment manually stays possible. Both ways create the event with book_event.

-- 1. Providers ---------------------------------------------------------------------------------------

create table public.cfg_payment_provider (
    name text primary key,
    -- Simulated payments move no money and never count as revenue.
    is_simulated boolean not null,
    -- The one Supabase project that may use this provider, as its functions see their own SUPABASE_URL.
    -- Null: nobody. A copy of this database in another project has another URL, so it stays off there.
    allowed_server_url text unique
);

-- Off everywhere. Only local seed data or a deliberate change on staging turns it on.
insert into public.cfg_payment_provider (name, is_simulated) values ('mock_fpx', true);

-- 2. Payments ----------------------------------------------------------------------------------------

create table public.trn_payment (
    id uuid primary key default gen_random_uuid(),
    booking_request_id uuid not null,
    customer_id uuid not null,
    provider text not null references public.cfg_payment_provider (name) on delete restrict,
    is_simulated boolean not null,
    amount_sen integer not null check (amount_sen > 0),
    -- started: sent to the bank. pending: the bank has not decided yet.
    -- review: the bank reports a payment that could not become a booking, so an Admin must look at it.
    -- resolved: an Admin dealt with that payment.
    status text not null default 'started' check (
        status in ('started', 'pending', 'succeeded', 'failed', 'cancelled', 'review', 'resolved')
    ),
    review_reason text,
    -- The provider's own ID and payment page. Null until the provider answered.
    provider_reference text check (char_length(provider_reference) between 1 and 120),
    checkout_url text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    foreign key (booking_request_id, customer_id)
    references public.trn_booking_request (id, customer_id) on delete restrict,
    unique (provider, provider_reference),
    constraint trn_payment_review_explained check (
        (status in ('review', 'resolved')) = (review_reason is not null)
    )
);
create index trn_payment_request_idx on public.trn_payment (booking_request_id, created_at desc);
create index trn_payment_reference_idx on public.trn_payment (lower(provider_reference));
-- A customer retries only after the previous payment ended.
create unique index trn_payment_one_open_idx on public.trn_payment (booking_request_id)
where status in ('started', 'pending');

alter table public.trn_event_purchase
    add column payment_id uuid unique references public.trn_payment (id) on delete restrict,
    add column is_simulated boolean not null default false,
    alter column verified_by_user_id drop not null,
    -- Either an Admin or an online payment confirmed it.
    add constraint trn_event_purchase_confirmed_once check (num_nonnulls(verified_by_user_id, payment_id) = 1);

-- Covers bookings and upgrades, also when an Admin types the reference of a simulated payment. Everything that
-- builds on a simulated purchase stays simulated, because its amount may include simulated money.
create function public.mark_simulated_purchase()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    new.is_simulated := exists (
        select 1 from public.trn_payment as payment
        where payment.is_simulated and lower(payment.provider_reference) = lower(btrim(new.payment_reference))
    ) or exists (
        select 1
        from public.mst_event as event
        join public.trn_event_purchase as earlier on earlier.event_id in (event.id, event.replaces_event_id)
        where event.id = new.event_id and earlier.is_simulated
    );
    return new;
end;
$$;

create trigger trn_event_purchase_mark_simulated
before insert on public.trn_event_purchase
for each row execute function public.mark_simulated_purchase();

-- Change: leaves out simulated purchases.
create or replace view public.revenue_purchase
with (security_invoker = true)
as
select purchase.*
from public.trn_event_purchase as purchase
where not purchase.is_simulated
    and not exists (
        select 1 from public.mst_event as replacement where replacement.replaces_event_id = purchase.event_id
    );

-- 3. Approval ----------------------------------------------------------------------------------------

-- submitted: waits for an Admin. approved: waits for the payment. Both are open.
alter table public.trn_booking_request
    drop constraint trn_booking_request_status_check,
    add constraint trn_booking_request_status_check check (
        status in ('submitted', 'approved', 'booked', 'declined', 'cancelled', 'withdrawn')
    ),
    drop constraint trn_booking_request_snapshot_complete,
    add constraint trn_booking_request_snapshot_complete check (
        status not in ('submitted', 'approved')
        or num_nonnulls(package_id, quoted_price_sen, package_snapshot) in (0, 3)
    ),
    add constraint trn_booking_request_approved_package check (status <> 'approved' or package_id is not null);

drop index public.trn_booking_request_one_open_idx;
create unique index trn_booking_request_one_open_idx
on public.trn_booking_request (customer_id, event_date, lower(btrim(event_name)))
where status in ('submitted', 'approved');

alter table public.aud_activity_log
    drop constraint aud_activity_log_action_check,
    add constraint aud_activity_log_action_check check (
        action in (
            'package_created', 'package_updated', 'request_created', 'request_approved', 'request_corrected',
            'request_package_corrected', 'request_declined', 'request_cancelled', 'event_booked',
            'event_upgraded', 'event_extended', 'event_date_changed', 'event_published', 'event_cancelled',
            'payment_resolved', 'customer_deactivated', 'customer_reactivated', 'customer_deleted'
        )
    ),
    drop constraint aud_activity_log_reason_given,
    add constraint aud_activity_log_reason_given check (
        reason is not null
        or action not in (
            'event_extended', 'event_date_changed', 'event_cancelled', 'request_declined', 'request_cancelled',
            'payment_resolved'
        )
    );

-- Change: couples can only send today or a later date, like Admins.
alter policy "Couples can send booking requests" on public.trn_booking_request
with check (
    customer_id = (select auth.uid())
    and event_date >= (select public.business_today())
    and exists (
        select 1 from public.mst_profile as profile
        where profile.user_id = (select auth.uid()) and profile.role = 'COUPLE'
    )
    and (
        package_id is null
        or package_id in (select on_sale.id from public.list_public_packages() as on_sale)
    )
);

-- Covers every way to close a request or change its price, also a manual confirmation.
create function public.close_open_payment()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if exists (
        select 1 from public.trn_payment as payment
        where payment.booking_request_id = new.id and payment.status = 'pending'
    ) then
        raise sqlstate 'PT409' using
            message = 'The bank is still processing a payment for this booking.', detail = 'PAYMENT_PENDING';
    end if;
    -- The customer may have left the bank page. If the bank still reports success, the payment needs review.
    update public.trn_payment set status = 'cancelled', updated_at = now()
    where booking_request_id = new.id and status = 'started';
    return new;
end;
$$;

create trigger trn_booking_request_close_open_payment
before update on public.trn_booking_request
for each row
when (old.status is distinct from new.status or old.package_id is distinct from new.package_id)
execute function public.close_open_payment();

-- Change: no Admin check, because an online payment has no Admin. Every caller checks access itself.
create or replace function public.lock_customer_for_booking(target_customer_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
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

-- Change: an approved request is open too.
create or replace function public.lock_open_request(target_request_id uuid)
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
    where request.id = target_request_id and request.status in ('submitted', 'approved')
    for update;
    if not found then
        raise sqlstate 'PT409' using message = 'This request is no longer open.', detail = 'REQUEST_NOT_OPEN';
    end if;
    return open_request;
end;
$$;

-- Names the package and price that the Admin reviewed, because the customer can pay right after it.
create function public.approve_booking_request(
    target_request_id uuid,
    reviewed_package_id uuid,
    reviewed_price_sen integer
)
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
    if (request.package_id, request.quoted_price_sen)
        is distinct from (reviewed_package_id, reviewed_price_sen) then
        raise sqlstate 'PT409' using
            message = 'The request has other details. Read it again first.', detail = 'REQUEST_CHANGED';
    end if;
    update public.trn_booking_request set status = 'approved' where id = target_request_id;

    insert into public.aud_activity_log (action, booking_request_id, package_id, actor_user_id, details)
    values (
        'request_approved', target_request_id, request.package_id, (select auth.uid()),
        jsonb_build_object('price_sen', request.quoted_price_sen)
    );
end;
$$;

-- Change: a booking that an Admin records is approved at once, because the Admin already reviewed it.
create or replace function public.create_booking_request(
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
    perform public.require_customer_admin();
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
        customer_id, package_id, event_name, event_date, venue_name, expected_attendance, status
    )
    values (
        target_customer_id, target_package_id, btrim(new_event_name), new_event_date, btrim(new_venue_name),
        attendance, 'approved'
    )
    returning id into new_request_id;

    insert into public.aud_activity_log (action, booking_request_id, package_id, actor_user_id)
    values ('request_created', new_request_id, target_package_id, (select auth.uid()));
    return new_request_id;
end;
$$;

-- Change: a couple can withdraw an approved request too.
create or replace function public.withdraw_booking_request(target_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    update public.trn_booking_request
    set status = 'withdrawn'
    where id = target_request_id and customer_id = (select auth.uid()) and status in ('submitted', 'approved')
        and public.is_account_active();
    if not found then
        raise sqlstate 'PT409' using message = 'This request is no longer open.', detail = 'REQUEST_NOT_OPEN';
    end if;
end;
$$;

-- 4. Confirming a payment ----------------------------------------------------------------------------

-- Turns a confirmed payment into an event with its storage and purchase. The only place that does so.
-- It has no grants: create_booking checks the Admin, and settle_payment the payment, before calling it.
create function public.book_event(
    target_customer_id uuid,
    target_package_id uuid,
    new_event_name text,
    new_event_date date,
    new_venue_name text,
    attendance integer,
    paid_amount_sen integer,
    paid_reference text,
    paid_on date,
    target_request_id uuid,
    replaced_event_id uuid,
    verified_by uuid,
    online_payment_id uuid
)
returns uuid
language plpgsql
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
        select * into request from public.trn_booking_request
        where id = target_request_id and customer_id = target_customer_id and status in ('submitted', 'approved')
        for update;
        if not found then
            raise sqlstate 'PT409' using message = 'This request is no longer open.', detail = 'REQUEST_NOT_OPEN';
        end if;
        if request.status <> 'approved' then
            raise sqlstate 'PT409' using message = 'Approve this request first.', detail = 'REQUEST_NOT_APPROVED';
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
        verified_by_user_id, payment_id
    )
    values (
        new_event_id, 'package', package.id, package.name, public.event_entitlements(new_event_id),
        paid_amount_sen, btrim(paid_reference), paid_on, verified_by, online_payment_id
    );

    insert into public.aud_activity_log (
        action, event_id, booking_request_id, package_id, actor_user_id, details
    )
    values (
        'event_booked', new_event_id, target_request_id, package.id, verified_by,
        jsonb_build_object(
            'amount_sen', paid_amount_sen,
            'after', public.event_entitlements(new_event_id),
            'replaces_event_id', replaced_event_id,
            'payment_id', online_payment_id
        )
    );
    return new_event_id;
end;
$$;

-- Change: only checks the Admin. book_event does the rest, and requires an approved request.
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
begin
    perform public.require_customer_admin();
    return public.book_event(
        target_customer_id, target_package_id, new_event_name, new_event_date, new_venue_name, attendance,
        paid_amount_sen, paid_reference, paid_on, target_request_id, replaced_event_id,
        verified_by => (select auth.uid()), online_payment_id => null
    );
end;
$$;

-- 5. Online payments, called by the payment function only --------------------------------------------

-- Starts a payment for the customer's own approved booking, or returns the one that is already open.
-- The amount is the agreed price. Nobody can send another one.
create function public.start_payment(server_url text, target_customer_id uuid, target_request_id uuid)
returns public.trn_payment
language plpgsql
security definer
set search_path = ''
as $$
declare
    provider public.cfg_payment_provider;
    request public.trn_booking_request;
    payment public.trn_payment;
begin
    select * into provider from public.cfg_payment_provider where allowed_server_url = server_url;
    if not found then
        raise sqlstate 'PT503' using
            message = 'Online payment is not available.', detail = 'ONLINE_PAYMENT_UNAVAILABLE';
    end if;
    perform public.lock_customer_for_booking(target_customer_id);

    select * into request from public.trn_booking_request
    where id = target_request_id and customer_id = target_customer_id
    for update;
    if not found then
        raise sqlstate 'PT404' using message = 'Booking not found.', detail = 'REQUEST_NOT_FOUND';
    end if;
    if request.status = 'submitted' then
        raise sqlstate 'PT409' using message = 'This booking is not approved yet.', detail = 'REQUEST_NOT_APPROVED';
    end if;
    if request.status <> 'approved' then
        raise sqlstate 'PT409' using message = 'This request is no longer open.', detail = 'REQUEST_NOT_OPEN';
    end if;
    if request.quoted_price_sen = 0 then
        raise sqlstate 'PT409' using message = 'There is nothing to pay.', detail = 'NOTHING_TO_PAY';
    end if;
    -- No Admin checks an online payment, and the couple could never publish this event.
    if request.event_date + (request.package_snapshot ->> 'upload_days')::integer < public.business_today() then
        raise sqlstate 'PT409' using message = 'The upload period has ended.', detail = 'UPLOAD_PERIOD_ENDED';
    end if;
    if exists (
        select 1 from public.trn_payment as earlier
        where earlier.booking_request_id = target_request_id and earlier.status = 'review'
    ) then
        raise sqlstate 'PT409' using
            message = 'An earlier payment is being checked.', detail = 'PAYMENT_IN_REVIEW';
    end if;

    select * into payment from public.trn_payment
    where booking_request_id = target_request_id and status in ('started', 'pending')
    for update;
    if payment.status = 'pending' then
        raise sqlstate 'PT409' using
            message = 'The bank is still processing a payment for this booking.', detail = 'PAYMENT_PENDING';
    end if;
    -- A changed package already closed the payment, so an open one has the agreed price.
    if payment.provider = provider.name then
        return payment;
    end if;
    update public.trn_payment set status = 'cancelled', updated_at = now() where id = payment.id;

    insert into public.trn_payment (booking_request_id, customer_id, provider, is_simulated, amount_sen)
    values (target_request_id, target_customer_id, provider.name, provider.is_simulated, request.quoted_price_sen)
    returning * into payment;
    return payment;
end;
$$;

-- Saves what the provider answered. A second answer for the same payment is ignored.
create function public.save_payment_checkout(target_payment_id uuid, reference text, url text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
    update public.trn_payment
    set provider_reference = reference, checkout_url = url, updated_at = now()
    where id = target_payment_id and provider_reference is null;
    return (select payment.checkout_url from public.trn_payment as payment where payment.id = target_payment_id);
end;
$$;

-- Records what the provider reports. Success creates the event. Repeated reports change nothing.
create function public.settle_payment(
    server_url text,
    provider_name text,
    reference text,
    outcome text,
    paid_amount_sen integer
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
    payment public.trn_payment;
    request public.trn_booking_request;
    problem text;
begin
    if outcome is null or outcome not in ('pending', 'succeeded', 'failed', 'cancelled') then
        raise invalid_parameter_value using message = 'Unknown payment outcome.';
    end if;
    if not exists (
        select 1 from public.cfg_payment_provider
        where name = provider_name and allowed_server_url = server_url
    ) then
        raise sqlstate 'PT503' using
            message = 'Online payment is not available.', detail = 'ONLINE_PAYMENT_UNAVAILABLE';
    end if;

    select * into payment from public.trn_payment
    where provider = provider_name and provider_reference = reference;
    if not found then
        raise sqlstate 'PT404' using message = 'Payment not found.', detail = 'PAYMENT_NOT_FOUND';
    end if;
    -- The same order as everywhere else: customer, request, payment.
    perform 1 from public.mst_profile where user_id = payment.customer_id for no key update;
    select * into request from public.trn_booking_request where id = payment.booking_request_id for update;
    select * into payment from public.trn_payment where id = payment.id for update;

    if payment.status in ('succeeded', 'review', 'resolved') then
        return payment.status;
    end if;
    if outcome <> 'succeeded' then
        if payment.status in ('started', 'pending') and payment.status <> outcome then
            update public.trn_payment set status = outcome, updated_at = now() where id = payment.id;
            return outcome;
        end if;
        return payment.status;
    end if;

    if payment.status not in ('started', 'pending') then
        problem := 'PAYMENT_CLOSED';
    elsif paid_amount_sen is distinct from payment.amount_sen
        or payment.amount_sen is distinct from request.quoted_price_sen then
        problem := 'AMOUNT_MISMATCH';
    else
        begin
            -- First, because an open payment stops changes to its request.
            update public.trn_payment set status = 'succeeded', updated_at = now() where id = payment.id;
            perform public.book_event(
                request.customer_id, request.package_id, request.event_name, request.event_date,
                request.venue_name, request.expected_attendance, payment.amount_sen, reference,
                public.business_today(), request.id, replaced_event_id => null,
                verified_by => null, online_payment_id => payment.id
            );
            return 'succeeded';
        exception when sqlstate 'PT409' then
            -- Undoes this block only. The report of the bank is kept below.
            get stacked diagnostics problem = pg_exception_detail;
        end;
    end if;

    update public.trn_payment set status = 'review', review_reason = problem, updated_at = now()
    where id = payment.id;
    return 'review';
end;
$$;

-- Ends a payment that an Admin dealt with outside the app: one that needs review, or one that the bank never
-- decided. It refunds nothing. If the bank still reports success later, the payment needs review.
create function public.resolve_payment(target_payment_id uuid, change_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    payment public.trn_payment;
begin
    perform public.require_customer_admin();

    select * into payment from public.trn_payment
    where id = target_payment_id and status in ('pending', 'review')
    for update;
    if not found then
        raise sqlstate 'PT409' using message = 'This payment is not open.', detail = 'PAYMENT_CLOSED';
    end if;
    update public.trn_payment
    set status = case payment.status when 'review' then 'resolved' else 'cancelled' end, updated_at = now()
    where id = target_payment_id;

    insert into public.aud_activity_log (action, booking_request_id, actor_user_id, reason, details)
    values (
        'payment_resolved', payment.booking_request_id, (select auth.uid()), change_reason,
        jsonb_build_object('payment_id', payment.id, 'before', payment.status, 'review_reason', payment.review_reason)
    );
end;
$$;

-- 6. What people see ---------------------------------------------------------------------------------

-- A customer's newest bookings with their latest online payment. The package name comes from the snapshot,
-- which couples cannot read because it holds internal storage.
create function public.list_own_bookings()
returns table (
    id uuid,
    event_name text,
    event_date date,
    venue_name text,
    status text,
    package_name text,
    price_sen integer,
    can_pay_online boolean,
    payment_id uuid,
    payment_status text
)
language sql
stable
security definer
set search_path = ''
as $$
    select
        request.id, request.event_name, request.event_date, request.venue_name, request.status,
        request.package_snapshot ->> 'name', request.quoted_price_sen,
        request.status = 'approved' and request.quoted_price_sen > 0
        and request.event_date + (request.package_snapshot ->> 'upload_days')::integer >= public.business_today()
        and not exists (
            select 1 from public.trn_payment as open_payment
            where open_payment.booking_request_id = request.id and open_payment.status in ('pending', 'review')
        )
        and exists (select 1 from public.cfg_payment_provider where allowed_server_url is not null),
        payment.id, payment.status
    from public.trn_booking_request as request
    left join lateral (
        select latest.id, latest.status from public.trn_payment as latest
        where latest.booking_request_id = request.id
        order by latest.created_at desc
        limit 1
    ) as payment on true
    where request.customer_id = (select auth.uid()) and public.is_account_active()
    order by request.created_at desc
    limit 50;
$$;

-- Change: shows whether a payment needs an Admin.
create or replace view public.vw_booking_request as
select
    request.id, request.customer_id, customer.full_name as customer_name, customer.email as customer_email,
    customer.is_active as customer_is_active, request.event_name, request.event_date, request.venue_name,
    request.expected_attendance, request.features as wanted_features, request.status, request.created_at,
    request.package_id, request.quoted_price_sen, request.package_snapshot, event.id as event_id,
    (
        select log.reason from public.aud_activity_log as log
        where log.booking_request_id = request.id and log.action in ('request_declined', 'request_cancelled')
    ) as closing_reason,
    exists (
        select 1 from public.trn_payment as payment
        where payment.booking_request_id = request.id and payment.status = 'review'
    ) as has_payment_to_review
from public.trn_booking_request as request
join public.vw_customer as customer on customer.user_id = request.customer_id
left join public.mst_event as event on event.booking_request_id = request.id;

-- Change: 'open' finds requests that wait for an Admin or for the payment, and 'payment_review' those with a
-- payment that needs an Admin, whatever their own status.
create or replace function public.list_booking_requests(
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
            or (request_status = 'payment_review' and request.has_payment_to_review)
        )
        and (target_customer_id is null or request.customer_id = target_customer_id)
    order by request.created_at desc, request.id desc
    limit page_limit offset page_offset;
end;
$$;

-- 7. Access ------------------------------------------------------------------------------------------

alter table public.cfg_payment_provider enable row level security;
alter table public.trn_payment enable row level security;
revoke all on table public.cfg_payment_provider, public.trn_payment from public, anon, authenticated, service_role;
grant select on public.trn_payment to authenticated;

create policy "Couples read their own payments and Admins read all"
on public.trn_payment for select to authenticated
using (customer_id = (select auth.uid()) or (select public.is_admin()));
create policy "Deactivated accounts have no access"
on public.trn_payment as restrictive for all to authenticated
using ((select public.is_account_active()));

revoke all on function public.close_open_payment(), public.mark_simulated_purchase(),
    public.approve_booking_request(uuid, uuid, integer), public.resolve_payment(uuid, text),
    public.book_event(
        uuid, uuid, text, date, text, integer, integer, text, date, uuid, uuid, uuid, uuid
    ),
    public.start_payment(text, uuid, uuid), public.save_payment_checkout(uuid, text, text),
    public.settle_payment(text, text, text, text, integer), public.list_own_bookings()
from public, anon, authenticated, service_role;

grant execute on function public.approve_booking_request(uuid, uuid, integer),
    public.resolve_payment(uuid, text), public.list_own_bookings()
to authenticated;
-- The server key only: the payment function calls them after checking the customer or the provider.
grant execute on function public.start_payment(text, uuid, uuid), public.save_payment_checkout(uuid, text, text),
    public.settle_payment(text, text, text, text, integer)
to service_role;
