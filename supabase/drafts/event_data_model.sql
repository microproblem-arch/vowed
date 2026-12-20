-- DRAFT, not a migration. Design and reasoning: ../DATABASE_DESIGN.md
-- After approval, move each section into a migration with the ticket that needs it.
-- Requires the mst_profile and packages migrations.

-- 1. Booking requests and events ---------------------------------------------------------------------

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

-- Everything here may be read by the owning couple. Admin-only values are in the two tables below.
create table public.mst_event (
    id uuid primary key default gen_random_uuid(),
    -- RESTRICT: deleting a login must not silently delete a paid event and orphan its files.
    customer_id uuid not null references public.mst_profile (user_id) on delete restrict,
    booking_request_id uuid unique,
    slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),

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

    -- Purchased entitlements, copied from the package. Only a recorded draft change
    -- or upgrade replaces them, so editing a package never changes a sold event.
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
            start_time is not null
            and theme is not null
            and coalesce(btrim(venue_name), '') <> ''
            and coalesce(btrim(bride_name), '') <> ''
            and coalesce(btrim(groom_name), '') <> ''
            and coalesce(btrim(welcome_message), '') <> ''
        )
    )
);

create index mst_event_customer_idx on public.mst_event (customer_id, event_date);

-- 2. Admin-only event records ------------------------------------------------------------------------

-- What was paid for an event: the original package and any later upgrade. Corrected only while the
-- event is a draft.
create table public.trn_event_purchase (
    id uuid primary key default gen_random_uuid(),
    event_id uuid not null references public.mst_event (id) on delete restrict,
    kind text not null check (kind in ('package', 'upgrade')),
    package_id uuid not null references public.cfg_package (id) on delete restrict,
    package_name text not null,
    amount_sen integer not null check (amount_sen >= 0),
    payment_reference text not null check (char_length(btrim(payment_reference)) between 1 and 120),
    purchased_on date not null,
    verified_by_user_id uuid references public.mst_profile (user_id) on delete set null,
    created_at timestamptz not null default now()
);

create index trn_event_purchase_event_idx on public.trn_event_purchase (event_id);
create unique index trn_event_purchase_one_package_idx on public.trn_event_purchase (event_id) where kind = 'package';

-- The event's storage ceiling, which an Admin can raise at any time. reserve_upload locks this row, so
-- one event's reservations run one at a time.
create table public.cfg_event_storage (
    event_id uuid primary key references public.mst_event (id) on delete cascade,
    allocation_gb integer not null check (allocation_gb > 0),
    internal_note text not null default '' check (char_length(internal_note) <= 500)
);

-- 3. Guests and what they contribute -----------------------------------------------------------------

create table public.mst_guest (
    id uuid primary key default gen_random_uuid(),
    event_id uuid not null references public.mst_event (id) on delete cascade,
    name text not null check (char_length(btrim(name)) between 1 and 40),
    -- SHA-256 of the secret held by the guest's browser. The secret itself is never stored.
    token_hash bytea not null unique check (octet_length(token_hash) = 32),
    created_at timestamptz not null default now(),
    -- Target of the composite keys below, which keep a contribution in its guest's event.
    unique (event_id, id)
);

-- Photos and short videos.
create table public.trn_media (
    -- Chosen by the browser, so retrying an upload reuses the same row.
    id uuid primary key,
    event_id uuid not null,
    guest_id uuid not null,
    source text not null check (source in ('camera', 'gallery')),
    photo_filter public.photo_filter not null default 'original',
    -- reserve_upload accepts only the types that have a limit in the media files section.
    mime_type text not null,
    kind text not null generated always as (
        case when starts_with(mime_type, 'video/') then 'video' else 'photo' end
    ) stored,
    -- Path of the main file. The thumbnail is next to it. See the media files section for the buckets.
    storage_key text not null generated always as (event_id::text || '/' || id::text || '/original') stored,
    -- reserved: space is held. uploaded: files were checked. deleting: files are being removed.
    status text not null default 'reserved' check (status in ('reserved', 'uploaded', 'deleting')),
    -- Declared sizes while reserved, real sizes once uploaded.
    size_bytes integer not null check (size_bytes > 0),
    thumbnail_size_bytes integer not null check (thumbnail_size_bytes > 0),
    created_at timestamptz not null default now(),
    uploaded_at timestamptz,
    -- RESTRICT: a row is the only record of its files, so it goes only after they are deleted.
    foreign key (event_id, guest_id) references public.mst_guest (event_id, id) on delete restrict,
    constraint trn_media_filter_is_for_camera_photos check (
        photo_filter = 'original' or (source = 'camera' and kind = 'photo')
    ),
    constraint trn_media_uploaded_has_time check (status <> 'uploaded' or uploaded_at is not null)
);

