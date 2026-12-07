begin;
create table public.help_videos (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 200),
  description text,
  video_url text check (video_url is null or video_url ~ '^https://[^[:space:]]+'),
  category text not null default 'general' check (category in ('pwa','general')),
  device text not null default 'all' check (device in ('ios','android','desktop','all')),
  sort_order integer not null default 0,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  check (not is_active or video_url is not null)
);
alter table public.help_videos enable row level security;
revoke all on public.help_videos from public,anon,authenticated;
grant select on public.help_videos to anon,authenticated;
grant select,insert,update,delete on public.help_videos to service_role;
create policy help_videos_public_read on public.help_videos for select to anon,authenticated using (is_active);

insert into public.help_videos(title,category,device,sort_order) values
  ('iPhone / iPad дээр нүүр дэлгэцэд нэмэх','pwa','ios',10),
  ('Android дээр нүүр дэлгэцэд нэмэх','pwa','android',20),
  ('Компьютер дээр суулгах','pwa','desktop',30);

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('help-videos','help-videos',true,52428800,array['video/mp4','video/webm']) on conflict(id) do nothing;
create policy help_video_files_read on storage.objects for select to anon,authenticated using(bucket_id='help-videos');
create policy help_video_files_admin_insert on storage.objects for insert to authenticated with check(bucket_id='help-videos' and public.is_super_admin());
create policy help_video_files_admin_update on storage.objects for update to authenticated using(bucket_id='help-videos' and public.is_super_admin()) with check(bucket_id='help-videos' and public.is_super_admin());
create policy help_video_files_admin_delete on storage.objects for delete to authenticated using(bucket_id='help-videos' and public.is_super_admin());
commit;
