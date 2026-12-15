-- foxfile production foundation: social-auth profiles, protected personal data, site copy and banners.
-- Run after migrations 0001, 0002, and 0003.

alter table public.profiles
  add column if not exists account_type text,
  add column if not exists legal_name text,
  add column if not exists phone text,
  add column if not exists home_address text,
  add column if not exists business_name text,
  add column if not exists business_registration_no text,
  add column if not exists profile_complete boolean not null default false;

alter table public.profiles drop constraint if exists profiles_account_type_check;
alter table public.profiles add constraint profiles_account_type_check
  check (account_type is null or account_type in ('individual', 'business'));

alter table public.profiles drop constraint if exists profiles_phone_format_check;
alter table public.profiles add constraint profiles_phone_format_check
  check (phone is null or (
    phone ~ '^[+0-9() -]{8,30}$'
    and length(regexp_replace(phone, '[^0-9]', '', 'g')) between 8 and 15
  ));

alter table public.profiles drop constraint if exists profiles_legal_name_length_check;
alter table public.profiles add constraint profiles_legal_name_length_check
  check (legal_name is null or char_length(legal_name) between 1 and 100);
alter table public.profiles drop constraint if exists profiles_home_address_length_check;
alter table public.profiles add constraint profiles_home_address_length_check
  check (home_address is null or char_length(home_address) between 1 and 500);
alter table public.profiles drop constraint if exists profiles_business_name_length_check;
alter table public.profiles add constraint profiles_business_name_length_check
  check (business_name is null or char_length(business_name) between 1 and 120);
alter table public.profiles drop constraint if exists profiles_business_registration_no_length_check;
alter table public.profiles add constraint profiles_business_registration_no_length_check
  check (business_registration_no is null or char_length(business_registration_no) <= 20);

alter table public.profiles drop constraint if exists profiles_business_registration_no_check;
alter table public.profiles add constraint profiles_business_registration_no_check
  check (business_registration_no is null or (
    business_registration_no ~ '^[0-9]{3}-?[0-9]{2}-?[0-9]{5}$'
    and length(regexp_replace(business_registration_no, '[^0-9]', '', 'g')) = 10
  ));

alter table public.profiles drop constraint if exists profiles_required_details_when_complete_check;
alter table public.profiles add constraint profiles_required_details_when_complete_check
  check (
    not profile_complete
    or coalesce(
      account_type in ('individual', 'business')
      and nullif(trim(legal_name), '') is not null
      and phone ~ '^[+0-9() -]{8,30}$'
      and length(regexp_replace(phone, '[^0-9]', '', 'g')) between 8 and 15
      and nullif(trim(home_address), '') is not null
      and (account_type <> 'business' or (
        nullif(trim(business_name), '') is not null
        and business_registration_no is not null
        and length(regexp_replace(business_registration_no, '[^0-9]', '', 'g')) = 10
      )),
      false
    )
  );

alter table public.motorcycles drop constraint if exists motorcycles_seller_contact_digits_check;
alter table public.motorcycles add constraint motorcycles_seller_contact_digits_check
  check (
    seller_contact ~ '^[+0-9() -]{8,30}$'
    and length(regexp_replace(seller_contact, '[^0-9]', '', 'g')) between 8 and 15
  ) not valid;

-- User profiles remain readable only by the owner and administrators. Role is never client-editable.
drop policy if exists "profiles update display name" on public.profiles;
drop policy if exists "profiles update own details" on public.profiles;
create policy "profiles update own details" on public.profiles for update to authenticated
using (id = auth.uid() and public.has_current_legal_acceptance())
with check (id = auth.uid() and public.has_current_legal_acceptance());
revoke update (display_name) on public.profiles from authenticated;
grant update (display_name, account_type, legal_name, phone, home_address,
  business_name, business_registration_no, profile_complete)
on public.profiles to authenticated;

create or replace function public.has_complete_profile()
returns boolean language sql stable security definer set search_path = public
as $$
  select coalesce((select profile_complete from public.profiles where id = auth.uid()), false)
$$;
revoke all on function public.has_complete_profile() from public, anon;
grant execute on function public.has_complete_profile() to authenticated;

-- An account receives admin permissions only after current consent and required profile completion.
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public
as $$
  select coalesce(
    public.current_user_role() = 'admin'
    and public.has_current_legal_acceptance()
    and public.has_complete_profile(),
    false
  )
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- Require the mandatory account profile before any authenticated write workflow.
drop policy if exists "phase1 operator adds business inventory" on public.motorcycles;
create policy "phase1 operator adds business inventory" on public.motorcycles for insert to authenticated
with check (
  owner_id = auth.uid()
  and seller_type = 'business'
  and nullif(trim(seller_business_name), '') is not null
  and nullif(trim(seller_business_no), '') is not null
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.account_type = 'business'
      and p.business_name = motorcycles.seller_business_name
      and p.business_registration_no = motorcycles.seller_business_no
  )
  and status in ('draft','review')
  and public.is_admin()
  and public.has_current_legal_acceptance()
  and public.has_complete_profile()
);

