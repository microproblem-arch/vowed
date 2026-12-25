-- Settings that an Admin changes without a release. Payment instructions go through this WhatsApp number, so
-- every change is recorded.

create table public.cfg_business_setting (
    -- Allows one row only.
    id boolean primary key default true check (id),
    -- Digits with the country code. Null until an Admin enters it.
    whatsapp_number text check (whatsapp_number ~ '^[1-9][0-9]{7,14}$')
);
insert into public.cfg_business_setting default values;

alter table public.aud_activity_log
    drop constraint aud_activity_log_action_check,
    add constraint aud_activity_log_action_check check (
        action in (
            'package_created', 'package_updated', 'addon_created', 'addon_updated', 'setting_updated',
            'request_created', 'request_approved', 'request_corrected', 'request_package_corrected',
            'request_addons_corrected', 'request_declined', 'request_cancelled', 'event_booked',
            'event_corrected', 'event_upgraded', 'event_extended', 'event_date_changed', 'event_published',
            'event_cancelled', 'payment_resolved', 'payment_corrected', 'customer_deactivated',
            'customer_reactivated', 'customer_deleted'
        )
    );

create function public.log_setting_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    insert into public.aud_activity_log (action, actor_user_id, details)
    values (
        'setting_updated', (select auth.uid()),
        jsonb_build_object('before', to_jsonb(old), 'after', to_jsonb(new))
    );
    return null;
end;
$$;

create trigger cfg_business_setting_log_change
after update on public.cfg_business_setting
for each row when (old is distinct from new)
execute function public.log_setting_change();

-- The number that visitors and customers contact. Null until it is set.
create function public.get_whatsapp_number()
returns text
language sql
stable
security definer
set search_path = ''
as $$
    select setting.whatsapp_number from public.cfg_business_setting as setting;
$$;

alter table public.cfg_business_setting enable row level security;
revoke all on table public.cfg_business_setting from public, anon, authenticated, service_role;
grant select, update (whatsapp_number) on public.cfg_business_setting to authenticated;

create policy "Admins can read settings"
on public.cfg_business_setting for select to authenticated
using ((select public.is_admin()));
create policy "Admins can change settings"
on public.cfg_business_setting for update to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

revoke all on function public.log_setting_change(), public.get_whatsapp_number()
from public, anon, authenticated, service_role;
grant execute on function public.get_whatsapp_number() to anon, authenticated;
