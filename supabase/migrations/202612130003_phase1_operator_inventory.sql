-- 1단계: 프로젝트 운영 사업자만 매물을 등록합니다.
-- 0001, 0002를 적용한 다음 실행하세요. 신청/승인 기능은 2단계에서 다시 설계합니다.

-- 과거 개발 데이터의 개인 매물은 공개 목록에서 제외합니다. NOT VALID 제약은
-- 기존 행을 건드리지 않으면서 이후 삽입/수정 행에 사업자 유형을 강제합니다.
alter table public.motorcycles
  drop constraint if exists motorcycles_phase1_business_only;
alter table public.motorcycles
  add constraint motorcycles_phase1_business_only
  check (seller_type = 'business') not valid;

create or replace view public.published_motorcycles with (security_barrier = true) as
select id, make_model, year, mileage_km, engine_cc, price_krw,
       seller_name, seller_contact, seller_type, seller_business_name,
       seller_business_no, description, maintenance, tuning,
       accident_history, photos, status, created_at
from public.motorcycles
where status in ('published','sold') and seller_type = 'business';

create or replace function public.can_read_published_motorcycle_photo(object_name text)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.motorcycles m
    where m.status in ('published','sold')
      and m.seller_type = 'business'
      and object_name = any(m.photos)
  )
$$;

-- 매물 등록은 관리자 계정만 가능하며, 운영 사업자의 사업자 정보가 필수입니다.
drop policy if exists "approved sellers submit bikes" on public.motorcycles;
drop policy if exists "phase1 operator adds business inventory" on public.motorcycles;
create policy "phase1 operator adds business inventory" on public.motorcycles for insert to authenticated
with check (
  owner_id = auth.uid()
  and seller_type = 'business'
  and nullif(trim(seller_business_name), '') is not null
  and nullif(trim(seller_business_no), '') is not null
  and status in ('draft','review')
  and public.is_admin()
  and public.has_current_legal_acceptance()
);

-- 과거 판매자 역할로 저장된 계정도 새 매물을 등록하거나 초안 수정할 수 없습니다.
drop policy if exists "seller edits own unlisted bikes" on public.motorcycles;

-- 판매자 신청을 화면과 DB 양쪽에서 중단합니다. 테이블은 2단계 재도입을 위해 유지합니다.
drop policy if exists "seller applications self submit" on public.seller_applications;
revoke insert on table public.seller_applications from public, anon, authenticated;
revoke insert (user_id, legal_name, phone, seller_type, business_name, business_no,
  privacy_notice_accepted, guardian_seller_consent)
on public.seller_applications from authenticated;
revoke all on function public.approve_seller_application(uuid) from public, anon, authenticated;

-- Storage 업로드도 운영자 관리자 계정으로 제한합니다.
drop policy if exists "approved sellers upload own motorcycle photos" on storage.objects;
drop policy if exists "phase1 operator uploads motorcycle photos" on storage.objects;
create policy "phase1 operator uploads motorcycle photos" on storage.objects for insert to authenticated
with check (
  bucket_id = 'motorcycle-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
  and public.is_admin()
  and public.has_current_legal_acceptance()
);

-- 약관과 개인정보 처리방침의 Phase 1 변경사항에 대해 새 동의를 기록합니다.
create or replace function public.has_current_legal_acceptance()
returns boolean language sql stable security definer set search_path = public
as $$
  select count(distinct document_key) = 2
  from public.legal_acceptances
  where user_id = auth.uid()
    and ((document_key = 'terms' and version = 'terms-2026-12-v3')
      or (document_key = 'privacy' and version = 'privacy-2026-12-v3'))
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
    (uid, 'terms', 'terms-2026-12-v3'),
    (uid, 'privacy', 'privacy-2026-12-v3')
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
revoke all on function public.can_read_published_motorcycle_photo(text) from public;
grant execute on function public.can_read_published_motorcycle_photo(text) to anon, authenticated;
revoke all on function public.accept_current_legal_documents(text, boolean) from public, anon;
grant execute on function public.accept_current_legal_documents(text, boolean) to authenticated;
