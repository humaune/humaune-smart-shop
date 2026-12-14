-- Humayun Smart Shop ERP — Supabase PostgreSQL schema
-- Run this in Supabase SQL Editor before creating the first user.
create extension if not exists pgcrypto;
create table if not exists public.shops (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'হুমায়ুন স্টেশনারি অ্যান্ড ডিজিটাল কর্নার',
  created_at timestamptz not null default now()
);
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  org_id uuid not null references public.shops(id) on delete cascade,
  display_name text,
  role text not null default 'owner' check (role in ('owner','manager','cashier')),
  created_at timestamptz not null default now()
);
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(), org_id uuid not null references public.shops(id) on delete cascade,
  name text not null, sku text, category text, buy_price numeric(14,2) not null default 0 check (buy_price>=0),
  sell_price numeric(14,2) not null default 0 check (sell_price>=0), stock integer not null default 0 check (stock>=0),
  min_stock integer not null default 5 check (min_stock>=0), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index if not exists products_org_sku_unique on public.products(org_id,sku) where sku is not null and sku<>'';
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(), org_id uuid not null references public.shops(id) on delete cascade,
  name text not null, phone text, address text, due numeric(14,2) not null default 0 check (due>=0), created_at timestamptz not null default now()
);
create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(), org_id uuid not null references public.shops(id) on delete cascade,
  memo text not null, date date not null default current_date, customer_id uuid references public.customers(id) on delete set null,
  customer_name text, items jsonb not null default '[]'::jsonb, total numeric(14,2) not null check(total>=0),
  paid numeric(14,2) not null default 0 check(paid>=0), due numeric(14,2) not null default 0 check(due>=0),
  cost numeric(14,2) not null default 0 check(cost>=0), payment_method text, created_at timestamptz not null default now(),
  check(paid<=total), check(due=total-paid)
);
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(), org_id uuid not null references public.shops(id) on delete cascade,
  date date not null default current_date, note text not null, category text, amount numeric(14,2) not null check(amount>0), created_at timestamptz not null default now()
);
create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(), org_id uuid not null references public.shops(id) on delete cascade,
  date date not null default current_date, product_id uuid references public.products(id) on delete set null,
  product_name text not null, qty integer not null check(qty>0), unit_cost numeric(14,2) not null check(unit_cost>=0),
  total numeric(14,2) not null check(total>=0), supplier text, category text, description text, created_at timestamptz not null default now()
);
alter table public.purchases add column if not exists category text;
alter table public.purchases add column if not exists description text;
create table if not exists public.shop_settings (
  org_id uuid primary key references public.shops(id) on delete cascade,
  shop_name text not null default 'হুমায়ুন স্টেশনারি অ্যান্ড ডিজিটাল কর্নার', phone text, address text, updated_at timestamptz not null default now()
);
create table if not exists public.audit_logs (
  id bigint generated always as identity primary key, org_id uuid not null references public.shops(id) on delete cascade,
  actor uuid references auth.users(id), action text not null, entity text not null, entity_id text, details jsonb,
  created_at timestamptz not null default now()
);
-- Create one shop + owner profile when an authenticated user signs up.
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
declare new_shop uuid;
begin
  insert into public.shops(name) values (coalesce(new.raw_user_meta_data->>'shop_name','হুমায়ুন স্টেশনারি অ্যান্ড ডিজিটাল কর্নার')) returning id into new_shop;
  insert into public.profiles(user_id,org_id,display_name,role) values(new.id,new_shop,coalesce(new.raw_user_meta_data->>'display_name',split_part(new.email,'@',1)),'owner');
  insert into public.shop_settings(org_id,shop_name) values(new_shop,coalesce(new.raw_user_meta_data->>'shop_name','হুমায়ুন স্টেশনারি অ্যান্ড ডিজিটাল কর্নার'));
  return new;
end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();
create or replace function public.my_org_id() returns uuid language sql stable security definer set search_path=public as $$ select org_id from public.profiles where user_id=auth.uid() $$;
-- Enable RLS everywhere; users can only access their own shop.
do $$ declare t text; begin foreach t in array array['shops','profiles','products','customers','sales','expenses','purchases','shop_settings','audit_logs'] loop execute format('alter table public.%I enable row level security',t); end loop; end $$;
drop policy if exists shops_read_own on public.shops; create policy shops_read_own on public.shops for select using(id=public.my_org_id());
drop policy if exists profiles_read_own on public.profiles; create policy profiles_read_own on public.profiles for select using(user_id=auth.uid() or org_id=public.my_org_id());
-- Role-aware policies: cashier can operate POS, while sensitive management actions require owner/manager.
create or replace function public.my_role() returns text language sql stable security definer set search_path=public as $$ select role from public.profiles where user_id=auth.uid() $$;
do $$ declare t text; begin
  foreach t in array array['products','customers','sales','expenses','purchases','shop_settings','audit_logs'] loop
    execute format('drop policy if exists org_scope on public.%I',t);
  end loop;
