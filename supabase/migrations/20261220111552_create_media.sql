-- Guest photos: private storage, upload reservations, the guest's own album and the couple's albums.
-- Videos use the same table, but are refused until the video task adds their file type, limit and bucket.

-- 1. Table and storage -------------------------------------------------------------------------------

create table public.trn_media (
    -- Chosen by the browser, so retrying an upload reuses the same row.
    id uuid primary key,
    event_id uuid not null,
    guest_id uuid not null,
    source text not null check (source in ('camera', 'gallery')),
    photo_filter public.photo_filter not null default 'original',
    mime_type text not null,
    kind text not null generated always as (
        case when starts_with(mime_type, 'video/') then 'video' else 'photo' end
    ) stored,
    -- Folder of the files 'original' and 'thumbnail'. Both are in the event-photo bucket.
    storage_folder text not null unique generated always as (event_id::text || '/' || id::text) stored,
    -- reserved: space is held. uploaded: the files were checked. deleting: the files must be removed.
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

-- Lists one guest's files, newest first, and counts each guest's files.
create index trn_media_guest_idx on public.trn_media (event_id, guest_id, uploaded_at desc, id desc);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('event-photo', 'event-photo', false, 5000000, array['image/jpeg']);

-- 2. Shared rules ------------------------------------------------------------------------------------

-- The largest accepted file. Null means the type is not accepted. Keep the Angular photo settings equal.
create function public.media_size_limit(mime_type text)
returns integer
language sql
immutable
set search_path = ''
as $$
    select case when mime_type = 'image/jpeg' then 5000000 end;
$$;

-- Reservations made before this time no longer hold space, so abandoned uploads cannot fill an album.
-- Signed upload links last 2 hours, so nothing can still arrive for them.
create function public.reservation_cutoff()
returns timestamptz
language sql
stable
set search_path = ''
as $$
    select now() - interval '3 hours';
$$;

-- 3. Uploads -----------------------------------------------------------------------------------------
-- Only the guest-media Edge Function calls these. It signs the links and reads the files.

-- Holds space for one photo. Repeating it with the same ID returns the same reservation.
create function public.reserve_upload(
    guest_token text,
    media_id uuid,
    media_source text,
    media_filter public.photo_filter,
    media_mime_type text,
    media_size_bytes integer,
    media_thumbnail_size_bytes integer
)
returns table (storage_folder text, status text)
language plpgsql
security definer
set search_path = ''
as $$
declare
    -- Abuse guards, not package limits. They bound what one guest can hold or send.
    max_open_reservations constant integer := 20;
    max_files_per_hour constant integer := 300;
    max_thumbnail_bytes constant integer := 200000;
    max_file_bytes constant integer := public.media_size_limit(media_mime_type);
    cutoff constant timestamptz := public.reservation_cutoff();
    current_guest public.mst_guest := public.require_guest(guest_token);
    current_event public.mst_event;
    storage_limit public.cfg_event_storage;
    existing_media public.trn_media;
    usage record;
    needed_feature public.package_feature;
begin
    if media_id is null or media_size_bytes is null or media_size_bytes <= 0
        or media_thumbnail_size_bytes is null or media_thumbnail_size_bytes <= 0 then
        raise invalid_parameter_value using message = 'A media ID and both file sizes are required.';
    end if;

    -- One reservation at a time per event, so every check below sees the previous result.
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
        if existing_media.status = 'uploaded' or existing_media.created_at > cutoff then
            return query select existing_media.storage_folder, existing_media.status;
            return;
        end if;
        -- An expired reservation is checked again like a new one.
        delete from public.trn_media as media where media.id = media_id;
    end if;

    select event.* into strict current_event
    from public.mst_event as event where event.id = current_guest.event_id;
    if current_event.uploads_end_on < public.business_today() then
        raise sqlstate 'PT409' using message = 'Guest sharing has ended.', detail = 'UPLOAD_PERIOD_ENDED';
    end if;
    if not current_event.uploads_enabled then
        raise sqlstate 'PT409' using message = 'Sharing is turned off.', detail = 'UPLOADS_DISABLED';
    end if;
    if max_file_bytes is null then
        raise sqlstate 'PT415' using message = 'This file type is not supported.', detail = 'UNSUPPORTED_TYPE';
    end if;
    needed_feature := case media_source when 'camera' then 'camera' when 'gallery' then 'gallery_upload' end;
    if needed_feature is null
        or needed_feature <> all (current_event.features)
        or media_filter is null
        or media_filter <> all (current_event.photo_filters) then
        raise sqlstate 'PT403' using message = 'This event does not include that option.', detail = 'NOT_IN_PACKAGE';
    end if;
    if media_size_bytes > max_file_bytes or media_thumbnail_size_bytes > max_thumbnail_bytes then
        raise sqlstate 'PT413' using message = 'This file is too large.', detail = 'FILE_TOO_LARGE';
    end if;

    -- Files waiting for deletion still count, because they still exist.
    select
        coalesce(sum(media.size_bytes::bigint + media.thumbnail_size_bytes) filter (
            where media.status <> 'reserved' or media.created_at > cutoff
        ), 0) as bytes,
        count(*) filter (
            where media.guest_id = current_guest.id and media.status = 'reserved' and media.created_at > cutoff
        ) as open_reservations,
        count(*) filter (
            where media.guest_id = current_guest.id and media.created_at > now() - interval '1 hour'
        ) as files_last_hour
    into usage
    from public.trn_media as media
    where media.event_id = current_event.id;

    if usage.bytes + media_size_bytes + media_thumbnail_size_bytes
        > storage_limit.allocation_gb * 1000000000::bigint then
        raise sqlstate 'PT409' using message = 'This album is full.', detail = 'ALBUM_FULL';
    end if;
    if usage.open_reservations >= max_open_reservations or usage.files_last_hour >= max_files_per_hour then
        raise sqlstate 'PT429' using message = 'Wait a while before adding more.', detail = 'TOO_MANY_UPLOADS';
    end if;

    insert into public.trn_media (
        id, event_id, guest_id, source, photo_filter, mime_type, size_bytes, thumbnail_size_bytes
    )
    values (
        media_id, current_event.id, current_guest.id, media_source, media_filter, media_mime_type,
        media_size_bytes, media_thumbnail_size_bytes
    );
    return query select current_event.id::text || '/' || media_id::text, 'reserved'::text;
end;
$$;

-- Where a guest's own upload is, so the Edge Function never takes a file path from the browser.
create function public.find_guest_upload(guest_token text, media_id uuid)
returns table (storage_folder text, status text)
language plpgsql
security definer
set search_path = ''
as $$
declare
    current_guest public.mst_guest := public.require_guest(guest_token);
begin
    return query
    select media.storage_folder, media.status
    from public.trn_media as media
    where media.id = media_id and media.guest_id = current_guest.id;
    if not found then
        raise sqlstate 'PT404' using message = 'Photo not found.', detail = 'MEDIA_NOT_FOUND';
    end if;
end;
$$;

-- Accepts a photo after the Edge Function has read its files. Returns 'uploaded', or 'deleting' when the
-- files are not what was reserved. A photo reserved before the deadline may still finish.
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
    is_accepted boolean;
begin
    select media.* into reserved_media
    from public.trn_media as media
    where media.id = media_id and media.guest_id = current_guest.id
    for update;
    if not found then
        raise sqlstate 'PT404' using message = 'Photo not found.', detail = 'MEDIA_NOT_FOUND';
    end if;
    if reserved_media.status <> 'reserved' then
        return reserved_media.status;
    end if;
    -- Its space may belong to another photo by now, so it must be reserved again.
    if reserved_media.created_at <= public.reservation_cutoff() then
        raise sqlstate 'PT409' using message = 'Reserve this photo again.', detail = 'RESERVATION_EXPIRED';
    end if;

    -- A signed link does not enforce the declared size, so a larger file would escape the quota.
    is_accepted := coalesce(
        files_are_valid
        and actual_size_bytes <= reserved_media.size_bytes
        and actual_thumbnail_size_bytes <= reserved_media.thumbnail_size_bytes,
        false
    );
    if not is_accepted then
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

-- 4. Albums ------------------------------------------------------------------------------------------

-- One page of the guest's own photos, newest first. Continue after the last ID of the previous page.
create function public.list_guest_media(
    guest_token text,
    page_limit integer,
    before_media_id uuid default null
)
returns table (id uuid, kind text, storage_folder text, uploaded_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
    current_guest public.mst_guest := public.require_guest(guest_token);
begin
    if page_limit is null or page_limit not between 1 and 100 then
        raise invalid_parameter_value using message = 'Use a limit from 1 to 100.';
    end if;
    return query
    select media.id, media.kind, media.storage_folder, media.uploaded_at
    from public.trn_media as media
    where media.event_id = current_guest.event_id
        and media.guest_id = current_guest.id
        and media.status = 'uploaded'
        and (
            before_media_id is null
            or (media.uploaded_at, media.id) < (
                select previous.uploaded_at, previous.id
                from public.trn_media as previous
                where previous.id = before_media_id and previous.guest_id = current_guest.id
            )
        )
    order by media.uploaded_at desc, media.id desc
    limit page_limit;
end;
$$;

-- One page of an event's guest albums, by name. Runs as the caller, so the row policies decide which
-- event a couple can see. The ID separates guests who share a name.
create function public.list_guest_albums(
    target_event_id uuid,
    page_limit integer default 24,
    page_offset integer default 0
)
returns table (
    guest_id uuid,
    guest_name text,
    photo_count bigint,
    video_count bigint,
    preview_folders text[],
    total_albums bigint
)
language plpgsql
stable
set search_path = ''
as $$
begin
    if page_limit is null or page_limit not between 1 and 100 or page_offset is null or page_offset < 0 then
        raise invalid_parameter_value using message = 'Use a limit from 1 to 100 and a nonnegative offset.';
    end if;
    return query
    with album as (
        select
            media.guest_id as id,
            count(*) filter (where media.kind = 'photo') as photos,
            count(*) filter (where media.kind = 'video') as videos
        from public.trn_media as media
        where media.event_id = target_event_id and media.status = 'uploaded'
        group by media.guest_id
    ), page as (
        select album.id, guest.name, album.photos, album.videos, count(*) over () as total
        from album
        join public.mst_guest as guest on guest.id = album.id
        order by lower(guest.name), album.id
        limit page_limit offset page_offset
    )
    select
        page.id, page.name, page.photos, page.videos,
        array(
            select media.storage_folder
            from public.trn_media as media
            where media.event_id = target_event_id and media.guest_id = page.id and media.status = 'uploaded'
            order by media.uploaded_at desc, media.id desc
            limit 3
        ),
        page.total
    from page
    order by lower(page.name), page.id;
end;
$$;

-- 5. Guest functions ---------------------------------------------------------------------------------

-- Change: tells the camera and gallery what this event accepts.
drop function public.get_invitation(text);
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
    accepts_wishes boolean,
    accepts_camera boolean,
    accepts_gallery boolean,
    photo_filters public.photo_filter[]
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
        period.is_open and event.wishes_enabled and 'wishes' = any (event.features),
        period.is_open and event.uploads_enabled and 'camera' = any (event.features),
        period.is_open and event.uploads_enabled and 'gallery_upload' = any (event.features),
        event.photo_filters
    from public.mst_event as event
    cross join lateral (select event.uploads_end_on >= public.business_today() as is_open) as period
    where event.slug = event_slug and public.is_open_to_guests(event);

    if not found then
        raise sqlstate 'PT404' using message = 'Event not found.', detail = 'EVENT_NOT_FOUND';
    end if;
end;
$$;

-- Change: adds the number of photos shared.
drop function public.get_guest_session(text);
create function public.get_guest_session(guest_token text)
returns table (
    event_slug text,
    guest_name text,
    wishes_sent integer,
    photos_shared integer,
    session_ends_on date
)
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
        (select count(*)::integer from public.trn_media as media
            where media.event_id = event.id and media.guest_id = current_guest.id
                and media.status = 'uploaded' and media.kind = 'photo'),
        event.retention_ends_on
    from public.mst_event as event
    where event.id = current_guest.event_id;
end;
$$;

-- 6. Access ------------------------------------------------------------------------------------------

alter table public.trn_media enable row level security;
revoke all on table public.trn_media from public, anon, authenticated, service_role;
grant select on public.trn_media to authenticated;

create policy "Couples can read uploaded media of their events"
on public.trn_media for select to authenticated
using (
    status = 'uploaded'
    and event_id in (
        select event.id from public.mst_event as event
        where event.customer_id = (select auth.uid()) and event.retention_ends_on >= public.business_today()
    )
);

-- Follows the policy above: a couple can read a file only when they can read its row. Guests get
-- short-lived signed links from the Edge Function, so they need no policy.
create policy "Couples can read the files of media they can see"
on storage.objects for select to authenticated
using (
    bucket_id = 'event-photo'
    and exists (
        select 1 from public.trn_media as media
        where media.storage_folder = array_to_string(storage.foldername(objects.name), '/')
    )
);

revoke all on function public.media_size_limit(text), public.reservation_cutoff(),
    public.reserve_upload(text, uuid, text, public.photo_filter, text, integer, integer),
    public.find_guest_upload(text, uuid), public.confirm_upload(text, uuid, boolean, integer, integer),
    public.list_guest_media(text, integer, uuid), public.list_guest_albums(uuid, integer, integer),
    public.get_invitation(text), public.get_guest_session(text)
from public, anon, authenticated, service_role;

-- The media policy runs as the couple.
grant execute on function public.business_today() to authenticated;
grant execute on function public.get_invitation(text), public.get_guest_session(text) to anon, authenticated;
grant execute on function public.list_guest_albums(uuid, integer, integer) to authenticated;
grant execute on function
    public.reserve_upload(text, uuid, text, public.photo_filter, text, integer, integer),
    public.find_guest_upload(text, uuid), public.confirm_upload(text, uuid, boolean, integer, integer),
    public.list_guest_media(text, integer, uuid)
to service_role;
