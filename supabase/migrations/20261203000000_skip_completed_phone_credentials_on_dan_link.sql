begin;

-- Linking DAN to a configured phone/password account must not restart signup.
-- A fresh DAN account uses an identity.* email and has no configured password.
create or replace function public.complete_existing_phone_credentials_on_dan_link()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.users u
  set dan_onboarding_completed_at = coalesce(new.verified_at, now())
  from auth.users a
  where u.id = new.user_id and a.id = u.id
    and u.dan_onboarding_completed_at is null
    and u.phone ~ '^\+976[0-9]{8}$'
    and lower(a.email) = 'u' || replace(u.phone, '+', '') || '@example.com'
    and nullif(a.encrypted_password, '') is not null;
  return new;
end $$;
revoke all on function public.complete_existing_phone_credentials_on_dan_link() from public, anon, authenticated, service_role;

create trigger complete_existing_phone_credentials_on_dan_link
after insert or update of user_id, verified_at on public.dan_identities
for each row execute function public.complete_existing_phone_credentials_on_dan_link();

-- Repair accounts already linked through the profile, without changing credentials.
update public.users u
set dan_onboarding_completed_at = coalesce(d.verified_at, now())
from auth.users a, public.dan_identities d
where u.id = a.id and d.user_id = u.id
  and u.dan_onboarding_completed_at is null
  and u.phone ~ '^\+976[0-9]{8}$'
  and lower(a.email) = 'u' || replace(u.phone, '+', '') || '@example.com'
  and nullif(a.encrypted_password, '') is not null;

commit;
