create table private.bpl_reservation_requests(actor uuid not null,operation text not null,request_id uuid not null,fingerprint bytea not null,reservation_id bigint not null references public.reservations(id),created_at timestamptz not null default now(),primary key(actor,operation,request_id));
alter table private.bpl_reservation_requests enable row level security;
revoke all on private.bpl_reservation_requests from public,anon,authenticated;
create table private.bpl_reservation_audit(id bigint generated always as identity primary key,actor uuid not null,reservation_id bigint not null references public.reservations(id),action text not null,created_at timestamptz not null default now());
alter table private.bpl_reservation_audit enable row level security;
revoke all on private.bpl_reservation_audit from public,anon,authenticated;
alter table public.reservations enable row level security;
revoke all on public.reservations from public,anon,authenticated;
grant select on public.reservations to authenticated;
create policy bpl_admin_reservations_read on public.reservations for select to authenticated using ((select private.is_admin()));
alter table public.reservation_items enable row level security;
revoke all on public.reservation_items from public,anon,authenticated;
grant select on public.reservation_items to authenticated;
create policy bpl_admin_reservations_read on public.reservation_items for select to authenticated using ((select private.is_admin()));
alter table public.reservation_payments enable row level security;
revoke all on public.reservation_payments from public,anon,authenticated;
grant select on public.reservation_payments to authenticated;
create policy bpl_admin_reservations_read on public.reservation_payments for select to authenticated using ((select private.is_admin()));
create function private.bpl_create_reservation(p_nombre text,p_rut text,p_correo text,p_telefono text,p_direccion text,p_comuna text,p_region text,p_empresa_envio text,p_envio_por_pagar boolean,p_items jsonb,p_abono numeric,p_medio_pago_abono text,p_vendedor text,p_observacion text,p_expected_total numeric,p_request_id uuid) returns public.reservations language plpgsql security definer set search_path='' as $fn$
declare result public.reservations%rowtype; prior private.bpl_reservation_requests%rowtype; digest bytea; line record; v record; reserved numeric; sub numeric:=0; ship numeric; tot numeric; pay numeric; method text; carrier text; paket boolean;
begin
 if auth.uid() is null or not private.is_admin() then raise exception 'Acceso administrativo requerido' using errcode='42501'; end if;
 if p_request_id is null then raise exception 'Solicitud obligatoria'; end if;
 digest:=pg_catalog.sha256(pg_catalog.convert_to(jsonb_build_array(p_nombre,p_rut,p_correo,p_telefono,p_direccion,p_comuna,p_region,p_empresa_envio,p_envio_por_pagar,p_items,p_abono,p_medio_pago_abono,p_vendedor,p_observacion,p_expected_total)::text,'UTF8'));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('create:'||auth.uid()::text||p_request_id::text,0));
 select * into prior from private.bpl_reservation_requests r where r.actor=auth.uid() and r.operation='create' and r.request_id=p_request_id;
 if found then
 if prior.fingerprint<>digest then raise exception 'Solicitud reutilizada con datos distintos'; end if;
 select * into result from public.reservations where id=prior.reservation_id; return result;
 end if;
 if nullif(btrim(p_nombre),'') is null or nullif(btrim(p_telefono),'') is null or nullif(btrim(p_direccion),'') is null or nullif(btrim(p_comuna),'') is null or nullif(btrim(p_region),'') is null then raise exception 'Datos obligatorios del cliente incompletos'; end if;
 if p_items is null or jsonb_typeof(p_items)<>'array' then raise exception 'Detalle inválido'; end if;
 if jsonb_array_length(p_items) not between 1 and 200 then raise exception 'Detalle vacío o demasiado largo'; end if;
 if exists(select 1 from jsonb_array_elements(p_items) x where jsonb_typeof(x)<>'object' or coalesce(x->>'variant_id','') !~ '^[1-9][0-9]{0,17}$' or coalesce(x->>'quantity','') !~ '^[1-9][0-9]{0,4}$') then raise exception 'Variante o cantidad inválida'; end if;
 if (select count(distinct (x->>'variant_id')::bigint) from jsonb_array_elements(p_items) x)<>jsonb_array_length(p_items) then raise exception 'Variante repetida'; end if;
 carrier:=lower(btrim(p_empresa_envio)); if carrier='blue express' then carrier:='bluexpress'; end if;
 paket:=p_region in ('Región Metropolitana de Santiago','Región de Valparaíso','Región del Libertador General Bernardo O''Higgins');
 if paket then
 if carrier is distinct from 'paket' or p_envio_por_pagar is distinct from false then raise exception 'Envío PAKET inválido para región'; end if; ship:=3500;
 else
 if carrier is null or carrier not in ('starken','bluexpress') or p_envio_por_pagar is distinct from true then raise exception 'Envío por pagar inválido'; end if; ship:=0;
 end if;
 pay:=p_abono;
 if pay is null or pay::text in ('NaN','Infinity','-Infinity') or pay<0 or pay<>trunc(pay) then raise exception 'Abono inválido'; end if;
 method:=lower(btrim(p_medio_pago_abono));
 if pay>0 and (method is null or method not in ('efectivo','debito','transferencia','mercado_pago')) then raise exception 'Medio de pago inválido'; end if;
 if pay=0 then method:=null; end if;
 for line in select (x->>'variant_id')::bigint vid,(x->>'quantity')::int qty from jsonb_array_elements(p_items) x order by 1 loop
 select pv.id,pv.product_id,pv.stock,pv.price,p.name into v from public.product_variants pv join public.products p on p.id=pv.product_id where pv.id=line.vid and p.active=true for update of pv;
 if not found or v.stock is null or v.stock<0 or v.price is null or v.price<=0 or v.price::text in ('NaN','Infinity','-Infinity') then raise exception 'Variante inactiva o precio/stock inválido'; end if;
 select coalesce(sum(ri.cantidad),0) into reserved from public.reservation_items ri join public.reservations r on r.id=ri.reservation_id where ri.variant_id=line.vid and r.estado in ('reservada','abono_parcial','pagada','lista_entrega');
 if v.stock>0 and line.qty>v.stock-reserved then raise exception 'Stock disponible insuficiente para reserva'; end if;
 sub:=sub+v.price*line.qty;
 end loop;
 tot:=sub+ship;
 if tot is distinct from p_expected_total then raise exception 'El total cambió; actualiza los productos'; end if;
 if pay>tot then raise exception 'Abono supera total de reserva'; end if;
 insert into public.reservations(nombre,rut,correo,telefono,direccion,comuna,region,empresa_envio,envio_por_pagar,costo_envio,subtotal_productos,total,total_abonado,medio_pago_abono,estado,vendedor,observacion)
 values(btrim(p_nombre),p_rut,p_correo,btrim(p_telefono),btrim(p_direccion),btrim(p_comuna),p_region,carrier,p_envio_por_pagar,ship,sub,tot,pay,method,case when pay=0 then 'reservada' when pay=tot then 'pagada' else 'abono_parcial' end,nullif(btrim(p_vendedor),''),p_observacion) returning * into result;
 insert into public.reservation_items(reservation_id,product_id,variant_id,producto,talla,cantidad,precio_unitario)
 select result.id,pv.product_id,pv.id,p.name,pv.size,(x->>'quantity')::integer,pv.price from jsonb_array_elements(p_items) x join public.product_variants pv on pv.id=(x->>'variant_id')::bigint join public.products p on p.id=pv.product_id;
 if pay>0 then insert into public.reservation_payments(reservation_id,monto,medio_pago,observacion,created_by) values(result.id,pay,method,'Abono inicial',auth.uid()::text); end if;
 insert into private.bpl_reservation_requests values(auth.uid(),'create',p_request_id,digest,result.id,now());
 insert into private.bpl_reservation_audit(actor,reservation_id,action) values(auth.uid(),result.id,'create');
 if pay>0 then insert into private.bpl_reservation_audit(actor,reservation_id,action) values(auth.uid(),result.id,'initial_payment'); end if;
 return result;
