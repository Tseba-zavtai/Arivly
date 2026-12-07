-- Run inside BEGIN/ROLLBACK after applying migration; never sends SMS.
begin;
do $qa$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); uid uuid:=gen_random_uuid(); p text:='+97600000001'; result jsonb; i int;
begin
 if has_table_privilege('anon','public.phone_otp_challenges','SELECT') or has_function_privilege('authenticated','public.claim_phone_otp(uuid,text)','EXECUTE') then raise exception 'OTP_EXPOSED'; end if;
 if exists(select 1 from public.users where phone=p) then raise exception 'QA_PHONE_IN_USE'; end if;
 result:=public.reserve_phone_otp(a,p,'signup',repeat('a',64),'qa-ip',false);
 if result->>'error'<>'terms_required' then raise exception 'CONSENT_BYPASSED'; end if;
 result:=public.reserve_phone_otp(a,p,'signup',repeat('a',64),'qa-ip',true);
 if result->>'ok'<>'true' then raise exception 'RESERVE_FAILED %',result; end if;
 result:=public.reserve_phone_otp(b,p,'signup',repeat('b',64),'qa-ip',true);
 if result->>'error'<>'cooldown' then raise exception 'RESEND_UNLIMITED'; end if;
 for i in 1..5 loop perform public.claim_phone_otp(a,repeat('x',64)); end loop;
 result:=public.claim_phone_otp(a,repeat('a',64));
 if result->>'error'<>'code_expired' then raise exception 'ATTEMPTS_UNLIMITED'; end if;
 update public.phone_otp_challenges set created_at=now()-interval '61 seconds' where id=a;
 result:=public.reserve_phone_otp(b,p,'signup',repeat('b',64),'qa-ip',true);
 result:=public.claim_phone_otp(b,repeat('b',64));
 if result->>'ok'<>'true' then raise exception 'VERIFY_FAILED'; end if;
 result:=public.claim_phone_otp(b,repeat('b',64));
 if result->>'error'<>'busy' then raise exception 'DOUBLE_CLAIM'; end if;
 begin
   insert into auth.users(id,email,raw_user_meta_data) values(uid,'u97600000001@example.com','{}');
   raise exception 'UNVERIFIED_SIGNUP_ACCEPTED';
 exception when others then if sqlerrm<>'phone_otp_required' then raise; end if; end;
 insert into auth.users(id,email,raw_user_meta_data) values(uid,'u97600000001@example.com',jsonb_build_object('phone',p,'phone_number',p,'auth_provider','phone_otp','phone_otp_challenge',b));
 perform public.finish_phone_signup(b,uid);
 if not exists(select 1 from public.users where id=uid and phone=p and terms_accepted_at is not null and dan_verified_at is null) then raise exception 'PROFILE_NOT_FINISHED_OR_FALSE_DAN_BADGE'; end if;
 if not exists(select 1 from public.user_contact_phones where user_id=uid and phone=p and is_default) then raise exception 'CONTACT_MISSING'; end if;
 if not exists(select 1 from public.phone_otp_challenges where id=b and completed_at is not null) then raise exception 'NOT_COMPLETED'; end if;
 perform public.finish_phone_signup(b,uid);
end $qa$;
rollback;