drop policy if exists "buyers contact published listings" on public.inquiries;
create policy "buyers contact published listings" on public.inquiries for insert to authenticated
with check (
  buyer_id = auth.uid()
  and public.has_current_legal_acceptance()
  and public.has_complete_profile()
  and exists (select 1 from public.published_motorcycles m where m.id = motorcycle_id)
);

drop policy if exists "favorites own add" on public.favorites;
create policy "favorites own add" on public.favorites for insert to authenticated
with check (
  user_id = auth.uid()
  and public.has_current_legal_acceptance()
  and public.has_complete_profile()
  and exists (select 1 from public.published_motorcycles m where m.id = motorcycle_id and m.status = 'published')
);

drop policy if exists "phase1 operator uploads motorcycle photos" on storage.objects;
create policy "phase1 operator uploads motorcycle photos" on storage.objects for insert to authenticated
with check (
  bucket_id = 'motorcycle-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
  and public.is_admin()
  and public.has_current_legal_acceptance()
  and public.has_complete_profile()
);

create table if not exists public.site_copy (
  copy_key text primary key check (copy_key in (
    'header_tagline','home_kicker','home_title','home_body','home_cta','home_inventory_kicker','home_inventory_title','home_all_listings_label','home_notice_title','home_notice_body','empty_listings',
    'list_kicker','list_title','list_body','list_search_placeholder',
    'guide_kicker','guide_title','guide_body','guide_phase2_title','guide_phase2_body','guide_check_title','guide_check_body'
  )),
  page_key text not null check (page_key in ('home','list','guide')),
  label text not null,
  copy_value text not null default '' check (char_length(copy_value) <= 3000),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

insert into public.site_copy (copy_key, page_key, label, copy_value) values
  ('header_tagline','home','공통 헤더 안내 문구','차량 정보와 이력을 확인하세요.'),
  ('home_kicker','home','홈 상단 작은 문구','FOXFILE · MOTORCYCLE SELECT'),
  ('home_title','home','홈 메인 제목','다음 라이딩을, 더 좋은 선택으로.'),
  ('home_body','home','홈 소개 문구','매물 정보와 정비 이력을 꼼꼼히 살펴보고, 내게 맞는 바이크를 찾아보세요.'),
  ('home_cta','home','홈 버튼 문구','바이크 둘러보기'),
  ('home_inventory_kicker','home','홈 매물 영역 작은 문구','THE CURRENT LINEUP'),
  ('home_inventory_title','home','홈 매물 영역 제목','지금 볼 수 있는 바이크'),
  ('home_all_listings_label','home','전체 매물 버튼 문구','전체 매물 보기'),
  ('home_notice_title','home','홈 안내 제목','거래 전에 꼭 확인하세요'),
  ('home_notice_body','home','홈 안내 문구','foxfile 1차 운영은 프로젝트 운영 사업자가 판매하는 매물을 소개합니다. 결제와 계약은 매물 문의 후 거래 당사자가 직접 진행합니다.'),
  ('empty_listings','home','매물 없음 안내 문구','현재 공개된 매물이 없습니다.'),
  ('list_kicker','list','매물 페이지 작은 문구','THE FOXFILE SELECTION'),
  ('list_title','list','매물 페이지 제목','바이크 매물'),
  ('list_body','list','매물 페이지 소개','정비·튜닝·사고 정보를 확인하고 궁금한 점은 운영 사업자에게 문의하세요.'),
  ('list_search_placeholder','list','매물 검색 안내 문구','모델명 검색'),
  ('guide_kicker','guide','안내 페이지 작은 문구','FOXFILE GUIDE'),
  ('guide_title','guide','안내 페이지 제목','바이크를 살펴보는 기준'),
  ('guide_body','guide','안내 페이지 소개','사진과 설명을 확인한 뒤 방문 점검, 서류 확인, 계약 조건을 차례로 살펴보세요.'),
  ('guide_phase2_title','guide','외부 판매자 안내 제목','외부 판매자 입점은 준비 중입니다'),
  ('guide_phase2_body','guide','외부 판매자 안내 문구','현재는 운영 사업자 매물만 등록합니다. 외부 판매자 기능은 확인·계약·정산 절차를 마련한 뒤 추가합니다.'),
  ('guide_check_title','guide','거래 확인 제목','거래 전 확인'),
  ('guide_check_body','guide','거래 확인 문구','차량 상태, 등록 서류, 소유권, 총 지급액, 인도와 명의이전 조건을 거래 전에 직접 확인하세요.')
on conflict (copy_key) do nothing;

create table if not exists public.site_banners (
  id uuid primary key default gen_random_uuid(),
  page_key text not null check (page_key in ('home','list','guide','detail')),
  title text not null check (char_length(title) between 1 and 120),
  body text not null default '' check (char_length(body) <= 500),
  image_path text not null check (image_path ~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}[.](jpeg|png|webp)$'),
  image_alt text not null check (char_length(image_alt) between 1 and 180),
  link_url text check (link_url is null or (
    link_url ~ '^(#/home|#/list|#/guide|https://[^[:space:]]+)$'
    and position(chr(92) in link_url) = 0
  )),
  is_active boolean not null default true,
  sort_order integer not null default 0 check (sort_order between 0 and 9999),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

alter table public.site_copy enable row level security;
alter table public.site_banners enable row level security;

drop policy if exists "site copy public read" on public.site_copy;
create policy "site copy public read" on public.site_copy for select to anon, authenticated using (true);
drop policy if exists "site copy admin insert" on public.site_copy;
create policy "site copy admin insert" on public.site_copy for insert to authenticated with check (public.is_admin());
drop policy if exists "site copy admin update" on public.site_copy;
create policy "site copy admin update" on public.site_copy for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "site copy admin delete" on public.site_copy;
create policy "site copy admin delete" on public.site_copy for delete to authenticated using (public.is_admin());
revoke all on public.site_copy from public, anon, authenticated;
grant select on public.site_copy to anon, authenticated;
grant insert (copy_key, page_key, label, copy_value, updated_by),
  update (page_key, label, copy_value, updated_at, updated_by), delete on public.site_copy to authenticated;

drop policy if exists "site banners public active read" on public.site_banners;
create policy "site banners public active read" on public.site_banners for select to anon, authenticated using (is_active);
drop policy if exists "site banners admin read all" on public.site_banners;
create policy "site banners admin read all" on public.site_banners for select to authenticated using (public.is_admin());
drop policy if exists "site banners admin insert" on public.site_banners;
create policy "site banners admin insert" on public.site_banners for insert to authenticated with check (public.is_admin());
drop policy if exists "site banners admin update" on public.site_banners;
create policy "site banners admin update" on public.site_banners for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "site banners admin delete" on public.site_banners;
create policy "site banners admin delete" on public.site_banners for delete to authenticated using (public.is_admin());
revoke all on public.site_banners from public, anon, authenticated;
grant select on public.site_banners to anon, authenticated;
grant insert (page_key, title, body, image_path, image_alt, link_url, is_active, sort_order, updated_by),
  update (page_key, title, body, image_path, image_alt, link_url, is_active, sort_order, updated_at, updated_by),
  delete on public.site_banners to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('foxfile-banners', 'foxfile-banners', true, 8388608, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "foxfile banners admin upload" on storage.objects;
create policy "foxfile banners admin upload" on storage.objects for insert to authenticated
with check (
  bucket_id = 'foxfile-banners'
  and (storage.foldername(name))[1] = auth.uid()::text
  and public.is_admin()
  and public.has_current_legal_acceptance()
  and public.has_complete_profile()
);
drop policy if exists "foxfile banners admin update" on storage.objects;
create policy "foxfile banners admin update" on storage.objects for update to authenticated
using (bucket_id = 'foxfile-banners' and public.is_admin())
with check (bucket_id = 'foxfile-banners' and public.is_admin());
drop policy if exists "foxfile banners admin delete" on storage.objects;
create policy "foxfile banners admin delete" on storage.objects for delete to authenticated
using (bucket_id = 'foxfile-banners' and public.is_admin());

drop trigger if exists site_copy_set_updated_at on public.site_copy;
create trigger site_copy_set_updated_at before update on public.site_copy
for each row execute function public.set_updated_at();
drop trigger if exists site_banners_set_updated_at on public.site_banners;
create trigger site_banners_set_updated_at before update on public.site_banners
for each row execute function public.set_updated_at();

-- The new profile and privacy fields require fresh, versioned consent.
create or replace function public.has_current_legal_acceptance()
returns boolean language sql stable security definer set search_path = public
as $$
  select count(distinct document_key) = 2
  from public.legal_acceptances
  where user_id = auth.uid()
    and ((document_key = 'terms' and version = 'terms-2026-12-v4')
      or (document_key = 'privacy' and version = 'privacy-2026-12-v4'))
$$;

create or replace function public.accept_current_legal_documents(p_age_band text, p_guardian_consent boolean)
returns void language plpgsql security definer set search_path = public
as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception '인증이 필요합니다.'; end if;
  if p_age_band is null or p_age_band not in ('adult', '14-18', 'under14') then raise exception '이용자 구분을 확인해 주세요.'; end if;
  if p_age_band <> 'adult' and p_guardian_consent is distinct from true then
    raise exception '미성년 이용은 법정대리인의 동의와 관리가 필요합니다.';
  end if;
  insert into public.legal_acceptances(user_id, document_key, version)
  values
    (uid, 'terms', 'terms-2026-12-v4'),
    (uid, 'privacy', 'privacy-2026-12-v4')
  on conflict (user_id, document_key, version) do nothing;
  update public.profiles
    set age_band = p_age_band,
        guardian_managed = (p_age_band <> 'adult'),
        guardian_consent_at = case when p_age_band <> 'adult' then now() else null end
    where id = uid;
end;
$$;

revoke all on function public.has_current_legal_acceptance() from public, anon;
grant execute on function public.has_current_legal_acceptance() to authenticated;
revoke all on function public.accept_current_legal_documents(text, boolean) from public, anon;
grant execute on function public.accept_current_legal_documents(text, boolean) to authenticated;
