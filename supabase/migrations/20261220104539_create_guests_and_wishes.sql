-- Guests, their sessions and their wishes.
-- A guest has no account. Their browser creates a secret for one event and sends it with every call. Only
-- its SHA-256 hash is stored, so reading the database does not let anyone act as a guest.

-- 1. Tables ------------------------------------------------------------------------------------------

create table public.mst_guest (
    id uuid primary key default gen_random_uuid(),
    event_id uuid not null references public.mst_event (id) on delete cascade,
    name text not null check (
        char_length(name) <= 40 and name ~ '[^[:space:]]' and name !~ '[[:cntrl:]]'
    ),
    token_hash bytea not null unique check (octet_length(token_hash) = 32),
    created_at timestamptz not null default now(),
    -- Target of composite keys, which keep a contribution in its guest's event.
    unique (event_id, id)
);

-- Counts recent joins, and lists an event's guests.
create index mst_guest_event_idx on public.mst_guest (event_id, created_at desc);

create table public.trn_wish (
    -- Chosen by the browser, so a double tap or retry cannot store the wish twice.
    id uuid primary key,
    event_id uuid not null,
    guest_id uuid not null,
    message text not null check (char_length(message) <= 500 and message ~ '[^[:space:]]'),
    created_at timestamptz not null default now(),
    foreign key (event_id, guest_id) references public.mst_guest (event_id, id) on delete cascade
);

create index trn_wish_event_idx on public.trn_wish (event_id, created_at desc);
create index trn_wish_guest_idx on public.trn_wish (event_id, guest_id, created_at desc);

-- 2. Shared rules ------------------------------------------------------------------------------------

-- The one rule for guest access. Draft, cancelled, completed and expired events are closed.
create function public.is_open_to_guests(event public.mst_event)
returns boolean
language sql
stable
set search_path = ''
as $$
    select event.status = 'published' and event.retention_ends_on >= public.business_today();
$$;

-- Finds the guest for a browser secret. The session ends when the event closes to guests, so cancelling
-- an event ends every session at once. The lock makes a call wait for a cancellation in progress. It also
-- makes GET requests fail, which keeps the secret out of URLs.
create function public.require_guest(guest_token text)
returns public.mst_guest
language plpgsql
set search_path = ''
as $$
declare
    current_guest public.mst_guest;
begin
    select guest.* into current_guest
    from public.mst_guest as guest
    join public.mst_event as event on event.id = guest.event_id
    where guest.token_hash = sha256(convert_to(guest_token, 'UTF8'))
        and public.is_open_to_guests(event)
    for share of event;

    if not found then
        raise sqlstate 'PT401' using
            message = 'Join the event again to continue.', detail = 'GUEST_SESSION_INVALID';
    end if;
    return current_guest;
end;
$$;

-- 3. Guest functions ---------------------------------------------------------------------------------

