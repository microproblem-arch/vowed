-- Booking requests, events, purchases and event storage.
-- Admins read these tables through row policies. Changes that touch several tables or follow a business
-- rule go through the functions below. Their errors carry a stable code in DETAIL.

-- 1. Tables ------------------------------------------------------------------------------------------

create table public.trn_booking_request (
    id uuid primary key default gen_random_uuid(),
    customer_id uuid not null references public.mst_profile (user_id) on delete cascade,
    event_name text not null check (char_length(btrim(event_name)) between 1 and 60),
    event_date date not null,
    venue_name text not null check (char_length(btrim(venue_name)) between 1 and 120),
    expected_attendance integer not null check (expected_attendance > 0),
    features public.package_feature[] not null default '{}' check (array_position(features, null) is null),
    status text not null default 'submitted' check (status in ('submitted', 'booked', 'declined', 'withdrawn')),
    created_at timestamptz not null default now(),
    -- Target of the composite key on events.
    unique (id, customer_id)
);

create index trn_booking_request_customer_idx on public.trn_booking_request (customer_id, created_at desc);

-- The owning couple can read every column. Admin-only values are in the two tables below.
create table public.mst_event (
    id uuid primary key default gen_random_uuid(),
    -- RESTRICT: deleting a login must not silently delete a paid event and orphan its files.
    customer_id uuid not null references public.mst_profile (user_id) on delete restrict,
    booking_request_id uuid unique,
    -- Set when the event is published. Guests open the event with it.
    slug text unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),

    event_name text not null check (char_length(btrim(event_name)) between 1 and 60),
    event_date date not null,
    start_time time,
    venue_name text check (char_length(venue_name) <= 120),
    venue_address text check (char_length(venue_address) <= 300),
    city text check (char_length(city) <= 60),
    expected_attendance integer not null check (expected_attendance > 0),

    bride_name text check (char_length(bride_name) <= 40),
    groom_name text check (char_length(groom_name) <= 40),
    heading text check (char_length(heading) <= 40),
    welcome_message text check (char_length(welcome_message) <= 300),
    theme public.wedding_theme,
    decoration text not null default 'arch' check (decoration in ('arch', 'plain')),
    language text not null default 'ms' check (language in ('ms', 'en')),

    -- Entitlements in effect, copied from the package at booking. Only upgrade_event and extend_event change
    -- them, so editing a package never changes a sold event.
    package_id uuid not null references public.cfg_package (id) on delete restrict,
    package_name text not null,
    upload_days integer not null check (upload_days >= 0),
    retention_days integer not null,
    features public.package_feature[] not null,
    themes public.wedding_theme[] not null,
    photo_filters public.photo_filter[] not null,

    uploads_enabled boolean not null default true,
    wishes_enabled boolean not null default true,

    published_at timestamptz,
    completed_at timestamptz,
    status text not null generated always as (
        case
            when completed_at is not null then 'completed'
            when published_at is not null then 'published'
            else 'draft'
        end
    ) stored,
    -- Both are the last day, in Malaysian time: for guests to contribute, and for the couple's access.
    uploads_end_on date not null generated always as (event_date + upload_days) stored,
    retention_ends_on date not null generated always as (event_date + retention_days) stored,
    created_at timestamptz not null default now(),

    foreign key (booking_request_id, customer_id)
    references public.trn_booking_request (id, customer_id) on delete restrict,
    constraint mst_event_retention_after_uploads check (retention_days > upload_days),
    constraint mst_event_theme_in_package check (theme = any (themes)),
    constraint mst_event_completed_needs_published check (completed_at is null or published_at is not null),
    constraint mst_event_published_is_ready check (
        published_at is null
        or (
            slug is not null
            and start_time is not null
            and theme is not null
            and coalesce(btrim(venue_name), '') <> ''
            and coalesce(btrim(bride_name), '') <> ''
            and coalesce(btrim(groom_name), '') <> ''
            and coalesce(btrim(welcome_message), '') <> ''
        )
    )
);

create index mst_event_customer_idx on public.mst_event (customer_id, event_date);

-- What was paid for an event: the original package, then any upgrades. Rows are only ever added.
create table public.trn_event_purchase (
    id uuid primary key default gen_random_uuid(),
    event_id uuid not null references public.mst_event (id) on delete restrict,
    kind text not null check (kind in ('package', 'upgrade')),
    package_id uuid not null references public.cfg_package (id) on delete restrict,
    package_name text not null,
    -- What the event included after this purchase. Later changes do not alter it.
    entitlements jsonb not null,
    amount_sen integer not null check (amount_sen >= 0),
    payment_reference text not null check (char_length(btrim(payment_reference)) between 1 and 120),
    purchased_on date not null,
    -- The Admin who confirmed the payment. RESTRICT keeps the record complete.
    verified_by_user_id uuid not null references public.mst_profile (user_id) on delete restrict,
    created_at timestamptz not null default now(),
    constraint trn_event_purchase_upgrade_is_paid check (kind = 'package' or amount_sen > 0)
);