end; $fn$;
create function private.bpl_record_reservation_payment(p_reservation_id bigint,p_monto numeric,p_medio_pago text,p_observacion text,p_expected_balance numeric,p_request_id uuid) returns public.reservations language plpgsql security definer set search_path='' as $fn$
declare result public.reservations%rowtype; prior private.bpl_reservation_requests%rowtype; digest bytea; method text; paid numeric; 
begin
 if auth.uid() is null or not private.is_admin() then raise exception 'Acceso administrativo requerido' using errcode='42501'; end if;
 if p_request_id is null then raise exception 'Solicitud obligatoria'; end if;
 digest:=pg_catalog.sha256(pg_catalog.convert_to(jsonb_build_array(p_reservation_id,p_monto,p_medio_pago,p_observacion,p_expected_balance)::text,'UTF8'));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('payment:'||auth.uid()::text||p_request_id::text,0));
 select * into prior from private.bpl_reservation_requests r where r.actor=auth.uid() and r.operation='payment' and r.request_id=p_request_id;
 if found then
 if prior.fingerprint<>digest then raise exception 'Solicitud reutilizada con datos distintos'; end if;
 select * into result from public.reservations where id=prior.reservation_id; return result;
 end if;
 if p_monto is null or p_monto::text in ('NaN','Infinity','-Infinity') or p_monto<=0 or p_monto<>trunc(p_monto) then raise exception 'Monto inválido'; end if;
 method:=lower(btrim(p_medio_pago));
 if method is null or method not in ('efectivo','debito','transferencia','mercado_pago') then raise exception 'Medio de pago inválido'; end if;
 select * into result from public.reservations where id=p_reservation_id for update;
 if not found or result.estado not in ('reservada','abono_parcial') or result.order_id is not null then raise exception 'Reserva no admite abonos'; end if;
 select coalesce(sum(monto),0) into paid from public.reservation_payments where reservation_id=result.id;
 if paid is distinct from result.total_abonado then raise exception 'Historial de pagos inconsistente'; end if;
 if result.saldo_pendiente is distinct from p_expected_balance then raise exception 'Saldo cambió; actualiza la reserva'; end if;
 if p_monto>result.saldo_pendiente then raise exception 'Abono supera saldo pendiente'; end if;
 insert into public.reservation_payments(reservation_id,monto,medio_pago,observacion,created_by) values(result.id,p_monto,method,p_observacion,auth.uid()::text);
 update public.reservations set total_abonado=paid+p_monto,medio_pago_abono=method,estado=case when paid+p_monto=total then 'pagada' else 'abono_parcial' end,updated_at=now() where id=result.id returning * into result;
 insert into private.bpl_reservation_requests values(auth.uid(),'payment',p_request_id,digest,result.id,now());
 insert into private.bpl_reservation_audit(actor,reservation_id,action) values(auth.uid(),result.id,'payment');
 return result;
