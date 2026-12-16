
create table private.bpl_repair_requests (
 actor uuid not null, operation text not null check(operation in ('send','return')),
 request_id uuid not null, fingerprint bytea not null, repair_id bigint not null references public.inventory_repairs(id), result jsonb not null, created_at timestamptz not null default now(),
 primary key(actor,operation,request_id)
);
alter table private.bpl_repair_requests enable row level security;
revoke all on private.bpl_repair_requests from public,anon,authenticated;
create function private.bpl_send_repair(p_supplier text,p_reason text,p_observation text,p_items jsonb,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare prior private.bpl_repair_requests%rowtype; fp bytea; rid bigint; num text; x record; v public.product_variants%rowtype; total integer:=0; result jsonb; seqnum text;
begin
 if auth.uid() is null or not private.is_admin() then raise exception 'Acceso administrativo requerido' using errcode='42501'; end if;
 if p_request_id is null then raise exception 'Solicitud obligatoria'; end if;
 fp:=pg_catalog.sha256(pg_catalog.convert_to(jsonb_build_array(p_supplier,p_reason,p_observation,p_items)::text,'UTF8'));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('repair-send:'||auth.uid()::text||p_request_id::text,0));
 select * into prior from private.bpl_repair_requests where actor=auth.uid() and operation='send' and request_id=p_request_id;
 if found then if prior.fingerprint<>fp then raise exception 'Solicitud reutilizada con datos distintos'; end if; return prior.result; end if;
 if nullif(btrim(p_reason),'') is null then raise exception 'Motivo obligatorio'; end if;
 if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Detalle inválido'; end if;
 if jsonb_array_length(p_items) not between 1 and 200 then raise exception 'Debe indicar entre 1 y 200 líneas'; end if;
 if exists(select 1 from jsonb_array_elements(p_items) j where jsonb_typeof(j) <> 'object' or coalesce(j->>'quantity','') !~ '^[1-9][0-9]{0,8}$' or coalesce(j->>'variant_id','') !~ '^[1-9][0-9]{0,17}$' or coalesce(j->>'product_id','') !~ '^[1-9][0-9]{0,17}$') then raise exception 'Detalle o cantidad inválida'; end if;
 if exists(select 1 from jsonb_array_elements(p_items) j group by (j->>'variant_id')::bigint having count(*)>1) then raise exception 'Variantes duplicadas'; end if;
 seqnum:=nextval('public.inventory_repairs_number_seq'::regclass)::text;
 num:='REP-'||lpad(seqnum,greatest(4,length(seqnum)),'0');
 insert into public.inventory_repairs(repair_number,status,supplier,reason,observation,created_by)
 values(num,'EN_REPARACION',nullif(btrim(p_supplier),''),btrim(p_reason),nullif(btrim(p_observation),''),auth.uid()::text) returning id into rid;
 for x in select (j->>'variant_id')::bigint vid,(j->>'product_id')::bigint pid,(j->>'quantity')::integer qty,j->>'observation' obs from jsonb_array_elements(p_items) j order by 1 loop
  select * into v from public.product_variants where id=x.vid and product_id=x.pid for update;
  if not found then raise exception 'Variante no corresponde al producto'; end if;
  if v.stock is null or v.stock<x.qty then raise exception 'Stock insuficiente para variante %',x.vid; end if;
  update public.product_variants set stock=v.stock-x.qty where id=v.id;
  insert into public.inventory_repair_items(repair_id,product_id,variant_id,quantity_sent,observation) values(rid,x.pid,x.vid,x.qty,nullif(btrim(x.obs),''));
  insert into public.inventory_movements(movement_type,quantity,stock_before,stock_after,document_number,notes,created_by,product_id,variant_id)
  values('ADJUSTMENT',-x.qty,v.stock,v.stock-x.qty,num,'Reparación '||num||' - envío a reparación - '||coalesce(v.size,''),auth.uid()::text,x.pid,x.vid);
  total:=total+x.qty;
 end loop;
 result:=jsonb_build_object('repair_id',rid,'repair_number',num,'status','EN_REPARACION','total_items',total);
 insert into private.bpl_repair_requests(actor,operation,request_id,fingerprint,repair_id,result) values(auth.uid(),'send',p_request_id,fp,rid,result);
 return result;
