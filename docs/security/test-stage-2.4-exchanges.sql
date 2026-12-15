create table private.bpl_exchange_requests(actor uuid not null,request_id uuid not null,fingerprint bytea not null,exchange_id uuid not null references public.sale_exchanges(id),created_at timestamptz not null default now(),primary key(actor,request_id));
alter table private.bpl_exchange_requests enable row level security;
revoke all on private.bpl_exchange_requests from public,anon,authenticated;
create function private.bpl_register_exchange(p_order_id bigint,p_return_variant_id bigint,p_return_qty integer,p_replacement_variant_id bigint,p_replacement_qty integer,p_observation text,p_payment_method text,p_payment_status text,p_expected_items jsonb,p_expected_difference numeric,p_request_id uuid) returns public.sale_exchanges language plpgsql security definer set search_path='' as $fn$
declare
 actor_id uuid:=auth.uid(); digest bytea; prior private.bpl_exchange_requests%rowtype; ord public.orders%rowtype; ret public.product_variants%rowtype; rep public.product_variants%rowtype;
 result public.sale_exchanges%rowtype; new_items jsonb:='[]'; item jsonb; vid bigint; qty int; remaining int; take_qty int; item_price numeric; original_subtotal numeric:=0; credit numeric:=0; diff numeric; rep_name text; rep_active boolean; paid_method text;
