begin;
-- Reading remains governed by the existing recipient-only SELECT policy.
-- Clients may acknowledge their own notifications, never edit their contents.
revoke update on public.notifications from public, anon, authenticated;
grant update (is_read) on public.notifications to authenticated;
create policy notifications_acknowledge_own on public.notifications
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
commit;
