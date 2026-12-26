-- Security hardening after the December 2026 review. No data is changed or deleted, and nothing here grows.

-- 1. Signatures are drawn on the page as an image. Only real base64 image data is accepted: the old check looked
--    at the first characters only, so markup could follow them.
alter table public.checkins add constraint checkins_signature_check
  check (signature is null or (signature ~ '^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$' and length(signature) <= 300000));
alter table public.room_charge_signatures drop constraint room_charge_signatures_signature_check;
alter table public.room_charge_signatures add constraint room_charge_signatures_signature_check
  check (signature ~ '^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$' and length(signature) <= 60000);

-- 2. Two-step login. It's optional, but a login that has it switched on gets nothing with the password alone:
--    every rule goes through these helpers. Supabase marks a session that passed the second step as aal2.
create function private.second_step_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
    or not exists (select 1 from auth.mfa_factors where user_id = (select auth.uid()) and status = 'verified');
$$;
revoke execute on function private.second_step_ok() from public, anon;
grant execute on function private.second_step_ok() to authenticated;

create or replace function private.my_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = (select auth.uid()) and (select private.second_step_ok());
$$;
create or replace function private.is_manager() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select private.my_role()) in ('owner', 'manager'), false);
$$;
create or replace function private.my_staff_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.staff_members where user_id = (select auth.uid()) and deleted_at is null and (select private.second_step_ok());
$$;
create or replace function private.in_department(variadic depts public.department[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select private.is_manager()) or ((select private.second_step_ok()) and exists (
    select 1 from public.staff_members
    where user_id = (select auth.uid()) and active and deleted_at is null and department = any (depts)
  ));
$$;

-- 3. Staff logins see who stays where and when, not what was paid or the family's notes. Owners and managers read
--    the table; staff screens use this function instead (recent and coming stays only).
alter policy "team reads reservations" on public.reservations using ((select private.is_manager()));
alter policy "team reads reservations" on public.reservations rename to "managers read reservations";
create function public.staff_stays()
returns table (id uuid, unit_id uuid, guest_id uuid, kind public.reservation_kind, status public.reservation_status,
  source public.reservation_source, check_in date, check_out date, adults integer, children integer, board text,
  title text, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.id, r.unit_id, r.guest_id, r.kind, r.status, r.source, r.check_in, r.check_out, r.adults::integer, r.children::integer,
    r.board, r.title, r.updated_at
  from public.reservations r
  where r.deleted_at is null and r.status <> 'cancelled' and r.check_out >= current_date - 100
    and (select private.my_role()) is not null;
$$;
revoke execute on function public.staff_stays() from public, anon;
grant execute on function public.staff_stays() to authenticated;

-- 4. The private calendar links (Airbnb's and ours) are for owners and managers only. A new column on units must be
--    added to this grant for the PMS to read it.
revoke select on public.units from authenticated, anon;
grant select (id, property_id, name, kind, capacity, bedrooms, sort, active, created_at, updated_at, deleted_at)
  on public.units to authenticated;
create function public.calendar_links()
returns table (id uuid, name text, property_id uuid, airbnb_ical_url text, ical_token uuid)
language sql stable security definer set search_path = '' as $$
  select u.id, u.name, u.property_id, u.airbnb_ical_url, u.ical_token
  from public.units u
  where u.deleted_at is null and (select private.is_manager())
  order by u.sort;
$$;
revoke execute on function public.calendar_links() from public, anon;
grant execute on function public.calendar_links() to authenticated;