end; $fn$;
create function public.bpl_create_reservation(p_nombre text,p_rut text,p_correo text,p_telefono text,p_direccion text,p_comuna text,p_region text,p_empresa_envio text,p_envio_por_pagar boolean,p_items jsonb,p_abono numeric,p_medio_pago_abono text,p_vendedor text,p_observacion text,p_expected_total numeric,p_request_id uuid) returns public.reservations language sql security invoker set search_path='' as $fn$ select private.bpl_create_reservation(p_nombre,p_rut,p_correo,p_telefono,p_direccion,p_comuna,p_region,p_empresa_envio,p_envio_por_pagar,p_items,p_abono,p_medio_pago_abono,p_vendedor,p_observacion,p_expected_total,p_request_id); $fn$;
revoke all on function private.bpl_create_reservation(text,text,text,text,text,text,text,text,boolean,jsonb,numeric,text,text,text,numeric,uuid),public.bpl_create_reservation(text,text,text,text,text,text,text,text,boolean,jsonb,numeric,text,text,text,numeric,uuid) from public,anon,authenticated;
grant execute on function private.bpl_create_reservation(text,text,text,text,text,text,text,text,boolean,jsonb,numeric,text,text,text,numeric,uuid),public.bpl_create_reservation(text,text,text,text,text,text,text,text,boolean,jsonb,numeric,text,text,text,numeric,uuid) to authenticated;
create function public.bpl_record_reservation_payment(p_reservation_id bigint,p_monto numeric,p_medio_pago text,p_observacion text,p_expected_balance numeric,p_request_id uuid) returns public.reservations language sql security invoker set search_path='' as $fn$ select private.bpl_record_reservation_payment(p_reservation_id,p_monto,p_medio_pago,p_observacion,p_expected_balance,p_request_id); $fn$;
revoke all on function private.bpl_record_reservation_payment(bigint,numeric,text,text,numeric,uuid),public.bpl_record_reservation_payment(bigint,numeric,text,text,numeric,uuid) from public,anon,authenticated;
grant execute on function private.bpl_record_reservation_payment(bigint,numeric,text,text,numeric,uuid),public.bpl_record_reservation_payment(bigint,numeric,text,text,numeric,uuid) to authenticated;
CREATE FUNCTION private.bpl_convert_reservation(p_reservation_id bigint)
 RETURNS TABLE(reservation_id bigint, numero_reserva bigint, order_id bigint, numero_venta bigint, total numeric, estado text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_reservation public.reservations%ROWTYPE;
  v_order_id BIGINT;
  v_numero_venta BIGINT;
  v_item RECORD;
  v_stock_before INTEGER;
  v_stock_after INTEGER;
  v_medio_pago TEXT;
  v_items_final JSONB := '[]'::jsonb;
  v_observacion TEXT;
  v_payment_summary TEXT;
BEGIN
  if auth.uid() is null or not private.is_admin() then raise exception 'Acceso administrativo requerido' using errcode='42501'; end if;

  SELECT * INTO v_reservation FROM public.reservations WHERE id = p_reservation_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'La reserva % no existe.', p_reservation_id; END IF;
  IF v_reservation.estado='convertida' AND v_reservation.order_id IS NOT NULL THEN
    RETURN QUERY SELECT v_reservation.id,v_reservation.numero_reserva,o.id,o.numero_venta,o.total,'convertida'::text FROM public.orders o WHERE o.id=v_reservation.order_id; RETURN;
  END IF;
  IF v_reservation.estado NOT IN ('pagada','lista_entrega') THEN RAISE EXCEPTION 'La reserva % no puede convertirse porque está en estado "%".', v_reservation.numero_reserva, v_reservation.estado; END IF;
  IF v_reservation.order_id IS NOT NULL THEN RAISE EXCEPTION 'La reserva % ya está vinculada a una venta.', v_reservation.numero_reserva; END IF;
  IF v_reservation.saldo_pendiente IS DISTINCT FROM 0 THEN RAISE EXCEPTION 'La reserva % aún tiene un saldo pendiente de $%. Debe quedar totalmente pagada antes de convertirla.', v_reservation.numero_reserva, round(v_reservation.saldo_pendiente); END IF;
  IF v_reservation.total_abonado IS DISTINCT FROM (SELECT coalesce(sum(rp.monto),0) FROM public.reservation_payments rp WHERE rp.reservation_id=v_reservation.id) OR v_reservation.total IS DISTINCT FROM v_reservation.total_abonado THEN RAISE EXCEPTION 'Pagos inconsistentes'; END IF;
  IF v_reservation.subtotal_productos IS DISTINCT FROM (SELECT coalesce(sum(ri.subtotal),0) FROM public.reservation_items ri WHERE ri.reservation_id=v_reservation.id) OR v_reservation.total IS DISTINCT FROM v_reservation.subtotal_productos+v_reservation.costo_envio THEN RAISE EXCEPTION 'Detalle inconsistente'; END IF;
  IF EXISTS(SELECT 1 FROM public.reservation_items ri WHERE ri.reservation_id=v_reservation.id GROUP BY ri.variant_id HAVING count(*)>1) THEN RAISE EXCEPTION 'Variantes repetidas'; END IF;
  IF v_reservation.total <= 0 THEN RAISE EXCEPTION 'La reserva % tiene un total inválido.', v_reservation.numero_reserva; END IF;

  IF v_reservation.envio_por_pagar THEN
    IF lower(trim(COALESCE(v_reservation.empresa_envio,''))) NOT IN ('starken','bluexpress') THEN RAISE EXCEPTION 'La reserva % tiene un transportista inválido para envío por pagar.', v_reservation.numero_reserva; END IF;
  ELSE
    IF lower(trim(COALESCE(v_reservation.empresa_envio,''))) <> 'paket' THEN RAISE EXCEPTION 'La reserva % tiene una empresa de envío inválida.', v_reservation.numero_reserva; END IF;
    IF v_reservation.costo_envio <> 3500 THEN RAISE EXCEPTION 'La reserva % tiene un costo PAKET inválido.', v_reservation.numero_reserva; END IF;
  END IF;

  SELECT lower(trim(rp.medio_pago)) INTO v_medio_pago
  FROM public.reservation_payments rp WHERE rp.reservation_id=v_reservation.id
  ORDER BY rp.created_at DESC,rp.id DESC LIMIT 1;
  IF v_medio_pago IS NULL THEN v_medio_pago=lower(trim(COALESCE(v_reservation.medio_pago_abono,''))); END IF;
  IF v_medio_pago NOT IN ('efectivo','debito','transferencia','mercado_pago') THEN RAISE EXCEPTION 'La reserva % no tiene un medio de pago válido para generar la venta.', v_reservation.numero_reserva; END IF;

  IF NOT EXISTS (SELECT 1 FROM public.reservation_items ri WHERE ri.reservation_id=v_reservation.id) THEN RAISE EXCEPTION 'La reserva % no contiene productos.', v_reservation.numero_reserva; END IF;

  FOR v_item IN
    SELECT ri.id,ri.product_id,ri.variant_id,ri.producto,ri.talla,ri.cantidad,ri.precio_unitario,ri.subtotal,pv.stock
    FROM public.reservation_items ri JOIN public.product_variants pv ON pv.id=ri.variant_id
    WHERE ri.reservation_id=v_reservation.id ORDER BY ri.variant_id FOR UPDATE OF pv
  LOOP
    IF v_item.cantidad<=0 THEN RAISE EXCEPTION 'La reserva % contiene una cantidad inválida para "%".',v_reservation.numero_reserva,v_item.producto; END IF;
    IF COALESCE(v_item.stock,0)<v_item.cantidad THEN RAISE EXCEPTION 'Stock insuficiente para "%", talla %. Disponible: %. Solicitado: %.',v_item.producto,v_item.talla,COALESCE(v_item.stock,0),v_item.cantidad; END IF;
    v_items_final:=v_items_final||jsonb_build_array(jsonb_build_object('id',v_item.product_id,'variant_id',v_item.variant_id,'name',v_item.producto,'size',v_item.talla,'qty',v_item.cantidad,'price',v_item.precio_unitario));
  END LOOP;

  SELECT string_agg(rp.medio_pago||': $'||to_char(rp.monto,'FM999G999G999'),' | ' ORDER BY rp.created_at,rp.id) INTO v_payment_summary
  FROM public.reservation_payments rp WHERE rp.reservation_id=v_reservation.id;

  v_observacion:='Venta generada desde reserva #'||v_reservation.numero_reserva
    ||CASE WHEN NULLIF(trim(COALESCE(v_reservation.observacion,'')),'') IS NOT NULL THEN ' | '||trim(v_reservation.observacion) ELSE '' END
    ||CASE WHEN NULLIF(trim(COALESCE(v_payment_summary,'')),'') IS NOT NULL THEN ' | Pagos reserva: '||v_payment_summary ELSE '' END;

  INSERT INTO public.orders (
    nombre,rut,correo,telefono,direccion,comuna,region,items,subtotal_productos,costo_envio,empresa_envio,envio_por_pagar,total,estado,observacion,tipo_venta,medio_pago,estado_pago,vendedor
  ) VALUES (
    v_reservation.nombre,v_reservation.rut,v_reservation.correo,v_reservation.telefono,v_reservation.direccion,v_reservation.comuna,v_reservation.region,v_items_final,v_reservation.subtotal_productos,v_reservation.costo_envio,lower(trim(v_reservation.empresa_envio)),v_reservation.envio_por_pagar,v_reservation.total,
    'pendiente',v_observacion,'rrss',v_medio_pago,'pagado',v_reservation.vendedor
  )
  RETURNING public.orders.id,public.orders.numero_venta INTO v_order_id,v_numero_venta;

  FOR v_item IN
    SELECT ri.product_id,ri.variant_id,ri.producto,ri.talla,ri.cantidad,ri.precio_unitario
    FROM public.reservation_items ri WHERE ri.reservation_id=v_reservation.id ORDER BY ri.variant_id
  LOOP
    SELECT pv.stock INTO v_stock_before FROM public.product_variants pv WHERE pv.id=v_item.variant_id FOR UPDATE;
    IF COALESCE(v_stock_before,0)<v_item.cantidad THEN RAISE EXCEPTION 'El stock cambió durante la conversión para "%", talla %. Disponible: %. Solicitado: %.',v_item.producto,v_item.talla,COALESCE(v_stock_before,0),v_item.cantidad; END IF;
    v_stock_after:=v_stock_before-v_item.cantidad;
    UPDATE public.product_variants SET stock=v_stock_after WHERE id=v_item.variant_id;
    INSERT INTO public.inventory_movements (
      movement_type,quantity,stock_before,stock_after,sale_price,payment_method,document_number,notes,created_by,order_id,product_id,variant_id
    ) VALUES (
      'SALE',v_item.cantidad,v_stock_before,v_stock_after,v_item.precio_unitario,v_medio_pago,LPAD(v_numero_venta::TEXT,4,'0'),
      'Venta desde reserva #'||v_reservation.numero_reserva||' - '||COALESCE(v_item.talla,''),auth.uid()::text,v_order_id,v_item.product_id,v_item.variant_id
    );
  END LOOP;

  UPDATE public.reservations SET estado='convertida',order_id=v_order_id,updated_at=now() WHERE id=v_reservation.id;

  INSERT INTO private.bpl_reservation_audit(actor,reservation_id,action) VALUES(auth.uid(),v_reservation.id,'convert');
  INSERT INTO private.bpl_sales_audit(actor,order_id,action) VALUES(auth.uid(),v_order_id,'reservation_conversion');
  RETURN QUERY SELECT v_reservation.id,v_reservation.numero_reserva,v_order_id,v_numero_venta,v_reservation.total,'convertida'::TEXT;
END;
$function$
;
create function public.bpl_convert_reservation(p_reservation_id bigint) returns table(reservation_id bigint,numero_reserva bigint,order_id bigint,numero_venta bigint,total numeric,estado text) language sql security invoker set search_path='' as $fn$ select * from private.bpl_convert_reservation(p_reservation_id); $fn$;
revoke all on function private.bpl_convert_reservation(bigint),public.bpl_convert_reservation(bigint) from public,anon,authenticated;
grant execute on function private.bpl_convert_reservation(bigint),public.bpl_convert_reservation(bigint) to authenticated;