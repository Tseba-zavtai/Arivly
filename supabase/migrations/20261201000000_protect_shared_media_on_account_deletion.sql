begin;
-- Public marketing files belong to the application, even if their uploader's
-- personal account is reset. Only account-owned media buckets are eligible.
do $$
declare definition text; old_clause text := 'select bucket_id,name from storage.objects where owner_id=p_user_id::text or owner=p_user_id';
begin
 definition := pg_get_functiondef('public.delete_account_atomic(uuid)'::regprocedure);
 if position(old_clause in definition)=0 then raise exception 'Unexpected account deletion definition; inspect before applying'; end if;
 definition := replace(definition,old_clause,
 'select bucket_id,name from storage.objects where (owner_id=p_user_id::text or owner=p_user_id) and bucket_id in (''post-images'',''UserProfile'',''avatars'')');
 execute definition;
end $$;
-- Discard previously queued shared-file deletions without deleting the files.
delete from public.account_deletion_files where bucket_id not in ('post-images','UserProfile','avatars');
commit;
