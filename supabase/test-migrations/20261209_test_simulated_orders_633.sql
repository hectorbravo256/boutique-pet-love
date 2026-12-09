
create schema if not exists bpl_test_private;
revoke all on schema bpl_test_private from public, anon, authenticated;
create table bpl_test_private.simulated_orders (
 id uuid primary key default gen_random_uuid(),
 created_at timestamptz not null default now(),
 scope_hash text not null, request_key uuid not null,
 request_body jsonb not null, items jsonb not null,
 region text not null, subtotal bigint not null check(subtotal>0),
 shipping bigint not null check(shipping>=0), total bigint not null check(total=subtotal+shipping),
 status text not null default 'pending_test_payment' check(status='pending_test_payment'),
 unique(scope_hash,request_key)
);
alter table bpl_test_private.simulated_orders enable row level security;
revoke all on bpl_test_private.simulated_orders from public,anon,authenticated;
create function bpl_test_private.create_order(p_scope text,p_key uuid,p_region text,p_items jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 h text; normalized jsonb; existing bpl_test_private.simulated_orders%rowtype;
 item jsonb; row_data record; qty integer; variant bigint; expected numeric; price numeric;
 subtotal bigint:=0; shipping bigint:=0; snapshot jsonb:='[]'; seen bigint[]:='{}';
 now_cl timestamp:=now() at time zone 'America/Santiago';
begin
 if p_scope is null or p_scope !~ '^[0-9a-f]{64}$' or p_key is null or p_key::text !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then raise exception 'invalid key' using errcode='22023'; end if;
 if p_region is null or p_region not in ('Región de Arica y Parinacota','Región de Tarapacá','Región de Antofagasta','Región de Atacama','Región de Coquimbo','Región de Valparaíso','Región Metropolitana de Santiago','Región del Libertador General Bernardo O''Higgins','Región del Maule','Región de Ñuble','Región del Biobío','Región de La Araucanía','Región de Los Ríos','Región de Los Lagos','Región de Aysén del General Carlos Ibáñez del Campo','Región de Magallanes y de la Antártica Chilena') then raise exception 'invalid region' using errcode='22023'; end if;
 if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 50 or octet_length(p_items::text)>16000 then raise exception 'invalid cart' using errcode='22023'; end if;
 for item in select value from jsonb_array_elements(p_items) loop
  if jsonb_typeof(item)<>'object' or coalesce(item->>'id','') !~ '^[1-9][0-9]{0,14}$' or coalesce(item->>'qty','') !~ '^[1-9][0-9]{0,3}$' or coalesce(item->>'price','') !~ '^[1-9][0-9]{0,9}$' then raise exception 'invalid item' using errcode='22023'; end if;
  variant:=(item->>'id')::bigint; qty:=(item->>'qty')::integer;
  if qty>1000 or variant=any(seen) then raise exception 'invalid quantity or duplicate' using errcode='22023'; end if; seen:=array_append(seen,variant);
 end loop;
 select jsonb_build_object('region',p_region,'items',jsonb_agg(jsonb_build_object('id',(value->>'id')::bigint,'qty',(value->>'qty')::integer,'price',(value->>'price')::bigint) order by (value->>'id')::bigint)) into normalized from jsonb_array_elements(p_items);
 h:=encode(sha256(convert_to('bpl-test-order:'||p_scope,'UTF8')),'hex');
 -- Serialize writes in this isolated simulation, including quota checks.
 perform pg_advisory_xact_lock(632003);
 select * into existing from bpl_test_private.simulated_orders where scope_hash=h and request_key=p_key;
 if found then
  if existing.request_body<>normalized then raise sqlstate 'PT409' using message='idempotency conflict'; end if;
  return jsonb_build_object('test',true,'order_id',existing.id,'status',existing.status,'subtotal',existing.subtotal,'shipping',existing.shipping,'total',existing.total,'payment_enabled',false,'replayed',true);
 end if;
 if (select count(*) from bpl_test_private.simulated_orders where scope_hash=h)>=30 or (select count(*) from bpl_test_private.simulated_orders)>=1000 then raise sqlstate 'PT429' using message='TEST quota reached'; end if;
 for item in select value from jsonb_array_elements(normalized->'items') loop
  variant:=(item->>'id')::bigint; qty:=(item->>'qty')::integer; expected:=(item->>'price')::numeric;
  select v.id,v.product_id,v.size,v.price,v.stock,p.name,p.active,p.discount_active,p.discount_percent,p.discount_start,p.discount_end into row_data from public.product_variants v join public.products p on p.id=v.product_id where v.id=variant;
  if not found or row_data.active is distinct from true or row_data.stock is null or row_data.stock<qty or row_data.price is null or row_data.price<=0 or row_data.price<>trunc(row_data.price) then raise sqlstate 'PT409' using message='catalog or stock changed'; end if;
  price:=round(row_data.price*(1-(case when row_data.discount_active and row_data.discount_percent between 1 and 99 and (row_data.discount_start is null or now_cl>=row_data.discount_start) and (row_data.discount_end is null or now_cl<=row_data.discount_end) then row_data.discount_percent else 0 end)::numeric/100));
  if price<>expected then raise sqlstate 'PT409' using message='price changed'; end if;
  subtotal:=subtotal+(price*qty)::bigint;
  snapshot:=snapshot||jsonb_build_array(jsonb_build_object('variant_id',variant,'product_id',row_data.product_id,'name',row_data.name,'size',row_data.size,'qty',qty,'price',price));
 end loop;
 if p_region in ('Región Metropolitana de Santiago','Región de Valparaíso','Región del Libertador General Bernardo O''Higgins') then shipping:=3500; end if;
 insert into bpl_test_private.simulated_orders(scope_hash,request_key,request_body,items,region,subtotal,shipping,total) values(h,p_key,normalized,snapshot,p_region,subtotal,shipping,subtotal+shipping) returning * into existing;
 return jsonb_build_object('test',true,'order_id',existing.id,'status',existing.status,'subtotal',existing.subtotal,'shipping',existing.shipping,'total',existing.total,'payment_enabled',false,'replayed',false);
end $$;
revoke all on function bpl_test_private.create_order(text,uuid,text,jsonb) from public,anon,authenticated;
grant usage on schema bpl_test_private to anon,authenticated;
grant execute on function bpl_test_private.create_order(text,uuid,text,jsonb) to anon,authenticated;
create function public.create_simulated_order_test(p_scope text,p_key uuid,p_region text,p_items jsonb) returns jsonb language sql security invoker set search_path='' as $$ select bpl_test_private.create_order(p_scope,p_key,p_region,p_items) $$;
revoke all on function public.create_simulated_order_test(text,uuid,text,jsonb) from public;
grant execute on function public.create_simulated_order_test(text,uuid,text,jsonb) to anon,authenticated;
