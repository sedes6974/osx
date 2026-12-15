-- Email/password auth only. Grant the first administrator role only to the
-- verified address configured for Foxfile, using server-side auth.users data.

create or replace function public.create_profile_for_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  is_verified_admin boolean := lower(btrim(coalesce(new.email, ''))) = 'sedes6974@gmail.com'
    and new.email_confirmed_at is not null;
begin
  insert into public.profiles (id, email, display_name, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(nullif(new.raw_user_meta_data->>'display_name', ''), split_part(coalesce(new.email, ''), '@', 1)),
    case when is_verified_admin then 'admin' else 'customer' end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create or replace function public.sync_foxfile_admin_role()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  update public.profiles
  set email = coalesce(new.email, ''),
      role = case
        when lower(btrim(coalesce(new.email, ''))) = 'sedes6974@gmail.com'
          and new.email_confirmed_at is not null then 'admin'
        when lower(btrim(coalesce(old.email, ''))) = 'sedes6974@gmail.com'
          and (lower(btrim(coalesce(new.email, ''))) <> 'sedes6974@gmail.com' or new.email_confirmed_at is null)
          and role = 'admin' then 'customer'
        else role
      end
  where id = new.id;
  return new;
end;
$$;

drop trigger if exists on_auth_user_email_sync_foxfile_role on auth.users;
create trigger on_auth_user_email_sync_foxfile_role
after update of email, email_confirmed_at on auth.users
for each row execute function public.sync_foxfile_admin_role();

revoke all on function public.create_profile_for_new_user() from public, anon, authenticated;
revoke all on function public.sync_foxfile_admin_role() from public, anon, authenticated;

-- Also grant the role to this verified account if it already exists.
update public.profiles p
set role = 'admin', email = u.email
from auth.users u
where p.id = u.id
  and lower(btrim(coalesce(u.email, ''))) = 'sedes6974@gmail.com'
  and u.email_confirmed_at is not null;