end; $$;
create function private.bpl_return_repair(p_repair_id bigint,p_items jsonb,p_observation text,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare prior private.bpl_repair_requests%rowtype; fp bytea; r public.inventory_repairs%rowtype; i public.inventory_repair_items%rowtype; v public.product_variants%rowtype; x record; returned integer; pending integer; result jsonb;
begin
 if auth.uid() is null or not private.is_admin() then raise exception 'Acceso administrativo requerido' using errcode='42501'; end if;
 if p_request_id is null then raise exception 'Solicitud obligatoria'; end if;
 fp:=pg_catalog.sha256(pg_catalog.convert_to(jsonb_build_array(p_repair_id,p_items,p_observation)::text,'UTF8'));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('repair-return:'||auth.uid()::text||p_request_id::text,0));
 select * into prior from private.bpl_repair_requests where actor=auth.uid() and operation='return' and request_id=p_request_id;
 if found then if prior.fingerprint<>fp then raise exception 'Solicitud reutilizada con datos distintos'; end if; return prior.result; end if;
 if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Detalle inválido'; end if;
 if jsonb_array_length(p_items) not between 1 and 200 then raise exception 'Debe indicar entre 1 y 200 líneas'; end if;
 if exists(select 1 from jsonb_array_elements(p_items) j where jsonb_typeof(j)<>'object' or coalesce(j->>'quantity','') !~ '^[1-9][0-9]{0,8}$' or coalesce(j->>'item_id','') !~ '^[1-9][0-9]{0,17}$' or coalesce(j->>'expected_pending','') !~ '^[1-9][0-9]{0,8}$') then raise exception 'Detalle o cantidad inválida'; end if;
 if exists(select 1 from jsonb_array_elements(p_items) j group by (j->>'item_id')::bigint having count(*)>1) then raise exception 'Líneas duplicadas'; end if;
 select * into r from public.inventory_repairs where id=p_repair_id for update;
 if not found or r.status not in ('EN_REPARACION','PARCIAL') then raise exception 'Reparación no admite reingreso'; end if;
 if exists(select 1 from jsonb_array_elements(p_items) j left join public.inventory_repair_items ri on ri.id=(j->>'item_id')::bigint and ri.repair_id=r.id where ri.id is null) then raise exception 'Línea ajena a la reparación'; end if;
 for x in select ri.id,(j->>'quantity')::integer qty,(j->>'expected_pending')::integer expected from jsonb_array_elements(p_items) j join public.inventory_repair_items ri on ri.id=(j->>'item_id')::bigint order by ri.variant_id loop
  select * into i from public.inventory_repair_items where id=x.id and repair_id=r.id for update;
  if i.quantity_sent-i.quantity_returned<>x.expected then raise exception 'Saldo cambió; actualice la reparación'; end if;
  if x.qty>i.quantity_sent-i.quantity_returned then raise exception 'Reingreso supera lo pendiente'; end if;
  select * into v from public.product_variants where id=i.variant_id and product_id=i.product_id for update;
  if not found or v.stock is null or v.stock<0 then raise exception 'Variante o stock inválido'; end if;
  update public.product_variants set stock=v.stock+x.qty where id=v.id;
  update public.inventory_repair_items set quantity_returned=quantity_returned+x.qty where id=i.id;
  insert into public.inventory_movements(movement_type,quantity,stock_before,stock_after,document_number,notes,created_by,product_id,variant_id)
  values('ADJUSTMENT',x.qty,v.stock,v.stock+x.qty,r.repair_number,'Reparación '||r.repair_number||' - reingreso'||coalesce(' - '||nullif(btrim(p_observation),''),'')||' - '||coalesce(v.size,''),auth.uid()::text,i.product_id,i.variant_id);
 end loop;
 select sum(quantity_returned),sum(quantity_sent-quantity_returned) into returned,pending from public.inventory_repair_items where repair_id=r.id;
 update public.inventory_repairs set status=case when pending=0 then 'REINGRESADO' else 'PARCIAL' end,completed_at=case when pending=0 then now() else null end where id=r.id returning * into r;
 result:=jsonb_build_object('repair_id',r.id,'repair_number',r.repair_number,'status',r.status,'total_returned',returned,'total_pending',pending);
 insert into private.bpl_repair_requests(actor,operation,request_id,fingerprint,repair_id,result) values(auth.uid(),'return',p_request_id,fp,r.id,result);
 return result;
end; $$;
create function public.bpl_send_repair(p_supplier text,p_reason text,p_observation text,p_items jsonb,p_request_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select private.bpl_send_repair(p_supplier,p_reason,p_observation,p_items,p_request_id); $$;
create function public.bpl_return_repair(p_repair_id bigint,p_items jsonb,p_observation text,p_request_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select private.bpl_return_repair(p_repair_id,p_items,p_observation,p_request_id); $$;
revoke all on function private.bpl_send_repair(text,text,text,jsonb,uuid),public.bpl_send_repair(text,text,text,jsonb,uuid),private.bpl_return_repair(bigint,jsonb,text,uuid),public.bpl_return_repair(bigint,jsonb,text,uuid) from public,anon,authenticated;
grant execute on function private.bpl_send_repair(text,text,text,jsonb,uuid),public.bpl_send_repair(text,text,text,jsonb,uuid),private.bpl_return_repair(bigint,jsonb,text,uuid),public.bpl_return_repair(bigint,jsonb,text,uuid) to authenticated;
