begin;
alter table public.push_devices
  add column platform text check(platform in ('ios','android')),
  add column app_version text,
  add column app_build text;

-- Same ownership check and access as register_push_device; metadata is diagnostic only.
create function public.register_push_device_details(p_token text,p_platform text,p_version text,p_build text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if p_platform not in ('ios','android') or length(coalesce(p_version,''))>40 or length(coalesce(p_build,''))>40 then
    raise exception 'invalid_device_details';
  end if;
  perform public.register_push_device(p_token);
  update public.push_devices set platform=p_platform,app_version=p_version,app_build=p_build
    where token=p_token and user_id=auth.uid();
end $$;
revoke all on function public.register_push_device_details(text,text,text,text) from public,anon,authenticated;
grant execute on function public.register_push_device_details(text,text,text,text) to authenticated,service_role;
commit;
