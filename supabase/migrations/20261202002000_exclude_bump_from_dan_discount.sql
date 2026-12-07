begin;
-- Pump remains the regular price on every platform, including QPay web/Android.
create or replace function public.qpay_member_unit_price(p_user_id uuid,p_plan_id text) returns integer
language plpgsql stable security definer set search_path='' as $$
declare price integer;
begin
 price:=case p_plan_id when 'credit' then 3200 when 'credit2' then 5200 when 'credit3' then 7200
  when 'bump' then 1200 when 'daily' then 4000 when 'weekly' then 20000 when 'monthly' then 60000 end;
 if price is null then raise exception 'INVALID_PLAN'; end if;
 return case when p_plan_id<>'bump' and public.is_dan_benefit_eligible(p_user_id) then price*9/10 else price end;
end $$;
revoke all on function public.qpay_member_unit_price(uuid,text) from public,anon,authenticated;
grant execute on function public.qpay_member_unit_price(uuid,text) to service_role;

create or replace function public.prepare_store_purchase_offer(p_user_id uuid,p_platform text,p_product_id text,p_job_id uuid,p_offer_id text)
returns uuid language plpgsql security definer set search_path='' as $$
declare intent uuid;
begin
 perform 1 from public.users where id=p_user_id for update;
 if not found then raise exception 'UNAUTHORIZED'; end if;
 if p_platform is distinct from 'android' or p_offer_id is distinct from 'dan-verified'
   or p_product_id='mn.tureestei.app.bump' then raise exception 'INVALID_SELECTION'; end if;
 if not public.is_dan_benefit_eligible(p_user_id) then raise exception 'DAN_VERIFICATION_REQUIRED'; end if;
 intent:=public.prepare_store_purchase(p_user_id,p_platform,p_product_id,p_job_id);
 update public.store_purchase_intents set google_offer_id=p_offer_id where id=intent;
 return intent;
end $$;
revoke all on function public.prepare_store_purchase_offer(uuid,text,text,uuid,text) from public,anon,authenticated;
grant execute on function public.prepare_store_purchase_offer(uuid,text,text,uuid,text) to service_role;
commit;
