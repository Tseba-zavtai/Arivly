begin;
alter table public.system_announcements
  add column link_url text,
  add column link_label text not null default 'Дэлгэрэнгүй',
  add column click_count bigint not null default 0 check (click_count >= 0);

create function public.record_announcement_click(p_target_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  update public.system_announcements set click_count=click_count+1
  where id=p_target_id and is_active=true
    and (start_at is null or start_at<=now()) and (end_at is null or end_at>=now())
    and link_url is not null
    and link_url !~ '[[:space:]]' and position(chr(92) in link_url)=0
    and (link_url ~ '^https://[^/[:space:]]+' or (link_url like '/%' and link_url not like '//%'));
  return found;
end $$;
revoke all on function public.record_announcement_click(uuid) from public,anon,authenticated;
grant execute on function public.record_announcement_click(uuid) to anon,authenticated;
commit;
