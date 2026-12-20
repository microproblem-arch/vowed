-- Grants, RLS, the policy and the link to auth.users move with the table.
-- Release together with the Angular app and the create-customer function, which query it by name.
alter table public.profiles rename to mst_profile;
alter index public.profiles_pkey rename to mst_profile_pkey;
alter table public.mst_profile rename constraint profiles_user_id_fkey to mst_profile_user_id_fkey;
alter table public.mst_profile rename constraint profiles_full_name_check to mst_profile_full_name_check;
alter table public.mst_profile rename constraint profiles_role_check to mst_profile_role_check;

-- Function bodies name the table as text, so a rename would break them. Only that name changes here.
create or replace function public.require_customer_admin()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
    if not exists (
        select 1
        from public.mst_profile as profile
        where profile.user_id = (select auth.uid()) and profile.role = 'ADMIN'
    ) then
        raise insufficient_privilege using message = 'Administrator access is required.';
    end if;
end;
$$;

create or replace function public.list_customers(page_limit integer default 25, page_offset integer default 0)
returns table (user_id uuid, email text, full_name text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    perform public.require_customer_admin();

    if page_limit is null or page_limit not between 1 and 100 or page_offset is null or page_offset < 0 then
        raise invalid_parameter_value using message = 'Use a limit from 1 to 100 and a nonnegative offset.';
    end if;

    return query
    select profile.user_id, auth_user.email::text, profile.full_name, profile.created_at
    from public.mst_profile as profile
    join auth.users as auth_user on auth_user.id = profile.user_id
    where profile.role = 'COUPLE'
    order by profile.created_at desc, profile.user_id desc
    limit page_limit offset page_offset;
end;
$$;

create or replace function public.get_customer(customer_id uuid)
returns table (user_id uuid, email text, full_name text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    perform public.require_customer_admin();

    if customer_id is null then
        raise invalid_parameter_value using message = 'A customer ID is required.';
    end if;

    return query
    select profile.user_id, auth_user.email::text, profile.full_name, profile.created_at
    from public.mst_profile as profile
    join auth.users as auth_user on auth_user.id = profile.user_id
    where profile.user_id = customer_id and profile.role = 'COUPLE';

    if not found then
        raise sqlstate 'PT404' using message = 'Customer not found.';
    end if;
end;
$$;

create or replace function public.update_customer(customer_id uuid, new_full_name text)
returns table (user_id uuid, email text, full_name text, created_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
    trimmed_name text := regexp_replace(new_full_name, '^[[:space:]]+|[[:space:]]+$', '', 'g');
begin
    perform public.require_customer_admin();

    if customer_id is null then
        raise invalid_parameter_value using message = 'A customer ID is required.';
    end if;
    if trimmed_name is null or char_length(trimmed_name) not between 1 and 120 then
        raise invalid_parameter_value using message = 'Full name must contain 1 to 120 characters.';
    end if;

    update public.mst_profile as profile
    set full_name = trimmed_name
    where profile.user_id = customer_id and profile.role = 'COUPLE';

    if not found then
        raise sqlstate 'PT404' using message = 'Customer not found.';
    end if;

    return query select * from public.get_customer(customer_id);
end;
$$;
