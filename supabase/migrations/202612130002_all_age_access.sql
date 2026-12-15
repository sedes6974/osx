-- 전 연령 접근 및 보호자 관리 계정으로 전환
-- 기존 initial migration 이후 이 파일을 실행합니다.

alter table public.profiles
  add column if not exists age_band text,
  add column if not exists guardian_managed boolean not null default false,
  add column if not exists guardian_consent_at timestamptz;

alter table public.profiles
  drop constraint if exists profiles_age_band_check;
alter table public.profiles
  add constraint profiles_age_band_check
  check (age_band is null or age_band in ('adult', '14-18', 'under14'));

-- 이전 버전의 연령 확인 이력 컬럼은 데이터 보존을 위해 남겨두고 더 이상 사용하지 않습니다.

alter table public.seller_applications
  add column if not exists guardian_seller_consent boolean not null default false;
alter table public.seller_applications
  drop constraint if exists seller_applications_business_info_check;
alter table public.seller_applications
  add constraint seller_applications_business_info_check
  check (seller_type <> 'business' or
    (nullif(trim(business_name), '') is not null and nullif(trim(business_no), '') is not null));

create or replace function public.has_current_legal_acceptance()
returns boolean language sql stable security definer set search_path = public
as $$
  select count(distinct document_key) = 2
  from public.legal_acceptances
  where user_id = auth.uid()
    and ((document_key = 'terms' and version = 'terms-2026-12-v2')
      or (document_key = 'privacy' and version = 'privacy-2026-12-v2'))
$$;

revoke all on function public.accept_current_legal_documents(boolean) from public, anon, authenticated;
drop function if exists public.accept_current_legal_documents(boolean);
drop function if exists public.accept_current_legal_documents(text, boolean);

create function public.accept_current_legal_documents(p_age_band text, p_guardian_consent boolean)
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
    (uid, 'terms', 'terms-2026-12-v2'),
    (uid, 'privacy', 'privacy-2026-12-v2')
  on conflict (user_id, document_key, version) do nothing;
  update public.profiles
    set age_band = p_age_band,
        guardian_managed = (p_age_band <> 'adult'),
        guardian_consent_at = case when p_age_band <> 'adult' then now() else null end
    where id = uid;
end;
$$;

revoke all on function public.accept_current_legal_documents(text, boolean) from public, anon;
grant execute on function public.accept_current_legal_documents(text, boolean) to authenticated;

drop policy if exists "seller applications self submit" on public.seller_applications;
create policy "seller applications self submit" on public.seller_applications for insert to authenticated
with check (
  user_id = auth.uid()
  and status = 'pending'
  and privacy_notice_accepted is true
  and public.has_current_legal_acceptance()
  and (
    not exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.guardian_managed is true
    )
    or guardian_seller_consent is true
  )
);

grant insert (user_id, legal_name, phone, seller_type, business_name, business_no,
  privacy_notice_accepted, guardian_seller_consent)
on public.seller_applications to authenticated;

grant execute on function public.has_current_legal_acceptance() to authenticated;
