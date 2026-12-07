-- Entire fixture and any balances are rolled back. Does not call Apple/Google/QPay.
do $qa$
declare uid uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); r record; intent uuid; result jsonb; n integer;
 month_start date:=date_trunc('month',timezone('Asia/Ulaanbaatar',now()))::date;
begin
 insert into auth.users(id,email) values(uid,'membership-'||uid||'@qa.invalid'),(other,'membership-'||other||'@qa.invalid');
 insert into public.users(id,name) values(uid,'Membership QA'),(other,'Phone QA');
 perform set_config('request.jwt.claim.sub',uid::text,true);
 update public.users set free_post_credits=1,paid_post_credits=3,available_post_credits=4,
 post_credit_last_granted_month=(month_start-interval '1 month')::date where id=uid;
 select * into r from public.refresh_post_credit_balance();
 if r.free_credits<>2 or r.paid_credits<>3 then raise exception 'PHONE_RESET_FAILED'; end if;
 insert into public.dan_identities(user_id,identity_hash,verified_name) values(uid,md5(uid::text)||md5(other::text),'Membership QA');
 select * into r from public.refresh_post_credit_balance();
 if r.free_credits<>4 or r.paid_credits<>3 then raise exception 'DAN_UPGRADE_FAILED'; end if;
 perform public.refresh_post_credit_balance();
 perform public.grant_monthly_post_credits_if_due();
 if (select available_post_credits from public.users where id=uid)<>7 then raise exception 'DOUBLE_ALLOWANCE'; end if;
 perform public.consume_post_credit();
 select * into r from public.refresh_post_credit_balance();
 if r.free_credits<>3 or r.paid_credits<>3 then raise exception 'SPENDING_RESET'; end if;
 update public.users set post_credit_last_granted_month=(month_start-interval '3 months')::date where id=uid;
 select * into r from public.refresh_post_credit_balance();
 if r.free_credits<>4 or r.paid_credits<>3 then raise exception 'ROLLOVER_ACCUMULATES'; end if;
 if public.qpay_member_unit_price(uid,'credit')<>2880 or public.qpay_member_unit_price(other,'credit')<>3200
 or public.qpay_member_unit_price(uid,'credit2')<>4680 or public.qpay_member_unit_price(uid,'credit3')<>6480
 or public.qpay_member_unit_price(uid,'bump')<>1200 or public.qpay_member_unit_price(uid,'daily')<>3600
 or public.qpay_member_unit_price(uid,'weekly')<>18000 or public.qpay_member_unit_price(uid,'monthly')<>54000 then raise exception 'PRICING_FAILED'; end if;
 begin
   perform public.prepare_store_purchase(other,'ios','mn.tureestei.app.credit1.dan',null);
   raise exception 'PHONE_DAN_PURCHASE_ALLOWED';
 exception when others then if sqlerrm<>'DAN_VERIFICATION_REQUIRED' then raise; end if; end;
 intent:=public.prepare_store_purchase(uid,'ios','mn.tureestei.app.credit1.dan',null);
 result:=public.grant_verified_store_purchase(uid,intent,'ios','mn.tureestei.app.credit1.dan','qa-'||intent,'Sandbox',now());
 result:=public.grant_verified_store_purchase(uid,intent,'ios','mn.tureestei.app.credit1.dan','qa-'||intent,'Sandbox',now());
 if result->>'alreadyGranted'<>'true' or (select paid_post_credits from public.users where id=uid)<>4 then raise exception 'DAN_CREDIT_GRANT_FAILED'; end if;
 select remaining into n from public.store_credit_lots l join public.store_purchase_receipts sr on sr.id=l.receipt_id where sr.intent_id=intent;
 if n<>1 then raise exception 'DAN_REFUND_LOT_MISSING'; end if;
 intent:=public.prepare_store_purchase_offer(uid,'android','mn.tureestei.app.credit1',null,'dan-verified');
 perform public.validate_store_purchase_offer(uid,intent,'dan-verified');
 begin
   perform public.validate_store_purchase_offer(uid,intent,null); raise exception 'OFFER_MISMATCH_ALLOWED';
 exception when others then if sqlerrm<>'PURCHASE_MISMATCH' then raise; end if; end;
 if has_function_privilege('authenticated','public.qpay_member_unit_price(uuid,text)','EXECUTE')
 or has_function_privilege('anon','public.is_dan_benefit_eligible(uuid)','EXECUTE')
 or has_function_privilege('service_role','public.grant_verified_store_purchase_internal(uuid,uuid,text,text,text,text,timestamptz)','EXECUTE')
 then raise exception 'INTERNAL_HELPER_EXPOSED'; end if;
end $qa$;
