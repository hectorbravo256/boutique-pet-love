create table private.bpl_sales_requests(actor uuid not null, request_id uuid not null, fingerprint bytea not null, order_id bigint not null references public.orders(id), created_at timestamptz not null default now(), primary key(actor,request_id));
alter table private.bpl_sales_requests enable row level security;
revoke all on private.bpl_sales_requests from public,anon,authenticated;
create table private.bpl_sales_audit(id bigint generated always as identity primary key,actor uuid not null,order_id bigint not null references public.orders(id),action text not null,created_at timestamptz not null default now());
alter table private.bpl_sales_audit enable row level security;
revoke all on private.bpl_sales_audit from public,anon,authenticated;
alter table public.sale_exchanges enable row level security;
revoke all on public.sale_exchanges from public,anon,authenticated;
grant select on public.sale_exchanges to authenticated;
create policy bpl_admin_sale_exchanges_read on public.sale_exchanges for select to authenticated using ((select private.is_admin()));
create function private.bpl_register_external_sale(p_tipo_venta text,p_nombre text,p_rut text,p_correo text,p_telefono text,p_observacion text,p_items jsonb,p_medio_pago text,p_direccion text,p_comuna text,p_region text,p_empresa_envio text,p_costo_envio numeric,p_envio_por_pagar boolean,p_request_id uuid) returns table(order_id bigint,numero_venta bigint,total numeric) language plpgsql security definer set search_path='' as $fn$
declare
actor_id uuid := auth.uid(); digest bytea; prior private.bpl_sales_requests%rowtype;
line record; variant record; items_final jsonb:='[]'; subtotal numeric:=0; shipping numeric:=0; carrier text; collect boolean:=false; payment text; oid bigint; num bigint; total_amount numeric; paket boolean;
begin
if actor_id is null or not private.is_admin() then raise exception 'Acceso administrativo requerido' using errcode='42501'; end if;
if p_request_id is null then raise exception 'Solicitud obligatoria'; end if;
if p_tipo_venta is null or p_tipo_venta not in ('presencial','rrss') then raise exception 'Canal inválido'; end if;
if nullif(btrim(p_nombre),'') is null then raise exception 'Nombre requerido'; end if;
payment:=case when p_medio_pago='pos_tuu' then 'debito' else p_medio_pago end;
if payment is null or payment not in ('efectivo','debito','transferencia','mercado_pago') then raise exception 'Medio de pago inválido'; end if;
if p_items is null or jsonb_typeof(p_items)<>'array' then raise exception 'Detalle inválido'; end if;
if jsonb_array_length(p_items) not between 1 and 200 then raise exception 'Detalle vacío o demasiado largo'; end if;
if exists (select 1 from jsonb_array_elements(p_items) x where jsonb_typeof(x)<>'object' or coalesce(x->>'variant_id','') !~ '^[1-9][0-9]{0,17}$' or coalesce(x->>'qty','') !~ '^[1-9][0-9]{0,5}$') then raise exception 'Variante o cantidad inválida'; end if;
if (select count(distinct (x->>'variant_id')::bigint) from jsonb_array_elements(p_items) x)<>jsonb_array_length(p_items) then raise exception 'Variante repetida'; end if;
if p_tipo_venta='rrss' then
 if nullif(btrim(p_direccion),'') is null or nullif(btrim(p_comuna),'') is null or nullif(btrim(p_region),'') is null then raise exception 'Dirección, comuna y región requeridas'; end if;
 paket:=p_region in ('Región Metropolitana de Santiago','Región de Valparaíso','Región del Libertador General Bernardo O''Higgins');
 carrier:=lower(btrim(p_empresa_envio)); if carrier='blue express' then carrier:='bluexpress'; end if;
 if paket then
   if carrier is distinct from 'paket' or p_costo_envio is distinct from 3500 or p_envio_por_pagar is distinct from false then raise exception 'Envío PAKET inválido'; end if;
   shipping:=3500;
 else
   if carrier is null or carrier not in ('starken','bluexpress') or p_costo_envio is distinct from 0 or p_envio_por_pagar is distinct from true then raise exception 'Envío por pagar inválido'; end if;
   collect:=true;
 end if;
end if;
digest:=pg_catalog.sha256(pg_catalog.convert_to(jsonb_build_array(p_tipo_venta,p_nombre,p_rut,p_correo,p_telefono,p_observacion,p_items,p_medio_pago,p_direccion,p_comuna,p_region,p_empresa_envio,p_costo_envio,p_envio_por_pagar)::text,'UTF8'));
perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor_id::text||p_request_id::text,0));
select * into prior from private.bpl_sales_requests r where r.actor=actor_id and r.request_id=p_request_id;
if found then
 if prior.fingerprint<>digest then raise exception 'Solicitud reutilizada con datos distintos'; end if;
 return query select o.id,o.numero_venta,o.total from public.orders o where o.id=prior.order_id; return;
