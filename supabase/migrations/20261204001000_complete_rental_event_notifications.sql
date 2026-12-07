begin;
create or replace function public.notify_rental_status() returns trigger language plpgsql security definer set search_path='' as $$
declare recipient uuid; headline text;
begin
 if tg_op='INSERT' then
   if lower(new.status)<>'pending' or (coalesce(new.insurance_premium,0)>0 and new.insurance_status='not_requested') then return new; end if;
   insert into public.notifications(user_id,title,body,is_read,type,related_id)
   values(new.owner_id,'Шинэ түрээсийн хүсэлт','Таны зарыг түрээслэх хүсэлт ирлээ. Дэлгэрэнгүйг нээж шалгана уу.',false,'rental_request',new.id);
   return new;
 end if;
 if new.status is not distinct from old.status then return new; end if;
 if lower(new.status)='approved' then
   recipient:=new.requester_id;
   headline:=case when lower(old.status)='handover_requested' then 'Бараа хүлээлцэх хүсэлтийг буцаалаа' else 'Түрээсийн хүсэлтийг зөвшөөрлөө' end;
 elsif lower(new.status)='handover_requested' then recipient:=new.owner_id; headline:='Бараа хүлээн авах баталгаажуулалт ирлээ';
 elsif lower(new.status)='in_rent' then recipient:=new.requester_id; headline:='Түрээс эхэллээ';
 elsif lower(new.status)='paid' then recipient:=new.owner_id; headline:='Бараа буцаах хүсэлт ирлээ';
 elsif lower(new.status)='rejected' then recipient:=new.requester_id; headline:='Түрээсийн хүсэлтийг татгалзлаа';
 elsif lower(new.status) in ('cancelled','canceled') then
   recipient:=case when auth.uid()=new.owner_id then new.requester_id else new.owner_id end; headline:='Түрээсийн хүсэлт цуцлагдлаа';
 elsif lower(new.status) in ('completed','returned') then recipient:=new.requester_id; headline:='Түрээс дууслаа';
 else return new; end if;
 insert into public.notifications(user_id,title,body,is_read,type,related_id)
 values(recipient,headline,'Хүсэлтийн дэлгэрэнгүйг нээж шалгана уу.',false,'rental_status',new.id);
 return new;
end $$;
revoke all on function public.notify_rental_status() from public,anon,authenticated;

create function public.notify_rental_review() returns trigger
language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
 if new.request_id is null then return new; end if;
 select case when new.reviewer_id=r.owner_id then r.requester_id else r.owner_id end
 into target from public.rental_requests r
 where r.id=new.request_id and new.reviewer_id in (r.owner_id,r.requester_id);
 if target is null or target is distinct from new.reviewed_user_id then return new; end if;
 insert into public.notifications(user_id,title,body,is_read,type,related_id)
 values(target,'Танд үнэлгээ ирлээ','Таны түрээсийн талаар үнэлгээ, сэтгэгдэл ирлээ.',false,'rental_status',new.request_id);
 return new;
end $$;
revoke all on function public.notify_rental_review() from public,anon,authenticated;
create trigger notify_rental_review after insert on public.rental_reviews for each row execute function public.notify_rental_review();
commit;
