begin;
create table public.phone_otp_challenges (
 id uuid primary key, phone text not null, purpose text not null check(purpose in ('signup','recovery')),
 code_hash text not null, ip_hash text not null, attempts integer not null default 0,
 created_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '5 minutes',
 terms_accepted_at timestamptz, verified_at timestamptz, completed_at timestamptz,
 leased_until timestamptz, failed boolean not null default false,
 user_id uuid references auth.users(id) on delete cascade deferrable initially deferred
);
alter table public.phone_otp_challenges enable row level security;
revoke all on public.phone_otp_challenges from public,anon,authenticated;
grant select,insert,update,delete on public.phone_otp_challenges to service_role;
create index phone_otp_phone_created on public.phone_otp_challenges(phone,created_at);
create index phone_otp_ip_created on public.phone_otp_challenges(ip_hash,created_at);

create function public.reserve_phone_otp(p_id uuid,p_phone text,p_purpose text,p_hash text,p_ip_hash text,p_terms boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
 if p_phone !~ '^\+976[0-9]{8}$' or p_purpose not in ('signup','recovery') then return jsonb_build_object('error','invalid_request'); end if;
 if p_purpose='signup' and p_terms is not true then return jsonb_build_object('error','terms_required'); end if;
 perform pg_advisory_xact_lock(hashtext('phone-otp-global-budget'));
 perform pg_advisory_xact_lock(hashtext('otp-ip:'||p_ip_hash));
 perform pg_advisory_xact_lock(hashtext('otp-phone:'||p_phone));
 if exists(select 1 from public.phone_otp_challenges where phone=p_phone and created_at>now()-interval '60 seconds') then return jsonb_build_object('error','cooldown'); end if;
 if (select count(*) from public.phone_otp_challenges where phone=p_phone and created_at>now()-interval '1 hour')>=5
 or (select count(*) from public.phone_otp_challenges where ip_hash=p_ip_hash and created_at>now()-interval '1 hour')>=20
 or (select count(*) from public.phone_otp_challenges where created_at>now()-interval '1 hour')>=50 then return jsonb_build_object('error','rate_limited'); end if;
 select a.id into target from auth.users a join public.users u on u.id=a.id
 where lower(a.email)='u'||replace(p_phone,'+','')||'@example.com' and u.phone=p_phone;
 if p_purpose='signup' and (target is not null or exists(select 1 from public.users where phone=p_phone) or exists(select 1 from auth.users where lower(email)='u'||replace(p_phone,'+','')||'@example.com')) then return jsonb_build_object('error','phone_registered'); end if;
 if p_purpose='recovery' and target is null then return jsonb_build_object('error','phone_not_registered'); end if;
 insert into public.phone_otp_challenges(id,phone,purpose,code_hash,ip_hash,terms_accepted_at,user_id)
 values(p_id,p_phone,p_purpose,p_hash,p_ip_hash,case when p_terms then now() else null end,target);
 return jsonb_build_object('ok',true);
end $$;
revoke all on function public.reserve_phone_otp(uuid,text,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.reserve_phone_otp(uuid,text,text,text,text,boolean) to service_role;

create function public.claim_phone_otp(p_id uuid,p_hash text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.phone_otp_challenges%rowtype;
begin
 select * into c from public.phone_otp_challenges where id=p_id for update;
 if not found or c.failed or c.expires_at<=now() or c.attempts>=5 then return jsonb_build_object('error','code_expired'); end if;
 if c.code_hash<>p_hash then
   update public.phone_otp_challenges set attempts=attempts+1 where id=p_id;
   return jsonb_build_object('error','invalid_code');
 end if;
 if c.leased_until>now() then return jsonb_build_object('error','busy'); end if;
 update public.phone_otp_challenges set verified_at=coalesce(verified_at,now()),leased_until=now()+interval '30 seconds' where id=p_id;
 return jsonb_build_object('ok',true,'phone',c.phone,'purpose',c.purpose,'user_id',c.user_id,'completed',c.completed_at is not null);
end $$;
revoke all on function public.claim_phone_otp(uuid,text) from public,anon,authenticated;
grant execute on function public.claim_phone_otp(uuid,text) to service_role;

-- Anonymous legacy email signup must not bypass verification of a phone login.
-- DAN initially creates its distinct internal identity email, so is unaffected.
create function public.guard_phone_signup() returns trigger language plpgsql security definer set search_path='' as $$
declare cid uuid;
begin
 if lower(coalesce(new.email,'')) !~ '^u976[0-9]{8}@example\.com$' then return new; end if;
 begin cid:=(new.raw_user_meta_data->>'phone_otp_challenge')::uuid; exception when others then raise exception 'phone_otp_required'; end;
 update public.phone_otp_challenges set user_id=new.id
 where id=cid and purpose='signup' and verified_at is not null and expires_at>now() and failed=false and user_id is null
 and lower(new.email)='u'||replace(phone,'+','')||'@example.com';
 if not found then raise exception 'phone_otp_required'; end if;
 return new;
end $$;
revoke all on function public.guard_phone_signup() from public,anon,authenticated;
create trigger guard_phone_signup before insert on auth.users for each row execute function public.guard_phone_signup();

create function public.finish_phone_signup(p_id uuid,p_user_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare c public.phone_otp_challenges%rowtype;
begin
 select * into strict c from public.phone_otp_challenges where id=p_id and user_id=p_user_id and purpose='signup' and verified_at is not null for update;
 if c.completed_at is not null then return; end if;
 insert into public.users(id,phone,name,terms_accepted_at,available_post_credits,free_post_credits,paid_post_credits)
 values(p_user_id,c.phone,'Хэрэглэгч',c.terms_accepted_at,2,2,0)
 on conflict(id) do update set terms_accepted_at=excluded.terms_accepted_at;
 perform public.save_login_phone_profile(p_user_id,c.phone,false);
 update public.phone_otp_challenges set completed_at=now(),leased_until=null where id=p_id;
end $$;
revoke all on function public.finish_phone_signup(uuid,uuid) from public,anon,authenticated;
grant execute on function public.finish_phone_signup(uuid,uuid) to service_role;
commit;