end $$;
create policy products_read on public.products for select to authenticated using(org_id=public.my_org_id());
create policy products_write on public.products for all to authenticated using(org_id=public.my_org_id() and public.my_role() in ('owner','manager')) with check(org_id=public.my_org_id() and public.my_role() in ('owner','manager'));
create policy customers_read on public.customers for select to authenticated using(org_id=public.my_org_id());
create policy customers_write on public.customers for all to authenticated using(org_id=public.my_org_id() and public.my_role() in ('owner','manager')) with check(org_id=public.my_org_id() and public.my_role() in ('owner','manager'));
create policy sales_read on public.sales for select to authenticated using(org_id=public.my_org_id());
create policy sales_insert on public.sales for insert to authenticated with check(org_id=public.my_org_id() and public.my_role() in ('owner','manager','cashier'));
create policy sales_update on public.sales for update to authenticated using(org_id=public.my_org_id() and public.my_role() in ('owner','manager')) with check(org_id=public.my_org_id() and public.my_role() in ('owner','manager'));
create policy sales_delete on public.sales for delete to authenticated using(org_id=public.my_org_id() and public.my_role()='owner');
create policy expenses_read_org on public.expenses for select to authenticated using(org_id=public.my_org_id());
create policy expenses_owner_manager on public.expenses for all to authenticated using(org_id=public.my_org_id() and public.my_role() in ('owner','manager')) with check(org_id=public.my_org_id() and public.my_role() in ('owner','manager'));
create policy purchases_read_org on public.purchases for select to authenticated using(org_id=public.my_org_id());
create policy purchases_owner_manager on public.purchases for all to authenticated using(org_id=public.my_org_id() and public.my_role() in ('owner','manager')) with check(org_id=public.my_org_id() and public.my_role() in ('owner','manager'));
create policy settings_read_org on public.shop_settings for select to authenticated using(org_id=public.my_org_id());
create policy settings_owner on public.shop_settings for all to authenticated using(org_id=public.my_org_id() and public.my_role()='owner') with check(org_id=public.my_org_id() and public.my_role()='owner');
create policy audit_read_owner on public.audit_logs for select to authenticated using(org_id=public.my_org_id() and public.my_role() in ('owner','manager'));
create policy audit_insert_org on public.audit_logs for insert to authenticated with check(org_id=public.my_org_id());
-- Keeps unsupported historical transaction types from legacy backups intact during migration.
create table if not exists public.legacy_history (
  id uuid primary key default gen_random_uuid(), org_id uuid not null references public.shops(id) on delete cascade,
  payload jsonb not null, created_at timestamptz not null default now()
);
alter table public.legacy_history enable row level security;
create policy legacy_history_read on public.legacy_history for select to authenticated using(org_id=public.my_org_id());
create policy legacy_history_insert on public.legacy_history for insert to authenticated with check(org_id=public.my_org_id());
create table if not exists public.incomes (
  id uuid primary key default gen_random_uuid(), org_id uuid not null references public.shops(id) on delete cascade,
  date date not null default current_date, note text not null, category text, amount numeric(14,2) not null check(amount>0), created_at timestamptz not null default now()
);
create table if not exists public.due_collections (
  id uuid primary key default gen_random_uuid(), org_id uuid not null references public.shops(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete set null, customer_name text, date date not null default current_date,
  amount numeric(14,2) not null check(amount>0), method text, created_at timestamptz not null default now()
);
alter table public.incomes enable row level security;
alter table public.due_collections enable row level security;
create policy incomes_read_org on public.incomes for select to authenticated using(org_id=public.my_org_id());
create policy incomes_write_manager on public.incomes for all to authenticated using(org_id=public.my_org_id() and public.my_role() in ('owner','manager')) with check(org_id=public.my_org_id() and public.my_role() in ('owner','manager'));
create policy collections_read_org on public.due_collections for select to authenticated using(org_id=public.my_org_id());
create policy collections_insert_org on public.due_collections for insert to authenticated with check(org_id=public.my_org_id() and public.my_role() in ('owner','manager','cashier'));
-- Use a definer function with explicit tenant and role checks for atomic POS stock mutation.
create or replace function public.complete_sale(p_sale jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare v_org uuid:=public.my_org_id(); v_sale_id uuid:=coalesce((p_sale->>'id')::uuid,gen_random_uuid()); v_item jsonb; v_product public.products%rowtype; v_customer uuid;
begin
  if v_org is null or public.my_role() not in ('owner','manager','cashier') then raise exception 'Not authorized'; end if;
  if (p_sale->>'total')::numeric < 0 or (p_sale->>'paid')::numeric < 0 or (p_sale->>'paid')::numeric > (p_sale->>'total')::numeric then raise exception 'Invalid sale amount'; end if;
  for v_item in select * from jsonb_array_elements(p_sale->'items') loop
    select * into v_product from public.products where id=(v_item->>'id')::uuid and org_id=v_org for update;
    if not found then raise exception 'Product not found'; end if;
    if v_product.stock < (v_item->>'qty')::integer or (v_item->>'qty')::integer <= 0 then raise exception 'Insufficient stock for %',v_product.name; end if;
  end loop;
  insert into public.sales(id,org_id,memo,date,customer_id,customer_name,items,total,paid,due,cost,payment_method)
  values(v_sale_id,v_org,p_sale->>'memo',coalesce((p_sale->>'date')::date,current_date),nullif(p_sale->>'customer_id','')::uuid,p_sale->>'customer_name',p_sale->'items',(p_sale->>'total')::numeric,(p_sale->>'paid')::numeric,(p_sale->>'due')::numeric,(p_sale->>'cost')::numeric,p_sale->>'payment_method');
  for v_item in select * from jsonb_array_elements(p_sale->'items') loop
    update public.products set stock=stock-(v_item->>'qty')::integer,updated_at=now() where id=(v_item->>'id')::uuid and org_id=v_org;
  end loop;
  v_customer:=nullif(p_sale->>'customer_id','')::uuid;
  if v_customer is not null and (p_sale->>'due')::numeric>0 then update public.customers set due=due+(p_sale->>'due')::numeric where id=v_customer and org_id=v_org; end if;
  insert into public.audit_logs(org_id,actor,action,entity,entity_id,details) values(v_org,auth.uid(),'create','sale',v_sale_id::text,jsonb_build_object('memo',p_sale->>'memo','total',p_sale->>'total'));
  return v_sale_id;
end; $$;
create or replace function public.collect_customer_due(p_customer_id uuid,p_amount numeric,p_method text default 'নগদ') returns void language plpgsql security definer set search_path=public as $$
declare v_org uuid:=public.my_org_id(); v_customer public.customers%rowtype;
begin
  if v_org is null or public.my_role() not in ('owner','manager','cashier') then raise exception 'Not authorized'; end if;
  if p_amount<=0 then raise exception 'Invalid amount'; end if;
  select * into v_customer from public.customers where id=p_customer_id and org_id=v_org for update;
  if not found or v_customer.due<p_amount then raise exception 'Amount exceeds outstanding due'; end if;
  update public.customers set due=due-p_amount where id=p_customer_id and org_id=v_org;
  insert into public.due_collections(org_id,customer_id,customer_name,amount,method) values(v_org,p_customer_id,v_customer.name,p_amount,p_method);
  insert into public.audit_logs(org_id,actor,action,entity,entity_id,details) values(v_org,auth.uid(),'collect_due','customer',p_customer_id::text,jsonb_build_object('amount',p_amount,'method',p_method));
end; $$;


-- Record a purchase and increase stock atomically (existing projects can run this migration safely).
create or replace function public.record_purchase(p_purchase jsonb) returns uuid
language plpgsql security definer set search_path=public as $$
declare
  v_org uuid := public.my_org_id();
  v_role text := public.my_role();
  v_purchase_id uuid := coalesce(nullif(p_purchase->>'id','')::uuid, gen_random_uuid());
  v_product public.products%rowtype;
  v_qty integer := (p_purchase->>'qty')::integer;
  v_cost numeric := (p_purchase->>'unit_cost')::numeric;
  v_total numeric := (p_purchase->>'total')::numeric;
begin
  if v_org is null or v_role not in ('owner','manager') then raise exception 'Not authorized to record purchase'; end if;
  if v_qty is null or v_qty <= 0 or v_cost is null or v_cost < 0 or v_total is null or v_total < 0 then raise exception 'Invalid purchase quantity or cost'; end if;
  if abs(v_total - (v_qty * v_cost)) > 0.01 then raise exception 'Purchase total does not match quantity and unit cost'; end if;
  select * into v_product from public.products where id=(p_purchase->>'product_id')::uuid and org_id=v_org for update;
  if not found then raise exception 'Product not found in this shop'; end if;
  insert into public.purchases(id,org_id,date,product_id,product_name,qty,unit_cost,total,supplier,category,description)
  values(v_purchase_id,v_org,coalesce(nullif(p_purchase->>'date','')::date,current_date),v_product.id,v_product.name,v_qty,v_cost,v_total,nullif(p_purchase->>'supplier',''),nullif(p_purchase->>'category',''),nullif(p_purchase->>'description',''));
  update public.products set stock=stock+v_qty,updated_at=now() where id=v_product.id and org_id=v_org;
  insert into public.audit_logs(org_id,actor,action,entity,entity_id,details)
  values(v_org,auth.uid(),'create','purchase',v_purchase_id::text,jsonb_build_object('product_id',v_product.id,'qty',v_qty,'total',v_total,'category',p_purchase->>'category'));
  return v_purchase_id;
end; $$;
revoke all on function public.record_purchase(jsonb) from public;
grant execute on function public.record_purchase(jsonb) to authenticated;
grant select on table public.purchases to authenticated;
grant select, insert, update, delete on table public.shop_settings to authenticated;
