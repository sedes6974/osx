-- The administrator profile may be a personal account. The listed business
-- identity belongs to the actual seller and is supplied per listing.

drop policy if exists "phase1 operator adds business inventory" on public.motorcycles;
create policy "phase1 operator adds business inventory" on public.motorcycles
for insert to authenticated
with check (
  owner_id = auth.uid()
  and seller_type = 'business'
  and nullif(trim(seller_business_name), '') is not null
  and seller_business_name = seller_name
  and seller_business_no ~ '^[0-9]{3}-?[0-9]{2}-?[0-9]{5}$'
  and length(regexp_replace(seller_business_no, '[^0-9]', '', 'g')) = 10
  and public_seller_info_accepted is true
  and status in ('draft', 'review')
  and public.is_admin()
  and public.has_current_legal_acceptance()
  and public.has_complete_profile()
);

