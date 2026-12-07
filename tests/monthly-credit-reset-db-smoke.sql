-- No persistent account/balance changes. Verify deployed monthly RPCs.
begin;
do $qa$
declare uid uuid; r record; current_month date:=date_trunc('month',timezone('Asia/Ulaanbaatar',now()))::date; leftover integer;
begin
 select id into strict uid from public.users order by id limit 1;
 perform set_config('request.jwt.claim.sub',uid::text,true);
 foreach leftover in array array[0,1,2] loop
   update public.users set free_post_credits=leftover,paid_post_credits=4,available_post_credits=leftover+4,
     post_credit_last_granted_month=(current_month-interval '1 month')::date where id=uid;
   select * into r from public.refresh_post_credit_balance();
   if r.free_credits<>2 or r.paid_credits<>4 or r.total_credits<>6 then raise exception 'MONTHLY_RESET_FAILED leftover=% result=%',leftover,r; end if;
   perform public.refresh_post_credit_balance();
   if public.grant_monthly_post_credits_if_due()<>6 then raise exception 'REPEATED_REFRESH_ACCUMULATES'; end if;
 end loop;
 update public.users set free_post_credits=1,paid_post_credits=0,available_post_credits=1,
   post_credit_last_granted_month=(current_month-interval '3 months')::date where id=uid;
 select * into r from public.refresh_post_credit_balance();
 if r.free_credits<>2 or r.total_credits<>2 then raise exception 'SKIPPED_MONTHS_ACCUMULATE'; end if;
 perform public.consume_post_credit();
 select * into r from public.refresh_post_credit_balance();
 if r.free_credits<>1 or r.total_credits<>1 then raise exception 'SAME_MONTH_REPLENISHES_SPENT_CREDIT'; end if;
end $qa$;
rollback;