begin
 if actor_id is null or not private.is_admin() then raise exception 'Acceso administrativo requerido' using errcode='42501'; end if;
 if p_request_id is null or p_order_id is null or p_return_variant_id is null or p_replacement_variant_id is null or p_return_variant_id=p_replacement_variant_id then raise exception 'Solicitud o variantes inválidas'; end if;
 if p_return_qty is null or p_replacement_qty is null or p_return_qty not between 1 and 10000 or p_replacement_qty not between 1 and 10000 then raise exception 'Cantidades inválidas'; end if;
 if length(coalesce(p_observation,''))>1000 then raise exception 'Observación demasiado extensa'; end if;
 if p_expected_difference is null or p_expected_items is null then raise exception 'Debe confirmar el detalle y la diferencia'; end if;
 digest:=pg_catalog.sha256(pg_catalog.convert_to(jsonb_build_array(p_order_id,p_return_variant_id,p_return_qty,p_replacement_variant_id,p_replacement_qty,p_observation,p_payment_method,p_payment_status,p_expected_items,p_expected_difference)::text,'UTF8'));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('exchange:'||actor_id::text||p_request_id::text,0));
 select * into prior from private.bpl_exchange_requests r where r.actor=actor_id and r.request_id=p_request_id;
 if found then
  if prior.fingerprint<>digest then raise exception 'Solicitud reutilizada con otros datos'; end if;
  select * into result from public.sale_exchanges where id=prior.exchange_id; return result;
 end if;
 select * into ord from public.orders where id=p_order_id for update;
 if not found then raise exception 'Venta no encontrada'; end if;
 if ord.estado_pago is distinct from 'pagado' or lower(coalesce(ord.estado,'')) in ('anulado','cancelado','rechazado') then raise exception 'Solo se admiten ventas pagadas y vigentes'; end if;
 if ord.items is distinct from p_expected_items then raise exception 'La venta cambió; recarga el detalle antes de continuar'; end if;
 if jsonb_typeof(ord.items) is distinct from 'array' or jsonb_array_length(ord.items)=0 then raise exception 'Detalle no válido'; end if;
 if exists(select 1 from public.sale_exchanges e where e.order_id=ord.id and e.payment_status='pending' and e.additional_payment>0) then raise exception 'Registra primero el cobro pendiente de esta venta'; end if;
 -- Todas las operaciones bloquean la venta primero y luego las variantes en orden estable.
 perform pv.id from public.product_variants pv where pv.id in(p_return_variant_id,p_replacement_variant_id) order by pv.id for update;
 select * into ret from public.product_variants where id=p_return_variant_id;
 if not found or ret.stock is null then raise exception 'Variante devuelta inválida'; end if;
 select * into rep from public.product_variants where id=p_replacement_variant_id;
 if not found or rep.stock is null or rep.stock<p_replacement_qty then raise exception 'Stock insuficiente para el reemplazo'; end if;
 select name,active into rep_name,rep_active from public.products where id=rep.product_id;
 if rep_active is distinct from true or rep.price is null or rep.price<=0 then raise exception 'Producto de reemplazo inactivo o precio inválido'; end if;
 remaining:=p_return_qty;
 for item in select value from jsonb_array_elements(ord.items) loop
  vid:=coalesce(item->>'variant_id',item->>'product_variant_id',item->>'variantId')::bigint;
  qty:=(item->>'qty')::integer; item_price:=(item->>'price')::numeric;
  if vid is null or qty is null or qty<=0 or item_price is null or item_price<0 or item_price::text in ('NaN','Infinity','-Infinity') then raise exception 'Detalle histórico requiere revisión'; end if;
  original_subtotal:=original_subtotal+qty*item_price;
  if vid=p_return_variant_id and remaining>0 then
   take_qty:=least(remaining,qty); remaining:=remaining-take_qty; credit:=credit+take_qty*item_price; qty:=qty-take_qty;
   if qty>0 then new_items:=new_items||jsonb_build_array(jsonb_set(item,'{qty}',to_jsonb(qty))); end if;
  else new_items:=new_items||jsonb_build_array(item); end if;
 end loop;
 if remaining<>0 then raise exception 'Cantidad devuelta superior a la registrada en la venta'; end if;
 if not exists(select 1 from public.sale_exchanges where order_id=ord.id) and (original_subtotal is distinct from ord.total-coalesce(ord.costo_envio,0)) then raise exception 'Venta con descuentos o importes históricos que requieren revisión manual'; end if;
 diff:=rep.price*p_replacement_qty-credit;
 if diff is distinct from p_expected_difference then raise exception 'La diferencia cambió; recarga antes de continuar'; end if;
 if diff>0 then
   if p_payment_status is null or p_payment_status not in ('pending','paid') then raise exception 'Estado del cobro inválido'; end if;
   if p_payment_status='paid' then
    if p_payment_method is null or p_payment_method not in ('Efectivo','Transferencia','Débito','Crédito','Mercado Pago','Otro') then raise exception 'Medio de pago inválido'; end if;
    paid_method:=p_payment_method;
   elsif p_payment_method is not null then raise exception 'No indique método en cobro pendiente'; end if;
 elsif p_payment_status is distinct from 'not_required' or p_payment_method is not null then raise exception 'El cambio no requiere cobro'; end if;
 new_items:=new_items||jsonb_build_array(jsonb_build_object('id',rep.product_id,'product_id',rep.product_id,'variant_id',rep.id,'name',rep_name,'size',rep.size,'qty',p_replacement_qty,'price',rep.price));
 update public.product_variants set stock=ret.stock+p_return_qty where id=ret.id;
 update public.product_variants set stock=rep.stock-p_replacement_qty where id=rep.id;
 insert into public.sale_exchanges(order_id,return_variant_id,return_qty,replacement_variant_id,replacement_qty,price_difference,observation,created_by,additional_payment,payment_method,payment_status)
 values(ord.id,ret.id,p_return_qty,rep.id,p_replacement_qty,diff,nullif(btrim(p_observation),''),actor_id::text,greatest(diff,0),paid_method,p_payment_status) returning * into result;
 insert into public.inventory_movements(movement_type,quantity,stock_before,stock_after,sale_price,document_number,notes,created_by,order_id,product_id,variant_id) values
 ('RETURN',p_return_qty,ret.stock,ret.stock+p_return_qty,credit/p_return_qty,ord.numero_venta::text,'Cambio '||result.id::text||' - devolución',actor_id::text,ord.id,ret.product_id,ret.id),
 ('EXCHANGE',p_replacement_qty,rep.stock,rep.stock-p_replacement_qty,rep.price,ord.numero_venta::text,'Cambio '||result.id::text||' - entrega',actor_id::text,ord.id,rep.product_id,rep.id);
 update public.orders set items=new_items,updated_at=now() where id=ord.id;
 insert into private.bpl_exchange_requests(actor,request_id,fingerprint,exchange_id) values(actor_id,p_request_id,digest,result.id);
 insert into private.bpl_sales_audit(actor,order_id,action) values(actor_id,ord.id,'exchange:'||result.id::text);
 if result.payment_status='paid' then insert into private.bpl_sales_audit(actor,order_id,action) values(actor_id,ord.id,'exchange_payment:'||result.id::text); end if;
 return result;
