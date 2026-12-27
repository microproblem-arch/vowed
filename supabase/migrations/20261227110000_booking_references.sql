-- Every booking gets a permanent reference, such as VWD-2026-000123: the year of booking in Malaysia and one
-- running number. It is shown to people. Links and functions keep using the id.
--
-- Never drop and add these columns again. Bookings would get other numbers than customers were told.

-- Existing bookings are numbered by creation, before new ones get their number automatically.
alter table public.trn_booking_request add column booking_number bigint;

update public.trn_booking_request as request
set booking_number = numbered.position
from (
    select id, row_number() over (order by created_at, id) as position from public.trn_booking_request
) as numbered
where numbered.id = request.id;

alter table public.trn_booking_request
    alter column booking_number set not null,
    alter column booking_number add generated always as identity;

select setval(
    pg_get_serial_sequence('public.trn_booking_request', 'booking_number'),
    coalesce(max(booking_number), 0) + 1,
    false
)
from public.trn_booking_request;

alter table public.trn_booking_request
    add column reference text not null generated always as (
        'VWD-' || extract(year from created_at at time zone 'Asia/Kuala_Lumpur')::integer::text || '-'
        || lpad(booking_number::text, greatest(6, length(booking_number::text)), '0')
    ) stored,
    add constraint trn_booking_request_booking_number_key unique (booking_number),
    add constraint trn_booking_request_reference_key unique (reference);

-- The reference is calculated from the number and creation time, so neither may change.
create function public.keep_booking_identity()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    raise integrity_constraint_violation using
        message = 'The ID, number and creation time of a booking cannot change.';
end;
$$;

create trigger trn_booking_request_keep_identity
before update on public.trn_booking_request
for each row
when (
    (old.id, old.booking_number, old.created_at) is distinct from (new.id, new.booking_number, new.created_at)
)
execute function public.keep_booking_identity();

-- Change: refuses a booking reference as the payment reference. A longer text that contains one is allowed,
-- because banks can add what the customer wrote to their own reference.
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
    if reference ~ '^vwd[ -]*[0-9]{4}[ -]*[0-9]{6,}$' then
        raise sqlstate 'PT409' using
            message = 'This is a booking reference. Enter the reference of the payment.',
            detail = 'BOOKING_REFERENCE_GIVEN';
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

-- Change: the reference, as the last column. get_booking_request returns it too.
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
    request.reference
from public.trn_booking_request as request
join public.vw_customer as customer on customer.user_id = request.customer_id
left join public.mst_event as event on event.booking_request_id = request.id;

-- Change: searches a reference or a part of it.
drop function public.list_booking_requests(text, uuid, integer, integer);
create function public.list_booking_requests(
    request_status text default null,
    target_customer_id uuid default null,
    page_limit integer default 25,
    page_offset integer default 0,
    reference_search text default null
)
returns setof public.vw_booking_request
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    -- Spaces and hyphens do not matter. Null without a search.
    wanted constant text := upper(regexp_replace(nullif(btrim(reference_search), ''), '[[:space:]-]', '', 'g'));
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
        and (wanted is null or (wanted <> '' and strpos(replace(request.reference, '-', ''), wanted) > 0))
    order by request.created_at desc, request.id desc
    limit page_limit offset page_offset;
end;
$$;

-- Change: the reference, as the last column.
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
    total_sen integer,
    reference text
)
language sql
stable
security definer
set search_path = ''
as $$
    select
        request.id, request.event_name, request.event_date, request.venue_name, request.status,
        request.package_snapshot ->> 'name', request.quoted_price_sen, public.booking_addons(request.id),
        public.booking_total_sen(request.id), request.reference
    from public.trn_booking_request as request
    where request.customer_id = (select auth.uid()) and public.is_account_active()
    order by request.created_at desc
    limit 50;
$$;

revoke all on function public.keep_booking_identity(),
    public.list_booking_requests(text, uuid, integer, integer, text), public.list_own_bookings()
from public, anon, authenticated, service_role;
grant execute on function public.list_booking_requests(text, uuid, integer, integer, text),
    public.list_own_bookings()
to authenticated;
grant select (reference) on public.trn_booking_request to authenticated;
