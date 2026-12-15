-- foxfile 초기 스키마
-- Supabase SQL Editor에서 한 번 실행하세요. 서비스 역할 키는 브라우저에 절대 넣지 마세요.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text not null default '',
  role text not null default 'customer' check (role in ('customer','seller','admin')),
  over_19_confirmed boolean not null default false,
  over_19_confirmed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.legal_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  document_key text not null check (document_key in ('terms','privacy')),
  version text not null,
  accepted_at timestamptz not null default now(),
  unique (user_id, document_key, version)
);

create table if not exists public.seller_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  legal_name text not null,
  phone text not null,
  seller_type text not null check (seller_type in ('business','individual')),
  business_name text,
  business_no text,
  privacy_notice_accepted boolean not null check (privacy_notice_accepted is true),
  privacy_notice_accepted_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create table if not exists public.motorcycles (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  make_model text not null check (char_length(make_model) between 1 and 120),
  year integer check (year between 1900 and 2100),
  mileage_km integer check (mileage_km >= 0),
  engine_cc integer check (engine_cc >= 0),
  price_krw bigint not null check (price_krw >= 0),
  seller_name text not null,
  seller_contact text not null check (seller_contact ~ '^[+0-9() -]{5,30}$'),
  seller_type text not null check (seller_type in ('business','individual')),
  seller_business_name text,
  seller_business_no text,
  public_seller_info_accepted boolean not null check (public_seller_info_accepted is true),
  public_seller_info_accepted_at timestamptz not null default now(),
  check (seller_type = 'individual' or (nullif(trim(seller_business_name), '') is not null and nullif(trim(seller_business_no), '') is not null)),
  description text not null default '',
  maintenance text not null default '',
  tuning text not null default '',
  accident_history text not null default '',
  photos text[] not null default '{}' check (cardinality(photos) <= 6),
  status text not null default 'review' check (status in ('draft','review','published','sold','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 익명/구매자 화면에는 공개 매물 필드만 반환하고 내부 owner_id는 숨깁니다.
create or replace view public.published_motorcycles with (security_barrier = true) as
select id, make_model, year, mileage_km, engine_cc, price_krw,
       seller_name, seller_contact, seller_type, seller_business_name,
       seller_business_no, description, maintenance, tuning,
       accident_history, photos, status, created_at
from public.motorcycles
where status in ('published','sold');

create table if not exists public.inquiries (
  id uuid primary key default gen_random_uuid(),
  motorcycle_id uuid not null references public.motorcycles(id) on delete restrict,
  buyer_id uuid not null references public.profiles(id) on delete restrict,
  seller_id uuid not null references public.profiles(id) on delete restrict,
  contact_name text not null check (char_length(contact_name) between 1 and 100),
  contact_phone text not null check (char_length(contact_phone) between 1 and 30),
  message text not null check (char_length(message) between 1 and 2000),
  contact_share_accepted boolean not null check (contact_share_accepted is true),
  contact_share_accepted_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.favorites (
  user_id uuid not null references public.profiles(id) on delete cascade,
  motorcycle_id uuid not null references public.motorcycles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, motorcycle_id)
);

create or replace function public.current_user_role()
returns text language sql stable security definer set search_path = public
as $$ select role from public.profiles where id = auth.uid() $$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(public.current_user_role() = 'admin', false) $$;

create or replace function public.has_current_legal_acceptance()
returns boolean language sql stable security definer set search_path = public
as $$
  select count(distinct document_key) = 2
  from public.legal_acceptances
  where user_id = auth.uid()
    and ((document_key = 'terms' and version = 'terms-2026-12-v1')
      or (document_key = 'privacy' and version = 'privacy-2026-12-v1'))
$$;

create or replace function public.create_profile_for_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, coalesce(new.email, ''), coalesce(nullif(new.raw_user_meta_data->>'display_name',''), split_part(coalesce(new.email,''),'@',1)))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile after insert on auth.users
for each row execute function public.create_profile_for_new_user();

create or replace function public.accept_current_legal_documents(p_over_19 boolean)
returns void language plpgsql security definer set search_path = public
as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception '인증이 필요합니다.'; end if;
  if p_over_19 is distinct from true then raise exception '만 19세 이상 확인이 필요합니다.'; end if;
  insert into public.legal_acceptances(user_id, document_key, version)
  values
    (uid, 'terms', 'terms-2026-12-v1'),
    (uid, 'privacy', 'privacy-2026-12-v1')
  on conflict (user_id, document_key, version) do nothing;
  update public.profiles set over_19_confirmed = true, over_19_confirmed_at = now() where id = uid;
end;
$$;

revoke all on function public.accept_current_legal_documents(boolean) from public, anon;
grant execute on function public.accept_current_legal_documents(boolean) to authenticated;

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = public
as $$ begin new.updated_at = now(); return new; end; $$;

create or replace function public.set_inquiry_seller()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  select owner_id into new.seller_id from public.motorcycles
    where id = new.motorcycle_id and status = 'published';
  if new.seller_id is null then raise exception '문의할 수 없는 매물입니다.'; end if;
  return new;
end;
$$;
drop trigger if exists inquiries_set_seller on public.inquiries;
create trigger inquiries_set_seller before insert on public.inquiries
for each row execute function public.set_inquiry_seller();

create or replace function public.validate_motorcycle_photos()
returns trigger language plpgsql set search_path = public
as $$
declare photo_path text;
begin
  if cardinality(new.photos) > 6 then raise exception '사진은 최대 6장까지 등록할 수 있습니다.'; end if;
  foreach photo_path in array new.photos loop
    if photo_path !~ ('^' || new.owner_id::text || '/[0-9a-f-]{36}[.](jpeg|png|webp)$') then
      raise exception '사진은 판매자 본인의 바이크 사진 저장 경로여야 합니다.';
    end if;
  end loop;
  return new;
end;
$$;
drop trigger if exists motorcycles_validate_photos on public.motorcycles;
create trigger motorcycles_validate_photos before insert or update of owner_id, photos on public.motorcycles
for each row execute function public.validate_motorcycle_photos();

create or replace function public.can_read_published_motorcycle_photo(object_name text)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.motorcycles m
    where m.status in ('published','sold') and object_name = any(m.photos)
  )
$$;

drop trigger if exists motorcycles_set_updated_at on public.motorcycles;
create trigger motorcycles_set_updated_at before update on public.motorcycles
for each row execute function public.set_updated_at();

create or replace function public.approve_seller_application(p_application_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare app_user uuid;
begin
  if not public.is_admin() then raise exception '관리자 권한이 필요합니다.'; end if;
  select user_id into app_user from public.seller_applications where id = p_application_id and status = 'pending' for update;
  if app_user is null then raise exception '대기 중인 신청을 찾을 수 없습니다.'; end if;
  update public.profiles set role = 'seller' where id = app_user;
  update public.seller_applications set status = 'approved', reviewed_at = now() where id = p_application_id;
end;
$$;

revoke all on function public.approve_seller_application(uuid) from public, anon;
grant execute on function public.approve_seller_application(uuid) to authenticated;

alter table public.profiles enable row level security;
alter table public.legal_acceptances enable row level security;
alter table public.seller_applications enable row level security;
alter table public.motorcycles enable row level security;
alter table public.inquiries enable row level security;
alter table public.favorites enable row level security;

drop policy if exists "profiles own or admin read" on public.profiles;
create policy "profiles own or admin read" on public.profiles for select to authenticated
using (id = auth.uid() or public.is_admin());
drop policy if exists "profiles update display name" on public.profiles;
create policy "profiles update display name" on public.profiles for update to authenticated
using (id = auth.uid() and public.has_current_legal_acceptance())
with check (id = auth.uid() and public.has_current_legal_acceptance());
revoke all on table public.profiles from public, anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

drop policy if exists "legal acceptances own or admin read" on public.legal_acceptances;
create policy "legal acceptances own or admin read" on public.legal_acceptances for select to authenticated
using (user_id = auth.uid() or public.is_admin());
revoke all on table public.legal_acceptances from public, anon, authenticated;
grant select on public.legal_acceptances to authenticated;

drop policy if exists "seller applications own or admin read" on public.seller_applications;
create policy "seller applications own or admin read" on public.seller_applications for select to authenticated
using (user_id = auth.uid() or public.is_admin());
drop policy if exists "seller applications self submit" on public.seller_applications;
create policy "seller applications self submit" on public.seller_applications for insert to authenticated
with check (user_id = auth.uid() and status = 'pending' and public.has_current_legal_acceptance());
revoke all on table public.seller_applications from public, anon, authenticated;
grant select on public.seller_applications to authenticated;
grant insert (user_id, legal_name, phone, seller_type, business_name, business_no, privacy_notice_accepted) on public.seller_applications to authenticated;

drop policy if exists "owner and admin read bikes" on public.motorcycles;
create policy "owner and admin read bikes" on public.motorcycles for select to authenticated
using (owner_id = auth.uid() or public.is_admin());
drop policy if exists "approved sellers submit bikes" on public.motorcycles;
create policy "approved sellers submit bikes" on public.motorcycles for insert to authenticated
with check (owner_id = auth.uid() and status in ('draft','review') and public.current_user_role() in ('seller','admin') and public.has_current_legal_acceptance());
drop policy if exists "seller edits own unlisted bikes" on public.motorcycles;
create policy "seller edits own unlisted bikes" on public.motorcycles for update to authenticated
using (owner_id = auth.uid() and status in ('draft','review') and public.current_user_role() = 'seller' and public.has_current_legal_acceptance())
with check (owner_id = auth.uid() and status in ('draft','review') and public.current_user_role() = 'seller' and public.has_current_legal_acceptance());
drop policy if exists "admin moderates bikes" on public.motorcycles;
create policy "admin moderates bikes" on public.motorcycles for all to authenticated
using (public.is_admin()) with check (public.is_admin());
revoke all on table public.motorcycles from public, anon, authenticated;
grant select, delete on public.motorcycles to authenticated;
grant insert (owner_id, make_model, year, mileage_km, engine_cc, price_krw, seller_name, seller_contact, seller_type, seller_business_name, seller_business_no, public_seller_info_accepted, description, maintenance, tuning, accident_history, photos, status) on public.motorcycles to authenticated;
grant update (make_model, year, mileage_km, engine_cc, price_krw, seller_name, seller_contact, seller_type, seller_business_name, seller_business_no, description, maintenance, tuning, accident_history, photos, status) on public.motorcycles to authenticated;
revoke all on public.published_motorcycles from public, anon, authenticated;
grant select on public.published_motorcycles to anon, authenticated;

drop policy if exists "buyers sellers admins read inquiries" on public.inquiries;
create policy "buyers sellers admins read inquiries" on public.inquiries for select to authenticated
using (buyer_id = auth.uid() or seller_id = auth.uid() or public.is_admin());
drop policy if exists "buyers contact published listings" on public.inquiries;
create policy "buyers contact published listings" on public.inquiries for insert to authenticated
with check (
  buyer_id = auth.uid()
  and public.has_current_legal_acceptance()
  and exists (select 1 from public.published_motorcycles m where m.id = motorcycle_id)
);
revoke all on table public.inquiries from public, anon, authenticated;
grant select on public.inquiries to authenticated;
grant insert (motorcycle_id, buyer_id, contact_name, contact_phone, message, contact_share_accepted) on public.inquiries to authenticated;

drop policy if exists "favorites own read" on public.favorites;
create policy "favorites own read" on public.favorites for select to authenticated using (user_id = auth.uid());
drop policy if exists "favorites own add" on public.favorites;
create policy "favorites own add" on public.favorites for insert to authenticated
with check (user_id = auth.uid() and public.has_current_legal_acceptance() and exists (select 1 from public.published_motorcycles m where m.id = motorcycle_id and m.status = 'published'));
drop policy if exists "favorites own remove" on public.favorites;
create policy "favorites own remove" on public.favorites for delete to authenticated using (user_id = auth.uid());
revoke all on table public.favorites from public, anon, authenticated;
grant select, insert, delete on public.favorites to authenticated;

revoke all on function public.current_user_role() from public, anon;
grant execute on function public.current_user_role() to authenticated;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;
revoke all on function public.has_current_legal_acceptance() from public, anon;
grant execute on function public.has_current_legal_acceptance() to authenticated;
revoke all on function public.create_profile_for_new_user() from public, anon, authenticated;
revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.validate_motorcycle_photos() from public, anon, authenticated;
revoke all on function public.set_inquiry_seller() from public, anon, authenticated;
revoke all on function public.can_read_published_motorcycle_photo(text) from public;
grant execute on function public.can_read_published_motorcycle_photo(text) to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('motorcycle-photos', 'motorcycle-photos', false, 8388608, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "public read motorcycle photos" on storage.objects;
drop policy if exists "published photos can be signed" on storage.objects;
create policy "published photos can be signed" on storage.objects for select to anon, authenticated
using (bucket_id = 'motorcycle-photos' and public.can_read_published_motorcycle_photo(name));
drop policy if exists "owners list own motorcycle photos" on storage.objects;
create policy "owners list own motorcycle photos" on storage.objects for select to authenticated
using (bucket_id = 'motorcycle-photos' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
drop policy if exists "approved sellers upload own motorcycle photos" on storage.objects;
create policy "approved sellers upload own motorcycle photos" on storage.objects for insert to authenticated
with check (bucket_id = 'motorcycle-photos' and (storage.foldername(name))[1] = auth.uid()::text and public.current_user_role() in ('seller','admin') and public.has_current_legal_acceptance());
drop policy if exists "owners update own motorcycle photos" on storage.objects;
drop policy if exists "owners delete own motorcycle photos" on storage.objects;
create policy "owners delete own motorcycle photos" on storage.objects for delete to authenticated
using (bucket_id = 'motorcycle-photos' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- 최초 관리자 지정은 회원가입 후 생성된 실제 UUID를 확인하여 Dashboard SQL Editor에서 수동 실행:
-- update public.profiles set role = 'admin' where id = 'AUTH_USER_UUID';
-- 이 작업을 브라우저 코드나 공개 키로 실행하지 마세요.
