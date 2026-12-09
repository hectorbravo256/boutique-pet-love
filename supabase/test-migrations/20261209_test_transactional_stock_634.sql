
-- TEST ONLY. Independent inventory; never updates public.product_variants.
create table bpl_test_private.stock_634 (
 variant_id bigint primary key, initial_stock integer not null check(initial_stock>=0)
);
insert into bpl_test_private.stock_634 select id,stock from public.product_variants where stock>=0;
create table bpl_test_private.reservations_634 (
 order_id uuid primary key references bpl_test_private.simulated_orders(id),
 state text not null check(state in ('reserved','paid_test','cancelled','expired')),
 expires_at timestamptz not null
);
alter table bpl_test_private.stock_634 enable row level security;
alter table bpl_test_private.reservations_634 enable row level security;
revoke all on bpl_test_private.stock_634,bpl_test_private.reservations_634 from public,anon,authenticated;
create function bpl_test_private.available_634(p_variant bigint) returns bigint language sql stable security definer set search_path='' as $$
 select s.initial_stock-coalesce((select sum((i->>'qty')::bigint) from bpl_test_private.reservations_634 r join bpl_test_private.simulated_orders o on o.id=r.order_id cross join lateral jsonb_array_elements(o.items) i where (i->>'variant_id')::bigint=s.variant_id and (r.state='paid_test' or (r.state='reserved' and r.expires_at>statement_timestamp()))),0)
 from bpl_test_private.stock_634 s where s.variant_id=p_variant
$$;
create function bpl_test_private.reserve_order_634(p_scope text,p_key uuid,p_region text,p_items jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare d jsonb; o uuid; r bpl_test_private.reservations_634%rowtype; i jsonb; available bigint;
begin
 perform pg_advisory_xact_lock(632003);
 update bpl_test_private.reservations_634 set state='expired' where state='reserved' and expires_at<=clock_timestamp();
 d:=bpl_test_private.create_order(p_scope,p_key,p_region,p_items);
 o:=(d->>'order_id')::uuid;
 select * into r from bpl_test_private.reservations_634 where order_id=o;
 if not found then
  for i in select value from jsonb_array_elements(p_items) loop
   available:=bpl_test_private.available_634((i->>'id')::bigint);
   if available is null or available<(i->>'qty')::integer then raise sqlstate 'PT409' using message='insufficient simulated stock'; end if;
  end loop;
  insert into bpl_test_private.reservations_634 values(o,'reserved',clock_timestamp()+interval '15 minutes') returning * into r;
 end if;
 return d||jsonb_build_object('stock_state',r.state,'expires_at',r.expires_at);
end $$;
create or replace function public.create_simulated_order_test(p_scope text,p_key uuid,p_region text,p_items jsonb) returns jsonb language sql security invoker set search_path='' as $$ select bpl_test_private.reserve_order_634(p_scope,p_key,p_region,p_items) $$;
create function bpl_test_private.stock_action_634(p_scope text,p_order uuid,p_action text) returns jsonb language plpgsql security definer set search_path='' as $$
declare r bpl_test_private.reservations_634%rowtype; h text; replay boolean:=false;
begin
 if p_scope is null or p_scope !~ '^[0-9a-f]{64}$' or p_order is null or p_action is null or p_action not in ('confirm','cancel','status') then raise sqlstate '22023' using message='invalid request'; end if;
 h:=encode(sha256(convert_to('bpl-test-order:'||p_scope,'UTF8')),'hex');
 perform pg_advisory_xact_lock(632003);
 if not exists(select 1 from bpl_test_private.simulated_orders where id=p_order and scope_hash=h) then raise sqlstate 'PT404' using message='order not found'; end if;
 update bpl_test_private.reservations_634 set state='expired' where state='reserved' and expires_at<=clock_timestamp();
 select * into r from bpl_test_private.reservations_634 where order_id=p_order;
 if not found then raise sqlstate 'PT404' using message='reservation not found'; end if;
 if p_action='confirm' and r.state='reserved' then
  update bpl_test_private.reservations_634 set state='paid_test' where order_id=p_order returning * into r;
 elsif p_action='cancel' and r.state='reserved' then
  update bpl_test_private.reservations_634 set state='cancelled' where order_id=p_order returning * into r;
 elsif (p_action='confirm' and r.state='paid_test') or (p_action='cancel' and r.state='cancelled') then replay:=true;
 elsif p_action<>'status' then
  return jsonb_build_object('test',true,'payment_enabled',false,'order_id',p_order,'stock_state',r.state,'expires_at',r.expires_at,'rejected',true);
 end if;
 return jsonb_build_object('test',true,'payment_enabled',false,'order_id',p_order,'stock_state',r.state,'expires_at',r.expires_at,'replayed',replay);
end $$;
create function public.simulated_stock_action_test(p_scope text,p_order uuid,p_action text) returns jsonb language sql security invoker set search_path='' as $$ select bpl_test_private.stock_action_634(p_scope,p_order,p_action) $$;
revoke all on function bpl_test_private.available_634(bigint),bpl_test_private.reserve_order_634(text,uuid,text,jsonb),bpl_test_private.stock_action_634(text,uuid,text),public.simulated_stock_action_test(text,uuid,text) from public,anon,authenticated;
revoke execute on function bpl_test_private.create_order(text,uuid,text,jsonb) from anon,authenticated;
grant execute on function bpl_test_private.reserve_order_634(text,uuid,text,jsonb),bpl_test_private.stock_action_634(text,uuid,text),public.simulated_stock_action_test(text,uuid,text) to anon,authenticated;
