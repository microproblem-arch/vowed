-- An Admin decides whether couples can publish invitations. It starts paused, so a new environment such as
-- production needs no extra step to stay closed. Published invitations keep working while it is paused.
-- log_setting_change already records every change to this table.

alter table public.cfg_business_setting
    add column publishing_enabled boolean not null default false;

-- The row policy limits this to Admins.
grant update (publishing_enabled) on public.cfg_business_setting to authenticated;

-- Couples cannot read the settings table, and the app must explain why they cannot publish.
create function public.is_publishing_enabled()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select setting.publishing_enabled from public.cfg_business_setting as setting;
$$;

revoke all on function public.is_publishing_enabled() from public, anon, authenticated, service_role;
grant execute on function public.is_publishing_enabled() to authenticated;

-- The only way to publish. New here: PUBLISHING_PAUSED. The rest is unchanged.
create or replace function public.publish_event(target_event_id uuid)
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
        and public.is_account_active()
    for update;
    if not found then
        raise sqlstate 'PT404' using message = 'Event not found.', detail = 'EVENT_NOT_FOUND';
    end if;
    if own_event.cancelled_at is not null then
        raise sqlstate 'PT409' using message = 'This event is cancelled.', detail = 'EVENT_CANCELLED';
    end if;
    if own_event.published_at is not null then
        return own_event.slug;
    end if;
    if own_event.uploads_end_on < public.business_today() then
        raise sqlstate 'PT409' using message = 'The upload period has ended.', detail = 'UPLOAD_PERIOD_ENDED';
    end if;
    -- "is not true" also refuses when the settings row is missing.
    if public.is_publishing_enabled() is not true then
        raise sqlstate 'PT409' using
            message = 'Publishing is temporarily unavailable.', detail = 'PUBLISHING_PAUSED';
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