end; $fn$;
create function public.bpl_register_exchange(p_order_id bigint,p_return_variant_id bigint,p_return_qty integer,p_replacement_variant_id bigint,p_replacement_qty integer,p_observation text,p_payment_method text,p_payment_status text,p_expected_items jsonb,p_expected_difference numeric,p_request_id uuid) returns public.sale_exchanges language sql security invoker set search_path='' as $fn$ select private.bpl_register_exchange(p_order_id,p_return_variant_id,p_return_qty,p_replacement_variant_id,p_replacement_qty,p_observation,p_payment_method,p_payment_status,p_expected_items,p_expected_difference,p_request_id); $fn$;
revoke all on function private.bpl_register_exchange(bigint,bigint,integer,bigint,integer,text,text,text,jsonb,numeric,uuid),public.bpl_register_exchange(bigint,bigint,integer,bigint,integer,text,text,text,jsonb,numeric,uuid) from public,anon,authenticated;
grant execute on function private.bpl_register_exchange(bigint,bigint,integer,bigint,integer,text,text,text,jsonb,numeric,uuid),public.bpl_register_exchange(bigint,bigint,integer,bigint,integer,text,text,text,jsonb,numeric,uuid) to authenticated;
create function private.bpl_record_exchange_payment(p_exchange_id uuid,p_payment_method text,p_expected_amount numeric) returns public.sale_exchanges language plpgsql security definer set search_path='' as $fn$
declare v public.sale_exchanges%rowtype; oid bigint;
begin
 if auth.uid() is null or not private.is_admin() then raise exception 'Acceso administrativo requerido' using errcode='42501'; end if;
 if p_payment_method is null or p_payment_method not in ('Efectivo','Transferencia','Débito','Crédito','Mercado Pago','Otro') then raise exception 'Medio de pago inválido'; end if;
 select order_id into oid from public.sale_exchanges where id=p_exchange_id;
 if not found then raise exception 'Cambio no encontrado'; end if;
 perform id from public.orders where id=oid for update;
 select * into v from public.sale_exchanges where id=p_exchange_id for update;
 if not found or v.additional_payment<=0 or v.additional_payment is distinct from p_expected_amount then raise exception 'Monto de cobro inválido o modificado'; end if;
 if v.payment_status='paid' then
  if v.payment_method is distinct from p_payment_method then raise exception 'Cobro ya pagado con otro medio'; end if;
  return v;
 end if;
 if v.payment_status is distinct from 'pending' then raise exception 'El cobro no está pendiente'; end if;
 if not exists(select 1 from public.orders where id=oid and estado_pago='pagado' and lower(coalesce(estado,'')) not in ('anulado','cancelado','rechazado')) then raise exception 'Venta no vigente'; end if;
 update public.sale_exchanges set payment_status='paid',payment_method=p_payment_method where id=v.id returning * into v;
 insert into private.bpl_sales_audit(actor,order_id,action) values(auth.uid(),oid,'exchange_payment:'||v.id::text);
 return v;
end; $fn$;
create function public.bpl_record_exchange_payment(p_exchange_id uuid,p_payment_method text,p_expected_amount numeric) returns public.sale_exchanges language sql security invoker set search_path='' as $fn$ select private.bpl_record_exchange_payment(p_exchange_id,p_payment_method,p_expected_amount); $fn$;
revoke all on function private.bpl_record_exchange_payment(uuid,text,numeric),public.bpl_record_exchange_payment(uuid,text,numeric) from public,anon,authenticated;
grant execute on function private.bpl_record_exchange_payment(uuid,text,numeric),public.bpl_record_exchange_payment(uuid,text,numeric) to authenticated;