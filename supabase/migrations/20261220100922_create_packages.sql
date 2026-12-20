-- Each value has matching frontend code, so adding one needs a release and ALTER TYPE ... ADD VALUE.
create type public.package_feature as enum (
    'invitation', 'qr', 'camera', 'gallery_upload', 'video', 'wishes', 'guest_album', 'download'
);
create type public.wedding_theme as enum ('glasshouse', 'rose', 'ivory');
create type public.photo_filter as enum (
    'original', 'signature', 'heritage', 'editorial', 'monochrome', 'cinema', 'postcard', 'golden_hour'
);

-- What Dua Dara sells. Media quality, file sizes and video duration are the same for every package, so
-- they are application settings and have no columns here.
create table public.cfg_package (
    id uuid primary key default gen_random_uuid(),
    name text not null unique check (char_length(btrim(name)) between 1 and 60),
    description text not null default '' check (char_length(description) <= 300),
    -- Guidance such as "Up to 300 guests". It is never enforced.
    recommended_for text not null default '' check (char_length(recommended_for) <= 120),

    price_sen integer not null check (price_sen >= 0),
    promo_price_sen integer check (promo_price_sen >= 0),
    promo_starts_at timestamptz,
    promo_ends_at timestamptz,

    -- Days after the event date. The couple keeps the album for a while after guest uploads close.
    upload_days integer not null check (upload_days >= 0),
    retention_days integer not null,
    features public.package_feature[] not null check (array_position(features, null) is null),
    themes public.wedding_theme[] not null check (
        cardinality(themes) > 0 and array_position(themes, null) is null
    ),
    -- Unfiltered photos are always possible. Gallery files and videos rely on it.
    photo_filters public.photo_filter[] not null check (
        'original' = any (photo_filters) and array_position(photo_filters, null) is null
    ),
    -- Internal. Never shown to couples or guests.
    storage_allocation_gb integer not null check (storage_allocation_gb > 0),

    -- active: sold publicly. hidden: an Admin can still assign it. inactive: cannot be sold.
    status text not null default 'hidden' check (status in ('active', 'hidden', 'inactive')),
    badge text check (badge in ('recommended', 'popular')),
    display_order integer not null default 0,
    created_at timestamptz not null default now(),

    constraint cfg_package_retention_after_uploads check (retention_days > upload_days),
    constraint cfg_package_video_needs_source check (
        not 'video' = any (features) or 'camera' = any (features) or 'gallery_upload' = any (features)
    ),
    constraint cfg_package_promo_complete check (
        num_nonnulls(promo_price_sen, promo_starts_at, promo_ends_at) in (0, 3)
    ),
    constraint cfg_package_promo_is_cheaper check (promo_price_sen < price_sen),
    constraint cfg_package_promo_dates_in_order check (promo_starts_at < promo_ends_at)
);

-- Append-only history. Later migrations add the actions and references of other features.
create table public.aud_activity_log (
    id bigint generated always as identity primary key,
    action text not null check (action in ('package_created', 'package_updated')),
    package_id uuid references public.cfg_package (id) on delete restrict,
    -- No foreign key, so the history keeps the ID after an account is deleted. Null for changes made
    -- directly in the database.
    actor_user_id uuid,
    -- The record before and after the change.
    details jsonb not null default '{}',
    created_at timestamptz not null default now()
);

create index aud_activity_log_package_idx on public.aud_activity_log (package_id, created_at desc);

create function public.log_package_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if tg_op = 'INSERT' then
        insert into public.aud_activity_log (action, package_id, actor_user_id, details)
        values ('package_created', new.id, (select auth.uid()), jsonb_build_object('after', to_jsonb(new)));
    elsif new is distinct from old then
        insert into public.aud_activity_log (action, package_id, actor_user_id, details)
        values (
            'package_updated', new.id, (select auth.uid()),
            jsonb_build_object('before', to_jsonb(old), 'after', to_jsonb(new))
        );
    end if;
    return null;
end;
$$;

create trigger cfg_package_log_change
after insert or update on public.cfg_package
for each row execute function public.log_package_change();

-- The packages on sale, for the public website. Leaves out storage and promotions that are not running.
create function public.list_public_packages()
returns table (
    id uuid,
    name text,
    description text,
    recommended_for text,
    price_sen integer,
    promo_price_sen integer,
    promo_ends_at timestamptz,
    upload_days integer,
    retention_days integer,
    features public.package_feature[],
    themes public.wedding_theme[],
    photo_filters public.photo_filter[],
    badge text
)
language sql
stable
security definer
set search_path = ''
as $$
    select
        package.id, package.name, package.description, package.recommended_for, package.price_sen,
        case when promo.is_running then package.promo_price_sen end,
        case when promo.is_running then package.promo_ends_at end,
        package.upload_days, package.retention_days, package.features, package.themes,
        package.photo_filters, package.badge
    from public.cfg_package as package
    cross join lateral (
        select now() >= package.promo_starts_at and now() < package.promo_ends_at as is_running
    ) as promo
    where package.status = 'active'
    order by package.display_order, package.name;
$$;

alter table public.cfg_package enable row level security;
alter table public.aud_activity_log enable row level security;

revoke all on table public.cfg_package, public.aud_activity_log
from public, anon, authenticated, service_role;
revoke all on function public.log_package_change(), public.list_public_packages()
from public, anon, authenticated, service_role;

grant execute on function public.list_public_packages() to anon, authenticated;

-- Admins work on the table directly. Couples share the authenticated role, and the policies exclude them.
-- There is no delete: a package that is no longer sold becomes inactive.
grant select on public.cfg_package to authenticated;
grant insert (
    name, description, recommended_for, price_sen, promo_price_sen, promo_starts_at, promo_ends_at,
    upload_days, retention_days, features, themes, photo_filters, storage_allocation_gb, status, badge,
    display_order
), update (
    name, description, recommended_for, price_sen, promo_price_sen, promo_starts_at, promo_ends_at,
    upload_days, retention_days, features, themes, photo_filters, storage_allocation_gb, status, badge,
    display_order
) on public.cfg_package to authenticated;

create policy "Admins can manage packages"
on public.cfg_package
for all
to authenticated
using (
    exists (
        select 1 from public.mst_profile as profile
        where profile.user_id = (select auth.uid()) and profile.role = 'ADMIN'
    )
)
with check (
    exists (
        select 1 from public.mst_profile as profile
        where profile.user_id = (select auth.uid()) and profile.role = 'ADMIN'
    )
);