create index trn_media_event_idx on public.trn_media (event_id, uploaded_at desc);
create index trn_media_guest_idx on public.trn_media (event_id, guest_id);
create index trn_media_unfinished_idx on public.trn_media (created_at) where status <> 'uploaded';

create table public.trn_wish (
    -- Chosen by the browser, so a double tap or retry cannot store the wish twice.
    id uuid primary key,
    event_id uuid not null,
    guest_id uuid not null,
    message text not null check (char_length(btrim(message)) between 1 and 500),
    created_at timestamptz not null default now(),
    foreign key (event_id, guest_id) references public.mst_guest (event_id, id) on delete cascade
);

create index trn_wish_event_idx on public.trn_wish (event_id, created_at desc);
create index trn_wish_guest_idx on public.trn_wish (event_id, guest_id);

-- 4. Audit log ---------------------------------------------------------------------------------------

-- The packages migration creates this table. Events add their own actions and references.
-- Rows are written by the functions that make the change, in the same transaction.
alter table public.aud_activity_log
    drop constraint aud_activity_log_action_check,
    add constraint aud_activity_log_action_check check (
        action in (
            'package_created', 'package_updated', 'customer_created', 'booking_confirmed',
            'draft_package_changed', 'package_upgraded', 'storage_changed', 'event_date_changed',
            'event_extended', 'event_published', 'media_deleted', 'retention_ended'
        )
    ),
    add column customer_id uuid references public.mst_profile (user_id) on delete cascade,
    add column event_id uuid references public.mst_event (id) on delete cascade,
    add column actor_role text check (actor_role in ('ADMIN', 'COUPLE', 'SYSTEM')),
    add column reason text check (char_length(reason) <= 300);

create index aud_activity_log_created_idx on public.aud_activity_log (created_at desc);
create index aud_activity_log_customer_idx on public.aud_activity_log (customer_id, created_at desc);
create index aud_activity_log_event_idx on public.aud_activity_log (event_id);

-- 5. Table access ------------------------------------------------------------------------------------
-- Couples read their own rows directly. Admin and guest access goes through checked functions, so
-- the tables they use have no policy for them.

alter table public.trn_booking_request enable row level security;
alter table public.mst_event enable row level security;
alter table public.trn_event_purchase enable row level security;
alter table public.cfg_event_storage enable row level security;
alter table public.mst_guest enable row level security;
alter table public.trn_media enable row level security;
alter table public.trn_wish enable row level security;

revoke all on table public.trn_booking_request, public.mst_event, public.trn_event_purchase,
    public.cfg_event_storage, public.mst_guest,
    public.trn_media, public.trn_wish
from public, anon, authenticated, service_role;

-- status is not granted for insert, so every request starts as submitted.
grant select on public.trn_booking_request to authenticated;
grant insert (event_name, event_date, venue_name, expected_attendance, features, customer_id)
on public.trn_booking_request to authenticated;

create policy "Couples can read their own booking requests"
on public.trn_booking_request for select to authenticated
using (customer_id = (select auth.uid()));

create policy "Couples can send booking requests"
on public.trn_booking_request for insert to authenticated
with check (
    customer_id = (select auth.uid())
    and exists (
        select 1 from public.mst_profile as profile
        where profile.user_id = (select auth.uid()) and profile.role = 'COUPLE'
    )
);

-- event_date is not editable here: moving it would extend the paid retention period.
grant select on public.mst_event to authenticated;
grant update (
    start_time, venue_name, venue_address, city, bride_name, groom_name, heading, welcome_message,
    theme, decoration, language, uploads_enabled, wishes_enabled
) on public.mst_event to authenticated;