create index trn_event_purchase_event_idx on public.trn_event_purchase (event_id, created_at);
create unique index trn_event_purchase_one_package_idx on public.trn_event_purchase (event_id)
where kind = 'package';

-- The event's storage ceiling. Separate from mst_event because couples must not see it.
create table public.cfg_event_storage (
    event_id uuid primary key references public.mst_event (id) on delete cascade,
    allocation_gb integer not null check (allocation_gb > 0),
    internal_note text not null default '' check (char_length(internal_note) <= 500)
);

alter table public.aud_activity_log
    add column event_id uuid references public.mst_event (id) on delete restrict,
    add column reason text check (char_length(btrim(reason)) between 1 and 300),
    drop constraint aud_activity_log_action_check,
    add constraint aud_activity_log_action_check check (
        action in (
            'package_created', 'package_updated', 'event_booked', 'event_upgraded', 'event_extended',
            'event_date_changed', 'event_published'
        )
    ),
    add constraint aud_activity_log_reason_given check (
        reason is not null or action not in ('event_extended', 'event_date_changed')
    );

create index aud_activity_log_event_idx on public.aud_activity_log (event_id, created_at desc);

-- 2. Shared rules ------------------------------------------------------------------------------------

-- For row policies. Functions use require_customer_admin, which raises an error instead.
create function public.is_admin()
returns boolean
language sql
stable
set search_path = ''
as $$
    select exists (
        select 1 from public.mst_profile as profile
        where profile.user_id = (select auth.uid()) and profile.role = 'ADMIN'
    );
$$;

-- Event dates and deadlines follow Malaysian time.
create function public.business_today()
returns date
language sql
stable
set search_path = ''
as $$
    select (now() at time zone 'Asia/Kuala_Lumpur')::date;
$$;

