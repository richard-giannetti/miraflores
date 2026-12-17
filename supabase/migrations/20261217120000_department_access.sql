-- Which screens each staff department sees, changeable by an owner in Team → App access (it used to be fixed in
-- the PMS code). Only screens the database already lets any staff login use can be switched: today, calendar
-- (read only), cleaning and maintenance (changes limited to what's assigned to them). The restaurant screen stays
-- tied to the restaurant, kitchen and management departments, because its data is (private.in_department), and
-- the manager-only screens need the Manager role; the PMS shows those as fixed.
-- One row per department: 8 rows, no growth.

create table public.department_access (
  department public.department primary key,
  tabs text[] not null check (tabs <@ array['today', 'calendar', 'cleaning', 'maintenance', 'restaurant']::text[]),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null default auth.uid()
);
create index department_access_updated_by_idx on public.department_access (updated_by);
create trigger department_access_updated_at before update on public.department_access for each row execute function public.set_updated_at();

-- Today's rules, as they were in the code.
insert into public.department_access (department, tabs) values
  ('management', array['today', 'restaurant', 'calendar', 'cleaning', 'maintenance']),
  ('reception', array['today', 'calendar', 'cleaning', 'maintenance']),
  ('housekeeping', array['today', 'cleaning', 'maintenance']),
  ('maintenance', array['today', 'maintenance', 'cleaning']),
  ('kitchen', array['restaurant', 'today', 'maintenance']),
  ('restaurant', array['restaurant', 'today', 'maintenance']),
  ('pool', array['today', 'maintenance']),
  ('spa', array['today', 'maintenance']);

-- The restaurant screen can't be given to or taken from a department here: it follows the restaurant's own rules.
create function private.department_access_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if ('restaurant' = any (new.tabs)) is distinct from (new.department in ('management', 'kitchen', 'restaurant')) then
    raise exception 'The restaurant screen follows the restaurant''s own access rules' using errcode = 'P0001';
  end if;
  -- Everyone keeps Today, their home screen.
  if not ('today' = any (new.tabs)) then
    raise exception 'Today can''t be switched off' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger department_access_guard before insert or update on public.department_access for each row execute function private.department_access_guard();

alter table public.department_access enable row level security;
create policy "team reads department access" on public.department_access for select to authenticated
  using ((select private.my_role()) is not null);
create policy "owners change department access" on public.department_access for update to authenticated
  using ((select private.my_role()) = 'owner') with check ((select private.my_role()) = 'owner');
revoke all on public.department_access from anon;