create policy "Couples can read their own events"
on public.mst_event for select to authenticated
using (customer_id = (select auth.uid()));

create policy "Couples can edit their own events until completion"
on public.mst_event for update to authenticated
using (customer_id = (select auth.uid()) and completed_at is null)
with check (customer_id = (select auth.uid()));

-- token_hash is not granted.
grant select (id, event_id, name, created_at) on public.mst_guest to authenticated;
grant select on public.trn_media, public.trn_wish to authenticated;

create policy "Couples can read guests of their own events"
on public.mst_guest for select to authenticated
using (event_id in (select event.id from public.mst_event as event where event.customer_id = (select auth.uid())));

create policy "Couples can read uploaded media of their own events until completion"
on public.trn_media for select to authenticated
using (
    status = 'uploaded'
    and event_id in (
        select event.id from public.mst_event as event
        where event.customer_id = (select auth.uid()) and event.completed_at is null
    )
);

create policy "Couples can read wishes of their own events"
on public.trn_wish for select to authenticated
using (event_id in (select event.id from public.mst_event as event where event.customer_id = (select auth.uid())));

-- 6. Media files and system-wide limits ----------------------------------------------------------------
-- The only place the server defines accepted types and sizes. Resolution, compression and video
-- duration are browser settings. Keep the matching values in the Angular media configuration equal.

-- Null means the type is not accepted.
create function public.media_size_limit(mime_type text)
returns integer
language sql
immutable
set search_path = ''
as $$
    select case
        when mime_type = 'image/jpeg' then 5000000
        when mime_type in ('video/mp4', 'video/quicktime', 'video/webm') then 50000000
    end;
$$;

-- Two private buckets, so an upload link for a photo cannot receive a video. Paths are the same in both:
-- <event_id>/<media_id>/original, and <event_id>/<media_id>/thumbnail in event-photo for every file.
-- Guests get short-lived signed URLs from an Edge Function and need no policy.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
    ('event-photo', 'event-photo', false, 5000000, array['image/jpeg']),
    ('event-video', 'event-video', false, 50000000, array['video/mp4', 'video/quicktime', 'video/webm']);

create policy "Couples can read media files of their own events until completion"
on storage.objects for select to authenticated
using (
    bucket_id in ('event-photo', 'event-video')
    and (storage.foldername(name))[1] in (
        select event.id::text from public.mst_event as event
        where event.customer_id = (select auth.uid()) and event.completed_at is null
    )
);

-- 7. Functions whose limits must hold under concurrent calls ------------------------------------------
-- The other contracts are in the design document. Errors carry a stable code in DETAIL.

-- Finds the guest for a browser secret while their event is open to guests.
create function public.require_guest(guest_token text)
returns public.mst_guest
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    current_guest public.mst_guest;
begin
    select guest.* into current_guest
    from public.mst_guest as guest
    join public.mst_event as event on event.id = guest.event_id
    where guest.token_hash = sha256(convert_to(guest_token, 'UTF8'))
        and event.status = 'published'
        and event.retention_ends_on >= (now() at time zone 'Asia/Kuala_Lumpur')::date;

    if not found then
        raise sqlstate 'PT401' using message = 'Join the event again to continue.', detail = 'GUEST_SESSION_INVALID';
    end if;
    return current_guest;
end;
$$;

