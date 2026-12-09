create table bpl_test_private.mp_payments_636 (
 payment_id text primary key, order_id uuid not null references bpl_test_private.simulated_orders(id),
 provider_status text not null, outcome text not null, updated_at timestamptz not null default now()
);
alter table bpl_test_private.mp_payments_636 enable row level security;
revoke all on bpl_test_private.mp_payments_636 from public,anon,authenticated;
create unique index mp_one_consumption_636 on bpl_test_private.mp_payments_636(order_id) where outcome='confirmed';
create function public.test_mp_payment_apply(p_order uuid,p_preference text,p_payment text,p_amount bigint,p_status text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r bpl_test_private.reservations_634%rowtype; prev bpl_test_private.mp_payments_636%rowtype; result text;
begin
 if current_setting('request.jwt.claim.role',true) is distinct from 'service_role' and coalesce(current_setting('request.jwt.claims',true),'{}')::jsonb->>'role' is distinct from 'service_role' then raise insufficient_privilege; end if;
 if p_order is null or p_payment is null or p_payment !~ '^[0-9]{1,25}$' or p_status is null or p_status not in ('approved','pending','in_process','rejected','cancelled','refunded','charged_back','authorized','in_mediation') or p_amount is null or p_amount<=0 then raise sqlstate '22023'; end if;
 perform pg_advisory_xact_lock(632003);
 if not exists(select 1 from bpl_test_private.mp_preferences_635 p join bpl_test_private.simulated_orders o on o.id=p.order_id where p.order_id=p_order and p.state='ready' and p.preference_id=p_preference and o.total=p_amount) then return jsonb_build_object('outcome','mismatch'); end if;
 select * into r from bpl_test_private.reservations_634 where order_id=p_order;
 if not found then return jsonb_build_object('outcome','mismatch'); end if;
 select * into prev from bpl_test_private.mp_payments_636 where payment_id=p_payment;
 if found and prev.order_id<>p_order then return jsonb_build_object('outcome','mismatch'); end if;
 if prev.outcome='confirmed' then
   if p_status in ('refunded','charged_back','in_mediation') then update bpl_test_private.mp_payments_636 set provider_status=p_status,updated_at=now() where payment_id=p_payment; end if;
   return jsonb_build_object('outcome','confirmed','replayed',true);
 end if;
 if r.state='reserved' and r.expires_at<=clock_timestamp() then update bpl_test_private.reservations_634 set state='expired' where order_id=p_order returning * into r; end if;
 if p_status='approved' then
   if r.state='reserved' then update bpl_test_private.reservations_634 set state='paid_test' where order_id=p_order; result:='confirmed';
   else result:='review'; end if;
 elsif p_status in ('refunded','charged_back','in_mediation') then result:='review';
 else result:='not_paid'; end if;
 insert into bpl_test_private.mp_payments_636(payment_id,order_id,provider_status,outcome) values(p_payment,p_order,p_status,result)
 on conflict(payment_id) do update set provider_status=excluded.provider_status,outcome=excluded.outcome,updated_at=now();
 return jsonb_build_object('outcome',result);
end $$;
revoke all on function public.test_mp_payment_apply(uuid,text,text,bigint,text) from public,anon,authenticated;
grant execute on function public.test_mp_payment_apply(uuid,text,text,bigint,text) to service_role;