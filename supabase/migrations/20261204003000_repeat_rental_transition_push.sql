begin;
-- Status trigger already excludes unchanged states. A later real transition
-- back into the same state must notify again (for example handover resubmission).
create or replace function public.enqueue_rental_push() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.type not in ('rental_request','rental_status') or new.related_id is null then return new; end if;
 if new.type='rental_request' and exists(select 1 from public.notifications n where n.id<>new.id and n.related_id=new.related_id and n.user_id=new.user_id and n.title=new.title and n.type=new.type and n.created_at<=new.created_at) then return new; end if;
 -- Only actual rental participants can receive these queued messages.
 if not exists(select 1 from public.rental_requests r where r.id=new.related_id and new.user_id in (r.owner_id,r.requester_id)) then return new; end if;
 insert into public.rental_push_queue(notification_id,user_id,token,title,body,url)
 select new.id,new.user_id,t.token,new.title,left(new.body,500),'/rental-requests?requestId='||new.related_id::text
 from (
 select token from public.push_devices where user_id=new.user_id
 union select expo_push_token from public.users where id=new.user_id and not exists(select 1 from public.push_devices where user_id=new.user_id)
 ) t where t.token ~ '^(ExponentPushToken|ExpoPushToken)\[[^]]+\]$' on conflict do nothing;
 -- Async wakeup runs after commit. Cron retries if the worker/network is unavailable.
 begin
 perform net.http_post(url:='https://wrekrjaitokrqydkwgtg.supabase.co/functions/v1/rental-push-worker',headers:='{"Content-Type":"application/json"}'::jsonb,body:='{}'::jsonb,timeout_milliseconds:=5000);
 exception when others then null; -- durable queue + cron remain; never fail a rental for HTTP wakeup
 end;
 return new;
end $$;
revoke all on function public.enqueue_rental_push() from public,anon,authenticated;

commit;
