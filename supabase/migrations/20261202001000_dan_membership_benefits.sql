begin;

-- Eligibility is backed by the private server-created identity, never client metadata.
create function public.is_dan_benefit_eligible(p_user_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.dan_identities where user_id=p_user_id);
$$;
revoke all on function public.is_dan_benefit_eligible(uuid) from public,anon,authenticated;
grant execute on function public.is_dan_benefit_eligible(uuid) to service_role;

alter table public.users add column post_credit_monthly_allowance integer not null default 2
 check(post_credit_monthly_allowance in (2,4));

create function public.guard_membership_fields() returns trigger
language plpgsql set search_path='' as $$
begin
 if current_user in ('anon','authenticated') then
   if (tg_op='INSERT' and (new.post_credit_monthly_allowance<>2 or new.dan_verified_at is not null))
    or (tg_op='UPDATE' and (new.post_credit_monthly_allowance is distinct from old.post_credit_monthly_allowance
      or new.dan_verified_at is distinct from old.dan_verified_at)) then
     raise exception 'MEMBERSHIP_SERVER_ONLY' using errcode='42501';
   end if;
 end if;
 return new;
end $$;
revoke all on function public.guard_membership_fields() from public,anon,authenticated;
create trigger guard_membership_fields before insert or update on public.users
 for each row execute function public.guard_membership_fields();

create or replace function public.refresh_post_credit_balance()
returns table(free_credits integer,paid_credits integer,total_credits integer)
language plpgsql security definer set search_path='' as $$
declare current_month date:=date_trunc('month',timezone('Asia/Ulaanbaatar',now()))::date;
 f integer; p integer; legacy integer; last_month date; granted integer; allowance integer; difference integer;
begin
 if auth.uid() is null then raise exception 'Authentication required.' using errcode='42501'; end if;
 select coalesce(free_post_credits,0),coalesce(paid_post_credits,0),coalesce(available_post_credits,0),
   post_credit_last_granted_month,post_credit_monthly_allowance
 into f,p,legacy,last_month,granted from public.users where id=auth.uid() for update;
 if not found then raise exception 'User profile not found.' using errcode='P0002'; end if;
 allowance:=case when public.is_dan_benefit_eligible(auth.uid()) then 4 else 2 end;
 -- Preserve legacy installed builds' already-consumed totals during rollout.
 if legacy<f+p then
   difference:=f+p-legacy;
   if difference<=f then f:=f-difference; else p:=greatest(p-(difference-f),0); f:=0; end if;
 elsif legacy>f+p then p:=p+legacy-f-p;
 end if;
 if coalesce(last_month,date '1900-01-01')<current_month then
   f:=allowance; granted:=allowance; last_month:=current_month;
 elsif allowance>granted then
   -- Upgrade once this month, even after some/all of the phone allowance was spent.
   f:=f+allowance-granted; granted:=allowance;
 end if;
 update public.users set free_post_credits=f,paid_post_credits=p,available_post_credits=f+p,
   post_credit_last_granted_month=last_month,post_credit_monthly_allowance=granted where id=auth.uid();
 return query select f,p,f+p;
end $$;
revoke all on function public.refresh_post_credit_balance() from public,anon;
grant execute on function public.refresh_post_credit_balance() to authenticated;

-- QPay pricing is calculated here; clients cannot choose a discounted amount.
create function public.qpay_member_unit_price(p_user_id uuid,p_plan_id text) returns integer
language plpgsql stable security definer set search_path='' as $$
declare price integer;
begin
 price:=case p_plan_id when 'credit' then 3200 when 'credit2' then 5200 when 'credit3' then 7200
  when 'bump' then 1200 when 'daily' then 4000 when 'weekly' then 20000 when 'monthly' then 60000 end;
 if price is null then raise exception 'INVALID_PLAN'; end if;
 return case when public.is_dan_benefit_eligible(p_user_id) then price*9/10 else price end;
