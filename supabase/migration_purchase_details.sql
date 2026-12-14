-- Run once in Supabase SQL Editor for an existing Humayun Smart Shop database.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.shop_settings TO authenticated;
GRANT SELECT ON TABLE public.purchases TO authenticated;
alter table public.purchases add column if not exists category text;
alter table public.purchases add column if not exists description text;
create or replace function public.record_purchase(p_purchase jsonb) returns uuid
language plpgsql security definer set search_path=public as $$
declare
  v_org uuid := public.my_org_id(); v_role text := public.my_role();
  v_purchase_id uuid := coalesce(nullif(p_purchase->>'id','')::uuid, gen_random_uuid());
  v_product public.products%rowtype; v_qty integer := (p_purchase->>'qty')::integer;
  v_cost numeric := (p_purchase->>'unit_cost')::numeric; v_total numeric := (p_purchase->>'total')::numeric;
begin
  if v_org is null or v_role not in ('owner','manager') then raise exception 'Not authorized to record purchase'; end if;
  if v_qty is null or v_qty<=0 or v_cost is null or v_cost<0 or v_total is null or v_total<0 then raise exception 'Invalid purchase quantity or cost'; end if;
  if abs(v_total-(v_qty*v_cost))>0.01 then raise exception 'Purchase total does not match quantity and unit cost'; end if;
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