-- What an event includes right now, for purchase records and the audit log.
create function public.event_entitlements(target_event_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
    select jsonb_build_object(
        'package_name', event.package_name,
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

-- Locks an event that an Admin wants to change, so changes to one event run one at a time.
create function public.lock_event_for_admin(target_event_id uuid)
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
    return locked_event;
end;
$$;

-- 3. Admin functions ---------------------------------------------------------------------------------

-- Creates a draft event after an Admin has confirmed the payment. Package values are copied, so later
-- package edits do not reach this event.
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
    new_venue_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    package public.cfg_package;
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
            and purchase.payment_reference = btrim(paid_reference)
    ) then
        raise sqlstate 'PT409' using message = 'This booking already exists.', detail = 'DUPLICATE_BOOKING';
    end if;

    if target_request_id is not null then
        update public.trn_booking_request
        set status = 'booked'
        where id = target_request_id and customer_id = target_customer_id and status = 'submitted';
        if not found then
            raise sqlstate 'PT409' using message = 'This request is no longer open.', detail = 'REQUEST_NOT_OPEN';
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

-- Applies a paid upgrade to a draft or published event. Each value keeps the better of the two, so an
-- upgrade can never reduce what the couple has or bring an end date forward.
create function public.upgrade_event(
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

-- Gives one event more time or storage without a payment, such as when an album is nearly full. Leave a
-- value null to keep it.
create function public.extend_event(
    target_event_id uuid,
    change_reason text,
    new_upload_days integer default null,
    new_retention_days integer default null,
    new_storage_gb integer default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    current_event public.mst_event := public.lock_event_for_admin(target_event_id);
    entitlements_before jsonb := public.event_entitlements(target_event_id);
    entitlements_after jsonb;
begin
    if new_upload_days < current_event.upload_days
        or new_retention_days < current_event.retention_days
        or new_storage_gb < (entitlements_before ->> 'storage_gb')::integer then
        raise sqlstate 'PT409' using message = 'An event can only be extended.', detail = 'CANNOT_REDUCE';
    end if;

    update public.mst_event
    set upload_days = coalesce(new_upload_days, upload_days),
        retention_days = coalesce(new_retention_days, retention_days)
    where id = target_event_id;
    update public.cfg_event_storage
    set allocation_gb = coalesce(new_storage_gb, allocation_gb)
    where event_id = target_event_id;

    select public.event_entitlements(target_event_id) into entitlements_after;
    if entitlements_after = entitlements_before then
        raise sqlstate 'PT409' using message = 'Nothing would change.', detail = 'NOTHING_TO_CHANGE';
    end if;

    insert into public.aud_activity_log (action, event_id, actor_user_id, reason, details)
    values (
        'event_extended', target_event_id, (select auth.uid()), change_reason,
        jsonb_build_object('before', entitlements_before, 'after', entitlements_after)
    );
end;
$$;

-- Moves a postponed or corrected event. Both end dates move with it.
create function public.update_event_date(target_event_id uuid, new_event_date date, change_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    current_event public.mst_event := public.lock_event_for_admin(target_event_id);
begin
    if new_event_date is null or new_event_date < public.business_today() then
        raise invalid_parameter_value using message = 'Choose today or a later date.';
    end if;
    if new_event_date = current_event.event_date then
        raise sqlstate 'PT409' using message = 'Nothing would change.', detail = 'NOTHING_TO_CHANGE';
    end if;

    update public.mst_event set event_date = new_event_date where id = target_event_id;

    insert into public.aud_activity_log (action, event_id, actor_user_id, reason, details)
    values (
        'event_date_changed', target_event_id, (select auth.uid()), change_reason,
        jsonb_build_object('before', current_event.event_date, 'after', new_event_date)
    );
end;
$$;

create function public.decline_booking_request(target_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    perform public.require_customer_admin();

    update public.trn_booking_request
    set status = 'declined'
    where id = target_request_id and status = 'submitted';
    if not found then
        raise sqlstate 'PT409' using message = 'This request is no longer open.', detail = 'REQUEST_NOT_OPEN';
    end if;
end;
$$;

-- 4. Couple functions --------------------------------------------------------------------------------

create function public.withdraw_booking_request(target_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    update public.trn_booking_request
    set status = 'withdrawn'
    where id = target_request_id and customer_id = (select auth.uid()) and status = 'submitted';
    if not found then
        raise sqlstate 'PT409' using message = 'This request is no longer open.', detail = 'REQUEST_NOT_OPEN';
    end if;
end;
$$;

-- Opens the event to guests and returns its link name. Publishing again returns the same one.
create function public.publish_event(target_event_id uuid)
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

-- 5. Access ------------------------------------------------------------------------------------------

alter table public.trn_booking_request enable row level security;
alter table public.mst_event enable row level security;
alter table public.trn_event_purchase enable row level security;
alter table public.cfg_event_storage enable row level security;

revoke all on table public.trn_booking_request, public.mst_event, public.trn_event_purchase,
    public.cfg_event_storage
from public, anon, authenticated, service_role;

grant select on public.trn_booking_request, public.mst_event, public.trn_event_purchase,
    public.cfg_event_storage
to authenticated;

-- status is not granted, so every request starts as submitted.
grant insert (event_name, event_date, venue_name, expected_attendance, features, customer_id)
on public.trn_booking_request to authenticated;

-- Dates, package values and status are not granted, so couples cannot extend what they paid for.
grant update (
    start_time, venue_name, venue_address, city, bride_name, groom_name, heading, welcome_message,
    theme, decoration, language, uploads_enabled, wishes_enabled
) on public.mst_event to authenticated;

grant update (internal_note) on public.cfg_event_storage to authenticated;

create policy "Couples read their own booking requests and Admins read all"
on public.trn_booking_request for select to authenticated
using (customer_id = (select auth.uid()) or (select public.is_admin()));

create policy "Couples can send booking requests"
on public.trn_booking_request for insert to authenticated
with check (
    customer_id = (select auth.uid())
    and exists (
        select 1 from public.mst_profile as profile
        where profile.user_id = (select auth.uid()) and profile.role = 'COUPLE'
    )
);

create policy "Couples read their own events and Admins read all"
on public.mst_event for select to authenticated
using (customer_id = (select auth.uid()) or (select public.is_admin()));

create policy "Couples can edit their own events until completion"
on public.mst_event for update to authenticated
using (customer_id = (select auth.uid()) and completed_at is null)
with check (customer_id = (select auth.uid()));

create policy "Admins can read purchases"
on public.trn_event_purchase for select to authenticated
using ((select public.is_admin()));

create policy "Admins can read event storage"
on public.cfg_event_storage for select to authenticated
using ((select public.is_admin()));

create policy "Admins can edit the internal note"
on public.cfg_event_storage for update to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

revoke all on function public.is_admin(), public.business_today(), public.event_entitlements(uuid),
    public.lock_event_for_admin(uuid),
    public.create_booking(uuid, uuid, text, date, integer, integer, text, date, uuid, text),
    public.upgrade_event(uuid, uuid, integer, text, date),
    public.extend_event(uuid, text, integer, integer, integer), public.update_event_date(uuid, date, text),
    public.decline_booking_request(uuid), public.withdraw_booking_request(uuid), public.publish_event(uuid)
from public, anon, authenticated, service_role;

grant execute on function public.is_admin(),
    public.create_booking(uuid, uuid, text, date, integer, integer, text, date, uuid, text),
    public.upgrade_event(uuid, uuid, integer, text, date),
    public.extend_event(uuid, text, integer, integer, integer), public.update_event_date(uuid, date, text),
    public.decline_booking_request(uuid), public.withdraw_booking_request(uuid), public.publish_event(uuid)
to authenticated;
