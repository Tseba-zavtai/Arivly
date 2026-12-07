begin;
-- Applies to older installed admin apps too: a visible collection cannot save
-- a phone-local/temporary link or reference an absent Storage object.
create function public.validate_seasonal_cover_storage() returns trigger
language plpgsql security definer set search_path='' as $$
declare prefix text := 'https://wrekrjaitokrqydkwgtg.supabase.co/storage/v1/object/public/seasonal-images/'; object_name text;
begin
 if not new.is_visible or coalesce(trim(new.cover_image_url),'')='' then return new; end if;
 if left(new.cover_image_url,length(prefix))<>prefix then
   raise exception 'Seasonal зургийг серверт upload хийж хадгална уу.';
 end if;
 object_name := split_part(split_part(substr(new.cover_image_url,length(prefix)+1),'?',1),'#',1);
 if not exists(select 1 from storage.objects where bucket_id='seasonal-images' and name=object_name) then
   raise exception 'Seasonal зургийн файл серверт алга байна. Зургаа дахин upload хийнэ үү.';
 end if;
 return new;
end $$;
revoke all on function public.validate_seasonal_cover_storage() from public,anon,authenticated;
create trigger validate_seasonal_cover_storage before insert or update of cover_image_url,is_visible
on public.seasonal_collections for each row execute function public.validate_seasonal_cover_storage();
commit;