end $$;
revoke all on function public.qpay_member_unit_price(uuid,text) from public,anon,authenticated;
grant execute on function public.qpay_member_unit_price(uuid,text) to service_role;

-- The reservation replacement is appended below with all existing checks intact.

create or replace function public.reserve_qpay_listing_order(p_user_id uuid,p_job_ids uuid[],p_plan_id text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare o public.qpay_service_orders%rowtype; price integer; ids uuid[]; n integer;
begin
 perform 1 from public.users where id=p_user_id for update;
 if not found then raise exception 'USER_NOT_FOUND'; end if;
 price:=public.qpay_member_unit_price(p_user_id,p_plan_id);
 if price is null then raise exception 'INVALID_PLAN'; end if;
 if p_plan_id like 'credit%' then ids:='{}';
 else
  if cardinality(p_job_ids) not between 1 and 100 or p_job_ids is null then raise exception 'INVALID_SELECTION'; end if;
  select array_agg(distinct id order by id) into ids from unnest(p_job_ids) id;
  if cardinality(ids)<>cardinality(p_job_ids) then raise exception 'INVALID_SELECTION'; end if;
  perform 1 from public.jobs where id=any(ids) order by id for update;
  select count(*) into n from public.jobs where id=any(ids) and posted_by_id=p_user_id and deleted_at is null;
  if n<>cardinality(ids) then raise exception 'NOT_YOUR_JOB'; end if;
  if exists(select 1 from public.jobs where id=any(ids) and listing_expires_at<=now()) then raise exception 'LISTING_EXPIRED'; end if;
  if exists(select 1 from public.jobs where id=any(ids) and not coalesce(is_active,false)) then raise exception 'LISTING_INACTIVE'; end if;
  if exists(select 1 from public.jobs where id=any(ids) and coalesce(available_quantity,0)<=0) then raise exception 'NO_AVAILABLE_QUANTITY'; end if;
  -- Don't overwrite already purchased Sponsored time in a bulk selection.
  if p_plan_id<>'bump' and exists(select 1 from public.jobs where id=any(ids) and sponsored_until>now()) then raise exception 'ALREADY_SPONSORED'; end if;
  price:=price*cardinality(ids);
 end if;
 select * into o from public.qpay_service_orders where user_id=p_user_id and plan_id=p_plan_id and job_ids=ids
  and status in ('CREATING','PENDING') and created_at>now()-interval '24 hours' order by created_at desc limit 1;
 if found then return to_jsonb(o)||jsonb_build_object('reserved',false); end if;
 if exists(select 1 from public.qpay_service_orders where user_id=p_user_id and status in ('CREATING','PENDING')
  and job_ids && ids) then raise exception 'PENDING_PAYMENT'; end if;
 if (select count(*) from public.qpay_service_orders where user_id=p_user_id and created_at>now()-interval '1 minute')>=5 then raise exception 'RATE_LIMITED'; end if;
 insert into public.qpay_service_orders(user_id,job_id,job_ids,plan_id,amount)
 values(p_user_id,case when cardinality(ids)=1 then ids[1] else null end,ids,p_plan_id,price) returning * into o;
 return to_jsonb(o)||jsonb_build_object('reserved',true);
end $$;
revoke all on function public.reserve_qpay_listing_order(uuid,uuid[],text) from public,anon,authenticated;
grant execute on function public.reserve_qpay_listing_order(uuid,uuid[],text) to service_role;


alter table public.store_purchase_intents drop constraint store_purchase_intents_product_id_check;
alter table public.store_purchase_intents add constraint store_purchase_intents_product_id_check check(product_id in ('mn.tureestei.app.credit1','mn.tureestei.app.credit2','mn.tureestei.app.credit3',
    'mn.tureestei.app.Pump','mn.tureestei.app.bump','mn.tureestei.app.sponsor1','mn.tureestei.app.sponsor2','mn.tureestei.app.sponsor3','mn.tureestei.app.credit1.dan','mn.tureestei.app.credit2.dan','mn.tureestei.app.credit3.dan','mn.tureestei.app.sponsor1.dan','mn.tureestei.app.sponsor2.dan','mn.tureestei.app.sponsor3.dan'));

create or replace function public.prepare_store_purchase(
  p_user_id uuid,p_platform text,p_product_id text,p_job_id uuid default null
) returns uuid language plpgsql security definer set search_path=public as $$
declare intent_id uuid; j public.jobs%rowtype;
begin
  perform 1 from public.users where id=p_user_id for update;
  if not found then raise exception 'UNAUTHORIZED'; end if;
  if p_platform not in ('ios','android') or p_platform is null then raise exception 'INVALID_SELECTION'; end if;
  if p_product_id not in ('mn.tureestei.app.credit1','mn.tureestei.app.credit2','mn.tureestei.app.credit3',
    'mn.tureestei.app.Pump','mn.tureestei.app.bump','mn.tureestei.app.sponsor1','mn.tureestei.app.sponsor2','mn.tureestei.app.sponsor3','mn.tureestei.app.credit1.dan','mn.tureestei.app.credit2.dan','mn.tureestei.app.credit3.dan','mn.tureestei.app.sponsor1.dan','mn.tureestei.app.sponsor2.dan','mn.tureestei.app.sponsor3.dan')
    or p_product_id is null then raise exception 'INVALID_SELECTION'; end if;
  if (p_platform='ios' and p_product_id='mn.tureestei.app.bump')
    or (p_platform='android' and p_product_id='mn.tureestei.app.Pump') then raise exception 'INVALID_SELECTION'; end if;
  if right(p_product_id,4)='.dan' then
    if p_platform<>'ios' then raise exception 'INVALID_SELECTION'; end if;
    if not public.is_dan_benefit_eligible(p_user_id) then raise exception 'DAN_VERIFICATION_REQUIRED'; end if;
  end if;
  if p_product_id like 'mn.tureestei.app.credit%' then
    if p_job_id is not null then raise exception 'INVALID_SELECTION'; end if;
  else
    select * into j from public.jobs where id=p_job_id for update;
    if not found or j.posted_by_id is distinct from p_user_id or j.deleted_at is not null then raise exception 'NOT_YOUR_JOB'; end if;
    if j.listing_expires_at<=now() then raise exception 'LISTING_EXPIRED'; end if;
    if not coalesce(j.is_active,false) then raise exception 'LISTING_INACTIVE'; end if;
    if coalesce(j.available_quantity,0)<=0 then raise exception 'NO_AVAILABLE_QUANTITY'; end if;
    if p_product_id not in ('mn.tureestei.app.Pump','mn.tureestei.app.bump') and j.sponsored_until>now() then raise exception 'ALREADY_SPONSORED'; end if;
    if exists(select 1 from public.qpay_service_orders where user_id=p_user_id
      and status in ('CREATING','PENDING') and (job_id=p_job_id or p_job_id=any(job_ids))) then raise exception 'INVALID_SELECTION'; end if;
  end if;
  if (select count(*) from public.store_purchase_intents where user_id=p_user_id and created_at>now()-interval '1 minute')>=5
    then raise exception 'RATE_LIMITED'; end if;
  insert into public.store_purchase_intents(user_id,platform,product_id,job_id)
    values(p_user_id,p_platform,p_product_id,p_job_id) returning id into intent_id;
  return intent_id;
end $$;
revoke all on function public.prepare_store_purchase(uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.prepare_store_purchase(uuid,text,text,uuid) to service_role;


create or replace function public.grant_verified_store_purchase_internal(
  p_user_id uuid,p_intent_id uuid,p_platform text,p_product_id text,p_transaction_id text,
  p_environment text,p_purchased_at timestamptz
) returns jsonb language plpgsql security definer set search_path=public as $$
declare i public.store_purchase_intents%rowtype; receipt public.store_purchase_receipts%rowtype;
  credits integer; duration integer;
begin
  -- Same account-first lock order as existing credit/payment functions.
  perform 1 from public.users where id=p_user_id for update;
  if not found then raise exception 'UNAUTHORIZED'; end if;
  select * into i from public.store_purchase_intents where id=p_intent_id for update;
  if not found or i.user_id is distinct from p_user_id or i.platform is distinct from p_platform
    or i.product_id is distinct from p_product_id or nullif(p_transaction_id,'') is null
    or p_environment not in ('Production','Sandbox') or p_environment is null or p_purchased_at is null
    or p_purchased_at<i.created_at-interval '5 minutes' then raise exception 'PURCHASE_MISMATCH'; end if;
  select * into receipt from public.store_purchase_receipts where intent_id=i.id;
  if found then
    if receipt.platform is distinct from p_platform or receipt.transaction_id is distinct from p_transaction_id
      or receipt.environment is distinct from p_environment then raise exception 'PURCHASE_ALREADY_USED'; end if;
    return jsonb_build_object('alreadyGranted',true,'planId',i.product_id);
  end if;
  -- Unique store transaction + unique intent, in the SAME transaction as the entitlement write.
  insert into public.store_purchase_receipts(intent_id,platform,transaction_id,environment,purchased_at)
    values(i.id,p_platform,p_transaction_id,p_environment,p_purchased_at);
  credits:=case i.product_id when 'mn.tureestei.app.credit1' then 1 when 'mn.tureestei.app.credit2' then 2
    when 'mn.tureestei.app.credit3' then 3 when 'mn.tureestei.app.credit1.dan' then 1 when 'mn.tureestei.app.credit2.dan' then 2 when 'mn.tureestei.app.credit3.dan' then 3 else 0 end;
  if credits>0 then
    update public.users set paid_post_credits=coalesce(paid_post_credits,0)+credits,
      available_post_credits=coalesce(free_post_credits,0)+coalesce(paid_post_credits,0)+credits where id=i.user_id;
  else
    perform 1 from public.jobs where id=i.job_id and posted_by_id=i.user_id and deleted_at is null for update;
    if not found then raise exception 'NOT_YOUR_JOB'; end if;
    -- A delayed payment can renew an expired listing, but never changes inventory or pause state.
    update public.jobs set published_at=now(),listing_expires_at=greatest(coalesce(listing_expires_at,now()),now()+interval '30 days'),
      updated_at=now() where id=i.job_id;
    if i.product_id in ('mn.tureestei.app.Pump','mn.tureestei.app.bump') then
      update public.jobs set bumped_at=now(),last_bumped_at=now(),bump_count=coalesce(bump_count,0)+1 where id=i.job_id;
    else
      duration:=case i.product_id when 'mn.tureestei.app.sponsor1' then 1 when 'mn.tureestei.app.sponsor2' then 7
        when 'mn.tureestei.app.sponsor3' then 30 when 'mn.tureestei.app.sponsor1.dan' then 1 when 'mn.tureestei.app.sponsor2.dan' then 7 when 'mn.tureestei.app.sponsor3.dan' then 30 end;
      if duration is null then raise exception 'PURCHASE_MISMATCH'; end if;
      update public.jobs set is_sponsored=true,
        sponsored_until=greatest(coalesce(sponsored_until,now()),now())+make_interval(days=>duration) where id=i.job_id;
    end if;
  end if;
  return jsonb_build_object('alreadyGranted',false,'planId',i.product_id);
end $$;
revoke all on function public.grant_verified_store_purchase_internal(uuid,uuid,text,text,text,text,timestamptz) from public,anon,authenticated,service_role;
-- Internal grant remains callable only by the owner/refund-aware wrapper.

create or replace function public.grant_verified_store_purchase(
  p_user_id uuid,p_intent_id uuid,p_platform text,p_product_id text,p_transaction_id text,
  p_environment text,p_purchased_at timestamptz
) returns jsonb language plpgsql security definer set search_path=public as $$
declare result jsonb; credits integer; receipt_id uuid;
begin
  perform 1 from public.users where id=p_user_id for update;
  if not found then raise exception 'UNAUTHORIZED'; end if;
  -- Refunds may arrive before client delivery. Never grant a transaction known refunded.
  -- Reversed/partial refunds require operator reconciliation, not an automatic replay grant.
  if exists(select 1 from public.store_refund_events where platform=p_platform and transaction_id=p_transaction_id
    and environment in (p_environment,'Unknown') and event_type in ('REFUND','REVOKE','VOIDED')) then
    raise exception 'PURCHASE_REFUNDED';
  end if;
  result:=public.grant_verified_store_purchase_internal(p_user_id,p_intent_id,p_platform,p_product_id,p_transaction_id,p_environment,p_purchased_at);
  credits:=case p_product_id when 'mn.tureestei.app.credit1' then 1 when 'mn.tureestei.app.credit2' then 2
    when 'mn.tureestei.app.credit3' then 3 when 'mn.tureestei.app.credit1.dan' then 1 when 'mn.tureestei.app.credit2.dan' then 2 when 'mn.tureestei.app.credit3.dan' then 3 else 0 end;
  if credits>0 and not (result->>'alreadyGranted')::boolean then
    select id into receipt_id from public.store_purchase_receipts where intent_id=p_intent_id;
    insert into public.store_credit_lots(receipt_id,user_id,granted,remaining) values(receipt_id,p_user_id,credits,credits);
  end if;
  return result;
end $$;
revoke all on function public.grant_verified_store_purchase(uuid,uuid,text,text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.grant_verified_store_purchase(uuid,uuid,text,text,text,text,timestamptz) to service_role;


alter table public.store_purchase_intents add column google_offer_id text
 check(google_offer_id is null or (platform='android' and google_offer_id='dan-verified'));

create function public.prepare_store_purchase_offer(p_user_id uuid,p_platform text,p_product_id text,p_job_id uuid,p_offer_id text)
returns uuid language plpgsql security definer set search_path='' as $$
declare intent uuid;
begin
 perform 1 from public.users where id=p_user_id for update;
 if not found then raise exception 'UNAUTHORIZED'; end if;
 if p_platform is distinct from 'android' or p_offer_id is distinct from 'dan-verified' then raise exception 'INVALID_SELECTION'; end if;
 if not public.is_dan_benefit_eligible(p_user_id) then raise exception 'DAN_VERIFICATION_REQUIRED'; end if;
 intent:=public.prepare_store_purchase(p_user_id,p_platform,p_product_id,p_job_id);
 update public.store_purchase_intents set google_offer_id=p_offer_id where id=intent;
 return intent;
end $$;
revoke all on function public.prepare_store_purchase_offer(uuid,text,text,uuid,text) from public,anon,authenticated;
grant execute on function public.prepare_store_purchase_offer(uuid,text,text,uuid,text) to service_role;

create function public.validate_store_purchase_offer(p_user_id uuid,p_intent_id uuid,p_offer_id text)
returns void language plpgsql security definer set search_path='' as $$
declare intent public.store_purchase_intents%rowtype;
begin
 select * into intent from public.store_purchase_intents where id=p_intent_id;
 if not found or intent.user_id is distinct from p_user_id or intent.platform<>'android'
   or intent.google_offer_id is distinct from p_offer_id then raise exception 'PURCHASE_MISMATCH'; end if;
 -- Eligibility was checked before checkout. Honor a paid, bound intent even if DAN was later unlinked.
end $$;
revoke all on function public.validate_store_purchase_offer(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.validate_store_purchase_offer(uuid,uuid,text) to service_role;

commit;
