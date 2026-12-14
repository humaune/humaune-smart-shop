-- দোকানের নির্দিষ্ট নাম ও লোগো সংরক্ষণের জন্য নিরাপদ Migration
alter table public.shop_settings
  add column if not exists logo_url text;

update public.shop_settings
set shop_name = 'হুমায়ুন স্টেশনারি অ্যান্ড ডিজিটাল কর্নার'
;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shop-logos', 'shop-logos', true, 2097152, array['image/png','image/jpeg','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 2097152,
  allowed_mime_types = array['image/png','image/jpeg','image/webp'];

drop policy if exists "Shop logo public read" on storage.objects;
create policy "Shop logo public read" on storage.objects
for select to public using (bucket_id = 'shop-logos');

drop policy if exists "Shop logo owner upload" on storage.objects;
create policy "Shop logo owner upload" on storage.objects
for insert to authenticated
with check (bucket_id = 'shop-logos'
  and (storage.foldername(name))[1] = public.my_org_id()::text
  and public.my_role() = 'owner');

drop policy if exists "Shop logo owner update" on storage.objects;
create policy "Shop logo owner update" on storage.objects
for update to authenticated
using (bucket_id = 'shop-logos'
  and (storage.foldername(name))[1] = public.my_org_id()::text
  and public.my_role() = 'owner')
with check (bucket_id = 'shop-logos'
  and (storage.foldername(name))[1] = public.my_org_id()::text
  and public.my_role() = 'owner');

drop policy if exists "Shop logo owner delete" on storage.objects;
create policy "Shop logo owner delete" on storage.objects
for delete to authenticated
using (bucket_id = 'shop-logos'
  and (storage.foldername(name))[1] = public.my_org_id()::text
  and public.my_role() = 'owner');