end if;
for line in select (x->>'variant_id')::bigint vid,(x->>'qty')::int qty from jsonb_array_elements(p_items) x order by 1 loop
 select pv.id,pv.product_id,pv.size,pv.stock,pv.price,p.name into variant from public.product_variants pv join public.products p on p.id=pv.product_id where pv.id=line.vid and p.active=true for update of pv;
 if not found then raise exception 'Variante inválida o inactiva'; end if;
 if variant.stock is null or variant.stock<line.qty then raise exception 'Stock insuficiente'; end if;
 if variant.price is null or variant.price<=0 then raise exception 'Precio inválido'; end if;
 subtotal:=subtotal+variant.price*line.qty;
 items_final:=items_final||jsonb_build_array(jsonb_build_object('id',variant.product_id,'variant_id',variant.id,'name',variant.name,'size',variant.size,'qty',line.qty,'price',variant.price));
end loop;
total_amount:=subtotal+shipping;
insert into public.orders(nombre,rut,correo,telefono,direccion,comuna,region,items,subtotal_productos,costo_envio,empresa_envio,envio_por_pagar,total,estado,observacion,tipo_venta,medio_pago,estado_pago,vendedor)
values(btrim(p_nombre),p_rut,p_correo,p_telefono,case when p_tipo_venta='rrss' then p_direccion end,case when p_tipo_venta='rrss' then p_comuna end,case when p_tipo_venta='rrss' then p_region end,items_final,subtotal,shipping,carrier,collect,total_amount,case when p_tipo_venta='rrss' then 'pendiente' else 'completada' end,p_observacion,p_tipo_venta,payment,'pagado','Administrador')
returning id,public.orders.numero_venta into oid,num;
for line in select (x->>'variant_id')::bigint vid,(x->>'qty')::int qty,(x->>'price')::numeric price,(x->>'id')::bigint pid from jsonb_array_elements(items_final) x order by 1 loop
 select pv.stock into variant from public.product_variants pv where pv.id=line.vid for update;
 update public.product_variants set stock=variant.stock-line.qty where id=line.vid;
 insert into public.inventory_movements(movement_type,quantity,stock_before,stock_after,sale_price,payment_method,document_number,notes,created_by,order_id,product_id,variant_id)
 values('SALE',line.qty,variant.stock,variant.stock-line.qty,line.price,payment,lpad(num::text,4,'0'),'Venta '||p_tipo_venta,actor_id::text,oid,line.pid,line.vid);
end loop;
insert into private.bpl_sales_requests(actor,request_id,fingerprint,order_id) values(actor_id,p_request_id,digest,oid);
insert into private.bpl_sales_audit(actor,order_id,action) values(actor_id,oid,'register_external_sale');
return query select oid,num,total_amount;
end; $fn$;
create function public.bpl_register_external_sale(p_tipo_venta text,p_nombre text,p_rut text,p_correo text,p_telefono text,p_observacion text,p_items jsonb,p_medio_pago text,p_direccion text,p_comuna text,p_region text,p_empresa_envio text,p_costo_envio numeric,p_envio_por_pagar boolean,p_request_id uuid) returns table(order_id bigint,numero_venta bigint,total numeric) language sql security invoker set search_path='' as $fn$ select * from private.bpl_register_external_sale(p_tipo_venta,p_nombre,p_rut,p_correo,p_telefono,p_observacion,p_items,p_medio_pago,p_direccion,p_comuna,p_region,p_empresa_envio,p_costo_envio,p_envio_por_pagar,p_request_id); $fn$;
revoke all on function private.bpl_register_external_sale(text,text,text,text,text,text,jsonb,text,text,text,text,text,numeric,boolean,uuid),public.bpl_register_external_sale(text,text,text,text,text,text,jsonb,text,text,text,text,text,numeric,boolean,uuid) from public,anon,authenticated;
grant execute on function private.bpl_register_external_sale(text,text,text,text,text,text,jsonb,text,text,text,text,text,numeric,boolean,uuid),public.bpl_register_external_sale(text,text,text,text,text,text,jsonb,text,text,text,text,text,numeric,boolean,uuid) to authenticated;
create function private.bpl_mark_order_sent(p_order_id bigint) returns boolean language plpgsql security definer set search_path='' as $fn$
declare v public.orders%rowtype;
begin
if auth.uid() is null or not private.is_admin() then raise exception 'Acceso administrativo requerido' using errcode='42501'; end if;
select * into v from public.orders where id=p_order_id for update;
if not found then raise exception 'Pedido no encontrado'; end if;
if v.estado='enviado' then return true; end if;
if v.tipo_venta not in ('rrss','online') or v.estado_pago is distinct from 'pagado' or v.estado not in ('pendiente','completada') then raise exception 'El pedido no está habilitado para despacho'; end if;
update public.orders set estado='enviado',updated_at=now() where id=p_order_id;
insert into private.bpl_sales_audit(actor,order_id,action) values(auth.uid(),p_order_id,'mark_sent');
return true;
end; $fn$;
create function public.bpl_mark_order_sent(p_order_id bigint) returns boolean language sql security invoker set search_path='' as $fn$ select private.bpl_mark_order_sent(p_order_id); $fn$;
revoke all on function private.bpl_mark_order_sent(bigint),public.bpl_mark_order_sent(bigint) from public,anon,authenticated;
grant execute on function private.bpl_mark_order_sent(bigint),public.bpl_mark_order_sent(bigint) to authenticated;