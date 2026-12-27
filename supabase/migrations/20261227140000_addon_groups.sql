-- A service with several options, such as an ice cream booth with 50, 100 or 200 servings. Each option is an
-- add-on with its own price, and a booking has at most one option of each service.

create table public.cfg_addon_group (
    id uuid primary key default gen_random_uuid(),
    name text not null unique check (char_length(btrim(name)) between 1 and 60),
    description text not null default '' check (char_length(description) <= 300),
    display_order integer not null default 0,
    created_at timestamptz not null default now()
);

-- Nulls count as equal, so the names of add-ons without a service stay unique among themselves.
alter table public.cfg_addon
    add column group_id uuid references public.cfg_addon_group (id) on delete restrict,
    add column display_order integer not null default 0,
    drop constraint cfg_addon_name_key,
    add constraint cfg_addon_name_per_group_key unique nulls not distinct (group_id, name),
    add constraint cfg_addon_option_is_single check (group_id is null or max_quantity = 1);

-- The service as it was when the option was chosen. Older lines have none, so grouping add-ons later never
-- makes an existing booking invalid.
alter table public.trn_booking_addon
    add column group_id uuid references public.cfg_addon_group (id) on delete restrict,
    add constraint trn_booking_addon_group_key unique (booking_request_id, group_id),
    add constraint trn_booking_addon_option_is_single check (group_id is null or quantity = 1);

create index trn_booking_addon_group_idx on public.trn_booking_addon (group_id);

alter table public.cfg_addon_group enable row level security;
revoke all on table public.cfg_addon_group from public, anon, authenticated, service_role;
grant select, insert (name, description, display_order), update (name, description, display_order)
on public.cfg_addon_group to authenticated;
grant insert (group_id, display_order), update (group_id, display_order) on public.cfg_addon to authenticated;

create policy "Admins can manage add-on groups"
on public.cfg_addon_group for all to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

alter table public.aud_activity_log
    drop constraint aud_activity_log_action_check,
    add constraint aud_activity_log_action_check check (action in (
        'package_created', 'package_updated', 'addon_created', 'addon_updated', 'addon_group_created',
        'addon_group_updated', 'setting_updated', 'request_created', 'request_approved',
        'request_corrected', 'request_package_corrected', 'request_addons_corrected', 'request_declined',
        'request_cancelled', 'event_booked', 'event_corrected', 'event_upgraded', 'event_extended',
        'event_date_changed', 'event_published', 'event_cancelled', 'payment_resolved', 'payment_corrected',
        'customer_deactivated', 'customer_reactivated', 'customer_deleted'
    ));

-- Services are never deleted, so the ID inside the details is enough to find the entries of one.
create function public.log_addon_group_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if tg_op = 'INSERT' then
        insert into public.aud_activity_log (action, actor_user_id, details)
        values ('addon_group_created', (select auth.uid()), jsonb_build_object('after', to_jsonb(new)));
    elsif new is distinct from old then
        insert into public.aud_activity_log (action, actor_user_id, details)
        values (
            'addon_group_updated', (select auth.uid()),
            jsonb_build_object('before', to_jsonb(old), 'after', to_jsonb(new))
        );
    end if;
    return null;
end;
$$;

revoke all on function public.log_addon_group_change() from public, anon, authenticated, service_role;

create trigger cfg_addon_group_log_change
after insert or update on public.cfg_addon_group
for each row execute function public.log_addon_group_change();

create or replace function public.booking_addons(target_request_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
    select coalesce(
        jsonb_agg(
            jsonb_build_object(
                'addon_id', line.addon_id, 'group_id', line.group_id, 'name', line.addon_name,
                'unit_price_sen', line.unit_price_sen, 'quantity', line.quantity, 'total_sen', line.total_sen
            ) order by line.addon_name, line.addon_id
        ),
        '[]'
    )
    from public.trn_booking_addon as line
    where line.booking_request_id = target_request_id;
$$;

create or replace function public.set_booking_addons(target_request_id uuid, chosen_addons jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
    chosen record;
    addon public.cfg_addon;
    agreed_quantity integer;
begin
    if jsonb_typeof(chosen_addons) is distinct from 'array' then
        raise invalid_parameter_value using message = 'Send the add-ons as a list.';
    end if;
    if (
        select count(*) <> count(distinct item.addon_id)
        from jsonb_to_recordset(chosen_addons) as item (addon_id uuid)
    ) then
        raise invalid_parameter_value using message = 'Name each add-on once.';
    end if;

    delete from public.trn_booking_addon as line
    where line.booking_request_id = target_request_id
        and not exists (
            select 1 from jsonb_to_recordset(chosen_addons) as item (addon_id uuid)
            where item.addon_id = line.addon_id
        );

    for chosen in
        select item.addon_id, item.quantity
        from jsonb_to_recordset(chosen_addons) as item (addon_id uuid, quantity integer)
    loop
        if chosen.quantity is null or chosen.quantity < 1 then
            raise invalid_parameter_value using message = 'Choose a quantity of 1 or more.';
        end if;

        select line.quantity into agreed_quantity
        from public.trn_booking_addon as line
        where line.booking_request_id = target_request_id and line.addon_id = chosen.addon_id;
        -- What was agreed stays valid, and so does less of it, also when the add-on was changed since.
        continue when agreed_quantity = chosen.quantity;

        select * into addon from public.cfg_addon as offered where offered.id = chosen.addon_id;
        if agreed_quantity is null and addon.status is distinct from 'active' then
            raise sqlstate 'PT409' using message = 'This add-on is not for sale.', detail = 'ADDON_UNAVAILABLE';
        end if;
        if chosen.quantity > greatest(addon.max_quantity, agreed_quantity) then
            raise sqlstate 'PT409' using
                message = 'This is more than the maximum quantity.', detail = 'ADDON_QUANTITY_EXCEEDED';
        end if;

        if agreed_quantity is not null then
            update public.trn_booking_addon as line set quantity = chosen.quantity
            where line.booking_request_id = target_request_id and line.addon_id = chosen.addon_id;
            continue;
        end if;

        -- The group on the other lines is the one they were agreed with, not the current one.
        if exists (
            select 1 from public.trn_booking_addon as line
            where line.booking_request_id = target_request_id and line.group_id = addon.group_id
        ) then
            raise sqlstate 'PT409' using
                message = 'Choose one option of each service.', detail = 'ADDON_OPTION_CONFLICT';
        end if;

        insert into public.trn_booking_addon (
            booking_request_id, addon_id, group_id, addon_name, unit_price_sen, quantity
        )
        values (
            target_request_id, addon.id, addon.group_id,
            concat_ws(
                ': ',
                (select service.name from public.cfg_addon_group as service where service.id = addon.group_id),
                addon.name
            ),
            addon.unit_price_sen, chosen.quantity
        );
    end loop;
end;
$$;

drop function public.list_public_addons();
create function public.list_public_addons()
returns table (
    id uuid, name text, description text, unit_price_sen integer, max_quantity integer,
    group_id uuid, group_name text, group_description text
)
language sql
stable
security definer
set search_path = ''
as $$
    select addon.id, addon.name, addon.description, addon.unit_price_sen, addon.max_quantity,
        service.id, service.name, service.description
    from public.cfg_addon as addon
    left join public.cfg_addon_group as service on service.id = addon.group_id
    where addon.status = 'active'
    order by
        coalesce(service.display_order, addon.display_order), coalesce(service.name, addon.name),
        addon.display_order, addon.name;
$$;

revoke all on function public.list_public_addons() from public, anon, authenticated, service_role;
grant execute on function public.list_public_addons() to anon, authenticated;
