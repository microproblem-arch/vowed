-- DRAFT, not a migration. Design and reasoning: ../DATABASE_DESIGN.md
-- After approval, move each section into a migration with the ticket that needs it.
-- Requires the migrations up to create_media.

-- 1. Video -------------------------------------------------------------------------------------------
-- reserve_upload also needs the 'video' feature check, and a guard of 30 videos per guest per hour. The
-- storage policy and the guest-media function must choose the bucket from the media's kind.

create or replace function public.media_size_limit(mime_type text)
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

-- A second private bucket, so an upload link for a photo cannot receive a video. The thumbnail of a video
-- is in event-photo, like every other thumbnail.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('event-video', 'event-video', false, 50000000, array['video/mp4', 'video/quicktime', 'video/webm']);

-- 2. Audit log ---------------------------------------------------------------------------------------

alter table public.aud_activity_log
    drop constraint aud_activity_log_action_check,
    add constraint aud_activity_log_action_check check (
        action in (
            'package_created', 'package_updated', 'request_package_corrected', 'event_booked',
            'event_upgraded', 'event_extended', 'event_date_changed', 'event_published', 'event_cancelled',
            'customer_deactivated', 'customer_reactivated', 'customer_deleted',
            'media_deleted', 'retention_ended'
        )
    );

-- 3. Deletion and cleanup ------------------------------------------------------------------------------

create index trn_media_unfinished_idx on public.trn_media (created_at) where status <> 'uploaded';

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
        insert into public.aud_activity_log (action, event_id, actor_user_id, details)
        select
            'media_deleted', deleted.event_id, deleted.customer_id,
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
            and event.retention_ends_on < public.business_today()
        returning event.id
    ), logged as (
        insert into public.aud_activity_log (action, event_id, details)
        select 'retention_ended', completed.id, jsonb_build_object(
            'files', count(media.id),
            'bytes', coalesce(sum(media.size_bytes::bigint + media.thumbnail_size_bytes), 0)
        )
        from completed
        left join public.trn_media as media on media.event_id = completed.id and media.status = 'uploaded'
        group by completed.id
        returning 1
    )
    select count(*)::integer from logged;
$$;

-- Marks abandoned uploads, rejected or deleted files, and media of events whose retention ended more
-- than 7 days ago, including cancelled events. Then
-- returns them so the job can delete their files. The 7 days let an Admin correct a mistake.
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
            and (media.status <> 'uploaded' or event.retention_ends_on < public.business_today() - 7)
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

-- Deletes guests and their wishes 7 days after retention, once their files are gone. Events, purchases
-- and the audit log stay.
create function public.delete_expired_guests()
returns integer
language sql
security definer
set search_path = ''
as $$
    with deleted as (
        delete from public.mst_guest as guest
        using public.mst_event as event
        where event.id = guest.event_id
            and event.retention_ends_on < public.business_today() - 7
            and not exists (
                select 1 from public.trn_media as media
                where media.event_id = guest.event_id and media.guest_id = guest.id
            )
        returning 1
    )
    select count(*)::integer from deleted;
$$;

revoke all on function public.delete_media(uuid[]), public.complete_expired_events(),
    public.claim_media_for_deletion(integer), public.finish_media_deletion(uuid[]),
    public.delete_expired_guests()
from public, anon, authenticated, service_role;

grant execute on function public.delete_media(uuid[]) to authenticated;
grant execute on function
    public.complete_expired_events(), public.claim_media_for_deletion(integer),
    public.finish_media_deletion(uuid[]), public.delete_expired_guests()
to service_role;