-- The browser creates the secret, so repeating a join after a lost response returns the same guest.
create function public.join_event(event_slug text, guest_name text, guest_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    -- Abuse guard, not a package limit.
    max_guests_per_event constant integer := 5000;
    joined_event public.mst_event;
    hashed_token bytea := sha256(convert_to(guest_token, 'UTF8'));
    existing_guest public.mst_guest;
    new_guest_id uuid;
begin
    if guest_token is null or guest_token !~ '^[0-9a-f]{64}$' then
        raise invalid_parameter_value using message = 'A valid guest token is required.';
    end if;
    if guest_name is null or char_length(btrim(guest_name)) not between 1 and 40 then
        raise invalid_parameter_value using message = 'Name must contain 1 to 40 characters.';
    end if;

    -- The lock makes the guest count and the insert one step for this event.
    select event.* into joined_event
    from public.mst_event as event
    where event.slug = event_slug
        and event.status = 'published'
        and event.retention_ends_on >= (now() at time zone 'Asia/Kuala_Lumpur')::date
    for no key update;
    if not found then
        raise sqlstate 'PT404' using message = 'Event not found.', detail = 'EVENT_NOT_FOUND';
    end if;

    select guest.* into existing_guest from public.mst_guest as guest where guest.token_hash = hashed_token;
    if found then
        if existing_guest.event_id <> joined_event.id then
            raise sqlstate 'PT409' using message = 'This token belongs to another event.', detail = 'TOKEN_IN_USE';
        end if;
        return existing_guest.id;
    end if;

    if joined_event.uploads_end_on < (now() at time zone 'Asia/Kuala_Lumpur')::date then
        raise sqlstate 'PT409' using message = 'Guest sharing has ended.', detail = 'UPLOAD_PERIOD_ENDED';
    end if;
    if (select count(*) from public.mst_guest as guest where guest.event_id = joined_event.id)
        >= max_guests_per_event then
        raise sqlstate 'PT409' using message = 'This event cannot accept more guests.', detail = 'EVENT_FULL';
    end if;

    insert into public.mst_guest (event_id, name, token_hash)
    values (joined_event.id, btrim(guest_name), hashed_token)
    returning id into new_guest_id;
    return new_guest_id;
end;
$$;

-- Holds space for one photo or video. Called by the reserve-upload Edge Function before it signs URLs.
create function public.reserve_upload(
    guest_token text,
    media_id uuid,
    media_source text,
    media_filter public.photo_filter,
    media_mime_type text,
    media_size_bytes integer,
    media_thumbnail_size_bytes integer
)
returns table (event_id uuid, status text)
language plpgsql
security definer
set search_path = ''
as $$
declare
    -- Abuse guards, not package limits. They bound what one guest can hold or send.
    max_open_reservations constant integer := 20;
    max_files_per_hour constant integer := 300;
    max_videos_per_hour constant integer := 30;
    max_thumbnail_bytes constant integer := 200000;
    max_file_bytes constant integer := public.media_size_limit(media_mime_type);
    is_video constant boolean := starts_with(media_mime_type, 'video/');
    current_guest public.mst_guest := public.require_guest(guest_token);
    current_event public.mst_event;
    storage_limit public.cfg_event_storage;
    existing_media public.trn_media;
    event_usage record;
    source_feature public.package_feature;
begin
    -- One reservation at a time per event. Every check below sees the previous one's result.
    select * into strict storage_limit
    from public.cfg_event_storage as event_limit
    where event_limit.event_id = current_guest.event_id
    for update;

    select media.* into existing_media from public.trn_media as media where media.id = media_id;
    if found then
        if existing_media.guest_id <> current_guest.id
            or existing_media.status = 'deleting'
            or (existing_media.status = 'reserved' and (
                existing_media.size_bytes, existing_media.thumbnail_size_bytes, existing_media.mime_type
            ) is distinct from (media_size_bytes, media_thumbnail_size_bytes, media_mime_type)) then
            raise sqlstate 'PT409' using message = 'Use a new media ID.', detail = 'MEDIA_ID_IN_USE';
        end if;
        return query select existing_media.event_id, existing_media.status;
        return;
    end if;

    select event.* into strict current_event from public.mst_event as event where event.id = current_guest.event_id;

    if current_event.uploads_end_on < (now() at time zone 'Asia/Kuala_Lumpur')::date then
        raise sqlstate 'PT409' using message = 'Guest sharing has ended.', detail = 'UPLOAD_PERIOD_ENDED';
    end if;
    if not current_event.uploads_enabled then
        raise sqlstate 'PT409' using message = 'Sharing is turned off.', detail = 'UPLOADS_DISABLED';
    end if;
    if max_file_bytes is null then
        raise sqlstate 'PT415' using message = 'This file type is not supported.', detail = 'UNSUPPORTED_TYPE';
    end if;
    source_feature := case media_source when 'camera' then 'camera' when 'gallery' then 'gallery_upload' end;
    if source_feature is null
        or source_feature <> all (current_event.features)
        or (is_video and 'video' <> all (current_event.features))
        or media_filter is null
        or media_filter <> all (current_event.photo_filters) then
        raise sqlstate 'PT403' using message = 'This event does not include that option.', detail = 'NOT_IN_PACKAGE';
    end if;
    if media_size_bytes is null or media_thumbnail_size_bytes is null
        or media_size_bytes > max_file_bytes
        or media_thumbnail_size_bytes > max_thumbnail_bytes then
        raise sqlstate 'PT413' using message = 'This file is too large.', detail = 'FILE_TOO_LARGE';
    end if;

    -- Rows being deleted still count, because their files still exist.
    select
        coalesce(sum(media.size_bytes::bigint + media.thumbnail_size_bytes), 0) as bytes,
        count(*) filter (
            where media.guest_id = current_guest.id and media.status = 'reserved'
        ) as guest_reservations,
        count(*) filter (
            where media.guest_id = current_guest.id and media.created_at > now() - interval '1 hour'
        ) as guest_files_last_hour,
        count(*) filter (
            where media.guest_id = current_guest.id and media.created_at > now() - interval '1 hour'
                and media.kind = 'video'
        ) as guest_videos_last_hour
    into event_usage
    from public.trn_media as media
    where media.event_id = current_event.id;

    if event_usage.bytes + media_size_bytes + media_thumbnail_size_bytes
        > storage_limit.allocation_gb * 1000000000::bigint then
        raise sqlstate 'PT409' using message = 'This album is full.', detail = 'ALBUM_FULL';
    end if;
    if event_usage.guest_reservations >= max_open_reservations
        or event_usage.guest_files_last_hour >= max_files_per_hour
        or (is_video and event_usage.guest_videos_last_hour >= max_videos_per_hour) then
        raise sqlstate 'PT429' using message = 'Wait a moment before adding more.', detail = 'TOO_MANY_UPLOADS';
    end if;

    insert into public.trn_media (
        id, event_id, guest_id, source, photo_filter, mime_type, size_bytes, thumbnail_size_bytes
    )
    values (
        media_id, current_event.id, current_guest.id, media_source, media_filter, media_mime_type,
        media_size_bytes, media_thumbnail_size_bytes
    );
    return query select current_event.id, 'reserved'::text;
end;
$$;

-- Accepts a file after the confirm-upload Edge Function has read its files from Storage.
-- Returns 'uploaded', or 'deleting' when the files do not match the reservation. An upload reserved
-- before the upload period ended may still finish.
create function public.confirm_upload(
    guest_token text,
    media_id uuid,
    files_are_valid boolean,
    actual_size_bytes integer,
    actual_thumbnail_size_bytes integer
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
    current_guest public.mst_guest := public.require_guest(guest_token);
    reserved_media public.trn_media;
    accepted boolean;
begin
    select media.* into reserved_media
    from public.trn_media as media
    where media.id = media_id and media.guest_id = current_guest.id
    for update;
    if not found then
        raise sqlstate 'PT404' using message = 'File not found.', detail = 'MEDIA_NOT_FOUND';
    end if;
    if reserved_media.status <> 'reserved' then
        return reserved_media.status;
    end if;

    -- A signed URL does not enforce the declared size, so a larger file would escape the quota.
    accepted := coalesce(
        files_are_valid
        and actual_size_bytes <= reserved_media.size_bytes
        and actual_thumbnail_size_bytes <= reserved_media.thumbnail_size_bytes,
        false
    );
    if not accepted then
        update public.trn_media set status = 'deleting' where id = media_id;
        return 'deleting';
    end if;

    update public.trn_media
    set status = 'uploaded',
        uploaded_at = now(),
        size_bytes = actual_size_bytes,
        thumbnail_size_bytes = actual_thumbnail_size_bytes
    where id = media_id;
    return 'uploaded';
end;
$$;

-- Lets a couple delete files from their own event. They disappear at once and the next cleanup removes
-- them. Files of other events are ignored. Returns how many were deleted.
create function public.delete_media(media_ids uuid[])
returns integer
language sql
security definer
set search_path = ''
as $$
    with deleted as (
        update public.trn_media as media
        set status = 'deleting'
        from public.mst_event as event
        where event.id = media.event_id
            and event.customer_id = (select auth.uid())
            and event.completed_at is null
            and media.id = any (media_ids)
            and media.status = 'uploaded'
        returning event.id as event_id, event.customer_id
    ), logged as (
        insert into public.aud_activity_log (action, customer_id, event_id, actor_role, actor_user_id, details)
        select
            'media_deleted', deleted.customer_id, deleted.event_id, 'COUPLE', deleted.customer_id,
            jsonb_build_object('files', count(*))
        from deleted
        group by deleted.event_id, deleted.customer_id
    )
    select count(*)::integer from deleted;
$$;

-- Ends access for events whose last retention day has passed, recording their final usage.
create function public.complete_expired_events()
returns integer
language sql
security definer
set search_path = ''
as $$
    with completed as (
        update public.mst_event as event
        set completed_at = now()
        where event.status = 'published'
            and event.retention_ends_on < (now() at time zone 'Asia/Kuala_Lumpur')::date
        returning event.id, event.customer_id
    ), logged as (
        insert into public.aud_activity_log (action, customer_id, event_id, actor_role, details)
        select 'retention_ended', completed.customer_id, completed.id, 'SYSTEM', jsonb_build_object(
            'files', count(media.id),
            'bytes', coalesce(sum(media.size_bytes::bigint + media.thumbnail_size_bytes), 0)
        )
        from completed
        left join public.trn_media as media on media.event_id = completed.id and media.status = 'uploaded'
        group by completed.id, completed.customer_id
        returning 1
    )
    select count(*)::integer from logged;
$$;

-- Marks abandoned uploads, rejected or deleted files, and media of events completed at least 7 days ago,
-- then returns them so the job can delete their files. The 7 days let an Admin correct a mistake.
-- Repeating the call returns unfinished rows again.
create function public.claim_media_for_deletion(batch_size integer default 100)
returns table (event_id uuid, media_id uuid, kind text)
language sql
security definer
set search_path = ''
as $$
    with due as (
        select media.id
        from public.trn_media as media
        join public.mst_event as event on event.id = media.event_id
        -- Signed upload URLs last 2 hours. Deleting sooner would let a late upload recreate the file.
        where media.created_at < now() - interval '3 hours'
            and (media.status <> 'uploaded' or event.completed_at < now() - interval '7 days')
        order by media.created_at
        limit least(greatest(batch_size, 1), 1000)
        for update of media skip locked
    )
    update public.trn_media as media
    set status = 'deleting'
    from due
    where media.id = due.id
    returning media.event_id, media.id, media.kind;
$$;

-- Removes rows after the job has deleted their files through the Storage API.
create function public.finish_media_deletion(media_ids uuid[])
returns integer
language sql
security definer
set search_path = ''
as $$
    with deleted as (
        delete from public.trn_media as media
        where media.id = any (media_ids) and media.status = 'deleting'
        returning 1
    )
    select count(*)::integer from deleted;
$$;

revoke all on function public.media_size_limit(text), public.require_guest(text), public.join_event(text, text, text),
    public.reserve_upload(text, uuid, text, public.photo_filter, text, integer, integer),
    public.confirm_upload(text, uuid, boolean, integer, integer), public.complete_expired_events(),
    public.claim_media_for_deletion(integer), public.finish_media_deletion(uuid[]), public.delete_media(uuid[])
from public, anon, authenticated, service_role;

grant execute on function public.join_event(text, text, text) to anon, authenticated;
grant execute on function public.delete_media(uuid[]) to authenticated;
grant execute on function
    public.reserve_upload(text, uuid, text, public.photo_filter, text, integer, integer),
    public.confirm_upload(text, uuid, boolean, integer, integer), public.complete_expired_events(),
    public.claim_media_for_deletion(integer), public.finish_media_deletion(uuid[])
to service_role;