-- The invitation behind a link or QR code. Every unavailable event gives the same error, so a link does not
-- reveal whether an event is unpublished, cancelled or expired.
create function public.get_invitation(event_slug text)
returns table (
    event_name text,
    event_date date,
    start_time time,
    venue_name text,
    venue_address text,
    city text,
    bride_name text,
    groom_name text,
    heading text,
    welcome_message text,
    theme public.wedding_theme,
    decoration text,
    language text,
    contributions_end_on date,
    accepts_wishes boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    return query
    select
        event.event_name, event.event_date, event.start_time, event.venue_name, event.venue_address,
        event.city, event.bride_name, event.groom_name, event.heading, event.welcome_message, event.theme,
        event.decoration, event.language, event.uploads_end_on,
        event.wishes_enabled and 'wishes' = any (event.features)
            and event.uploads_end_on >= public.business_today()
    from public.mst_event as event
    where event.slug = event_slug and public.is_open_to_guests(event);

    if not found then
        raise sqlstate 'PT404' using message = 'Event not found.', detail = 'EVENT_NOT_FOUND';
    end if;
end;
$$;

-- Joins an event with a name. Calling it again with the same secret keeps the guest and updates the name,
-- so a lost response is safe to retry and a guest can correct their name.
create function public.join_event(event_slug text, guest_name text, guest_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    -- Abuse guard. It slows a flood of fake guests but never closes an event, because there is no limit on
    -- how many guests an event can have.
    max_joins_per_10_minutes constant integer := 1000;
    trimmed_name text := regexp_replace(guest_name, '^[[:space:]]+|[[:space:]]+$', '', 'g');
    joined_event public.mst_event;
    hashed_token bytea;
    existing_guest public.mst_guest;
begin
    -- 256 random bits as lowercase hexadecimal.
    if guest_token is null or guest_token !~ '^[0-9a-f]{64}$' then
        raise invalid_parameter_value using message = 'A valid guest token is required.';
    end if;
    if trimmed_name is null or char_length(trimmed_name) not between 1 and 40
        or trimmed_name ~ '[[:cntrl:]]' then
        raise invalid_parameter_value using message = 'Name must contain 1 to 40 characters on one line.';
    end if;
    hashed_token := sha256(convert_to(guest_token, 'UTF8'));

    -- Joins to one event run one at a time, so the checks below see every earlier join.
    select event.* into joined_event
    from public.mst_event as event
    where event.slug = event_slug and public.is_open_to_guests(event)
    for no key update;
    if not found then
        raise sqlstate 'PT404' using message = 'Event not found.', detail = 'EVENT_NOT_FOUND';
    end if;

    select guest.* into existing_guest from public.mst_guest as guest where guest.token_hash = hashed_token;
    if found then
        if existing_guest.event_id <> joined_event.id then
            raise sqlstate 'PT409' using message = 'This token belongs to another event.', detail = 'TOKEN_IN_USE';
        end if;
        update public.mst_guest set name = trimmed_name where id = existing_guest.id;
        return;
    end if;

    if joined_event.uploads_end_on < public.business_today() then
        raise sqlstate 'PT409' using message = 'Guest sharing has ended.', detail = 'UPLOAD_PERIOD_ENDED';
    end if;
    if (
        select count(*) from public.mst_guest as guest
        where guest.event_id = joined_event.id and guest.created_at > now() - interval '10 minutes'
    ) >= max_joins_per_10_minutes then
        raise sqlstate 'PT429' using message = 'Wait a few minutes and try again.', detail = 'TOO_MANY_JOINS';
    end if;

    insert into public.mst_guest (event_id, name, token_hash)
    values (joined_event.id, trimmed_name, hashed_token);
end;
$$;

-- What a returning browser needs to continue. It describes only the guest who holds the secret.
create function public.get_guest_session(guest_token text)
returns table (event_slug text, guest_name text, wishes_sent integer, session_ends_on date)
language plpgsql
security definer
set search_path = ''
as $$
declare
    current_guest public.mst_guest := public.require_guest(guest_token);
begin
    return query
    select
        event.slug, current_guest.name,
        (select count(*)::integer from public.trn_wish as wish
            where wish.event_id = event.id and wish.guest_id = current_guest.id),
        event.retention_ends_on
    from public.mst_event as event
    where event.id = current_guest.event_id;
end;
$$;

-- Sends a wish to the couple of the guest's own event. The event comes from the secret, never the caller.
create function public.send_wish(guest_token text, wish_id uuid, wish_message text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    -- Abuse guard, not a package limit.
    max_wishes_per_hour constant integer := 10;
    trimmed_message text := regexp_replace(wish_message, '^[[:space:]]+|[[:space:]]+$', '', 'g');
    current_guest public.mst_guest := public.require_guest(guest_token);
    current_event public.mst_event;
    existing_wish public.trn_wish;
begin
    if wish_id is null then
        raise invalid_parameter_value using message = 'A wish ID is required.';
    end if;
    if trimmed_message is null or char_length(trimmed_message) not between 1 and 500 then
        raise invalid_parameter_value using message = 'A wish must contain 1 to 500 characters.';
    end if;

    -- One wish at a time per guest, so the checks below see the previous one.
    perform 1 from public.mst_guest as guest where guest.id = current_guest.id for update;

    select wish.* into existing_wish from public.trn_wish as wish where wish.id = wish_id;
    if found then
        if existing_wish.guest_id <> current_guest.id or existing_wish.message <> trimmed_message then
            raise sqlstate 'PT409' using message = 'Use a new wish ID.', detail = 'WISH_ID_IN_USE';
        end if;
        return;
    end if;

    select event.* into strict current_event
    from public.mst_event as event where event.id = current_guest.event_id;
    if current_event.uploads_end_on < public.business_today() then
        raise sqlstate 'PT409' using message = 'Guest sharing has ended.', detail = 'UPLOAD_PERIOD_ENDED';
    end if;
    if 'wishes' <> all (current_event.features) then
        raise sqlstate 'PT403' using message = 'This event does not include wishes.', detail = 'NOT_IN_PACKAGE';
    end if;
    if not current_event.wishes_enabled then
        raise sqlstate 'PT409' using message = 'Wishes are turned off.', detail = 'WISHES_DISABLED';
    end if;
    if (
        select count(*) from public.trn_wish as wish
        where wish.event_id = current_event.id and wish.guest_id = current_guest.id
            and wish.created_at > now() - interval '1 hour'
    ) >= max_wishes_per_hour then
        raise sqlstate 'PT429' using message = 'Wait a while before sending more.', detail = 'TOO_MANY_WISHES';
    end if;

    insert into public.trn_wish (id, event_id, guest_id, message)
    values (wish_id, current_event.id, current_guest.id, trimmed_message);
end;
$$;

-- 4. Access ------------------------------------------------------------------------------------------
-- Guests use only the functions above. Couples read their own events' rows directly.

alter table public.mst_guest enable row level security;
alter table public.trn_wish enable row level security;

revoke all on table public.mst_guest, public.trn_wish
from public, anon, authenticated, service_role;

-- token_hash is not granted.
grant select (id, event_id, name, created_at) on public.mst_guest to authenticated;
grant select on public.trn_wish to authenticated;

create policy "Couples can read guests of their own events"
on public.mst_guest for select to authenticated
using (
    event_id in (select event.id from public.mst_event as event where event.customer_id = (select auth.uid()))
);

create policy "Couples can read wishes of their own events"
on public.trn_wish for select to authenticated
using (
    event_id in (select event.id from public.mst_event as event where event.customer_id = (select auth.uid()))
);

revoke all on function public.is_open_to_guests(public.mst_event), public.require_guest(text),
    public.get_invitation(text), public.join_event(text, text, text), public.get_guest_session(text),
    public.send_wish(text, uuid, text)
from public, anon, authenticated, service_role;

-- A signed-in couple or Admin can also open an invitation as a guest.
grant execute on function public.get_invitation(text), public.join_event(text, text, text),
    public.get_guest_session(text), public.send_wish(text, uuid, text)
to anon, authenticated;
