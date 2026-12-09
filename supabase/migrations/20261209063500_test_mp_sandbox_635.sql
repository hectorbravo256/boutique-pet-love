
-- TEST ONLY. Preference claims are server-only, fail closed on uncertain provider responses.
create table bpl_test_private.mp_preferences_635 (
 order_id uuid primary key references bpl_test_private.simulated_orders(id),
 state text not null check(state in ('creating','ready')),
 preference_id text unique, sandbox_url text,
 created_at timestamptz not null default now(),
 check((state='creating' and preference_id is null and sandbox_url is null) or (state='ready' and preference_id is not null and sandbox_url is not null))
);
alter table bpl_test_private.mp_preferences_635 enable row level security;
revoke all on bpl_test_private.mp_preferences_635 from public,anon,authenticated;
create function public.test_mp_preference_claim(p_scope text,p_order uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare o bpl_test_private.simulated_orders%rowtype; r bpl_test_private.reservations_634%rowtype; p bpl_test_private.mp_preferences_635%rowtype;
begin
 perform pg_advisory_xact_lock(632003);
 if p_scope is null or p_scope !~ '^[0-9a-f]{64}$' then raise sqlstate '22023' using message='invalid scope'; end if;
 select * into o from bpl_test_private.simulated_orders where id=p_order and scope_hash=encode(sha256(convert_to('bpl-test-order:'||p_scope,'UTF8')),'hex');
 if not found then raise sqlstate 'PT404' using message='order not found'; end if;
 select * into r from bpl_test_private.reservations_634 where order_id=p_order;
 if not found or r.state<>'reserved' or r.expires_at<=clock_timestamp()+interval '30 seconds' then raise sqlstate 'PT409' using message='reservation unavailable'; end if;
 select * into p from bpl_test_private.mp_preferences_635 where order_id=p_order;
 if found then return jsonb_build_object('state',p.state,'claimed',false,'preference_id',p.preference_id,'sandbox_url',p.sandbox_url,'total',o.total,'expires_at',r.expires_at); end if;
 insert into bpl_test_private.mp_preferences_635(order_id,state) values(p_order,'creating');
 return jsonb_build_object('state','creating','claimed',true,'total',o.total,'expires_at',r.expires_at);
end $$;
create function public.test_mp_preference_finish(p_order uuid,p_id text,p_url text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(632003);
 if p_id is null or length(p_id)>200 or p_url is null or length(p_url)>2000 or p_url !~ '^https://sandbox[.]mercadopago[.](com|cl)/' then raise sqlstate '22023' using message='invalid preference'; end if;
 update bpl_test_private.mp_preferences_635 set state='ready',preference_id=p_id,sandbox_url=p_url where order_id=p_order and state='creating';
 return found;
end $$;
revoke all on function public.test_mp_preference_claim(text,uuid),public.test_mp_preference_finish(uuid,text,text) from public,anon,authenticated;
grant execute on function public.test_mp_preference_claim(text,uuid),public.test_mp_preference_finish(uuid,text,text) to service_role;

create function bpl_test_private.stock_action_mp_guard_635(p_scope text,p_order uuid,p_action text) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(632003);
 if p_action in ('confirm','cancel') and exists(select 1 from bpl_test_private.mp_preferences_635 where order_id=p_order) then
 return bpl_test_private.stock_action_634(p_scope,p_order,'status')||jsonb_build_object('rejected',true);
 end if;
 return bpl_test_private.stock_action_634(p_scope,p_order,p_action);
end $$;
revoke all on function bpl_test_private.stock_action_mp_guard_635(text,uuid,text) from public;
grant execute on function bpl_test_private.stock_action_mp_guard_635(text,uuid,text) to anon,authenticated;
revoke execute on function bpl_test_private.stock_action_634(text,uuid,text) from public,anon,authenticated;
create or replace function public.simulated_stock_action_test(p_scope text,p_order uuid,p_action text) returns jsonb language sql security invoker set search_path='' as $$ select bpl_test_private.stock_action_mp_guard_635(p_scope,p_order,p_action) $$;