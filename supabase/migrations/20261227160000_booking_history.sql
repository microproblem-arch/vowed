-- Admins see in the history when a customer was told about a changed booking, also before the booking is paid.
-- Every entry was already recorded in aud_activity_log. This only reads them.

-- The entries about an event, a booking, or both. Only the two functions below call it, after their role check.
create function public.history_entries(target_event_id uuid, target_request_id uuid)
returns table (
    id bigint, action text, actor_name text, reason text, changes jsonb, created_at timestamptz,
    customer_informed boolean
)
language sql
stable
set search_path = ''
as $$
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
        log.created_at,
        log.details @> '{"customer_informed": true}'
    from public.aud_activity_log as log
    left join public.mst_profile as actor on actor.user_id = log.actor_user_id
    where log.event_id = target_event_id or log.booking_request_id = target_request_id
    order by log.id desc
    limit 100;
$$;

-- Dropped first, because it returns one more column.
drop function public.list_event_history(uuid);
create function public.list_event_history(target_event_id uuid)
returns table (
    id bigint, action text, actor_name text, reason text, changes jsonb, created_at timestamptz,
    customer_informed boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    perform public.require_customer_admin();
    return query
    select * from public.history_entries(
        target_event_id,
        (select event.booking_request_id from public.mst_event as event where event.id = target_event_id)
    );
end;
$$;

create function public.list_booking_history(target_request_id uuid)
returns table (
    id bigint, action text, actor_name text, reason text, changes jsonb, created_at timestamptz,
    customer_informed boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    perform public.require_customer_admin();
    return query select * from public.history_entries(null, target_request_id);
end;
$$;

revoke all on function
    public.history_entries(uuid, uuid), public.list_event_history(uuid), public.list_booking_history(uuid)
from public, anon, authenticated, service_role;
grant execute on function public.list_event_history(uuid), public.list_booking_history(uuid) to authenticated;
