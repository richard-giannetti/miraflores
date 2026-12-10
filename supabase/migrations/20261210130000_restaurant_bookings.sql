-- Restaurant, phase A, part 4 (docs/pms/restaurant.md, R8): table bookings, the walk-in waiting list, and capacity
-- per time slot so the kitchen isn't hit by 40 covers at 21:00.
--
-- Not here yet: confirmation and reminder emails (they go to guests, so the owner switches them on), online booking
-- from the website (phase D) and deposits (after card payments go live).

-- Booking rules per outlet. Times are the first and last time a table can be booked in each service.
alter table public.outlets
  add column lunch_from time not null default '13:00',
  add column lunch_to time not null default '15:30',
  add column dinner_from time not null default '20:00',
  add column dinner_to time not null default '22:30',
  add column slot_minutes int not null default 15 check (slot_minutes in (15, 30, 60)),
  add column max_covers_per_slot int not null default 24 check (max_covers_per_slot between 1 and 500),
  -- How long a table is held: up to 4 people, and bigger parties.
  add column hold_minutes int not null default 90 check (hold_minutes between 30 and 300),
  add column hold_minutes_large int not null default 120 check (hold_minutes_large between 30 and 300);

create type public.booking_status as enum ('booked', 'waiting', 'seated', 'cancelled', 'no_show');
create type public.booking_source as enum ('phone', 'walk_in', 'hotel', 'email', 'website');

create table public.dining_bookings (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references public.outlets (id),
  day date not null,
  -- Null for the waiting list.
  at time,
  covers int not null check (covers between 1 and 99),
  name text not null check (length(trim(name)) > 0),
  phone text not null default '',
  email text not null default '',
  notes text not null default '',
  source public.booking_source not null default 'phone',
  status public.booking_status not null default 'booked',
  table_id uuid references public.dining_tables (id) on delete set null,
  check_id uuid references public.dining_checks (id) on delete set null,
  reservation_id uuid references public.reservations (id) on delete set null,
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  seated_at timestamptz,
  updated_at timestamptz not null default now(),
  check (status = 'waiting' or at is not null)
);
create index dining_bookings_outlet_day_idx on public.dining_bookings (outlet_id, day);
create index dining_bookings_phone_idx on public.dining_bookings (phone) where status = 'no_show';
create index dining_bookings_table_id_idx on public.dining_bookings (table_id);
create index dining_bookings_check_id_idx on public.dining_bookings (check_id);
create index dining_bookings_reservation_id_idx on public.dining_bookings (reservation_id);
create index dining_bookings_created_by_idx on public.dining_bookings (created_by);

create trigger dining_bookings_updated_at before update on public.dining_bookings
  for each row execute function public.set_updated_at();

create function private.booking_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.outlet_id := old.outlet_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  if new.status = 'seated' and (tg_op = 'INSERT' or old.status <> 'seated') then new.seated_at := now(); end if;
  if new.table_id is not null and not exists (
    select 1 from public.dining_tables t join public.dining_zones z on z.id = t.zone_id where t.id = new.table_id and z.outlet_id = new.outlet_id
  ) then
    raise exception 'that table belongs to another outlet';
  end if;
  return new;
end;
$$;
revoke execute on function private.booking_write() from public, anon, authenticated;
create trigger dining_bookings_write before insert or update on public.dining_bookings
  for each row execute function private.booking_write();

alter table public.dining_bookings enable row level security;
create policy "floor reads bookings" on public.dining_bookings for select to authenticated
  using ((select private.in_department('restaurant', 'management')));
create policy "floor adds bookings" on public.dining_bookings for insert to authenticated
  with check ((select private.in_department('restaurant', 'management')));
create policy "floor changes bookings" on public.dining_bookings for update to authenticated
  using ((select private.in_department('restaurant', 'management')))
  with check ((select private.in_department('restaurant', 'management')));
-- No delete: a booking is cancelled or marked as a no-show, so the history stays.
revoke all on public.dining_bookings from anon;

alter publication supabase_realtime add table public.dining_bookings;

-- Retention: names and phone numbers are personal data. Two years keeps the no-show history useful.
select cron.unschedule('purge-old-checks');
select cron.schedule('purge-old-checks', '50 3 1 * *', $$
  delete from public.dining_checks where closed_at < now() - interval '6 years';
  delete from public.till_sessions where closed_at < now() - interval '6 years';
  delete from public.dining_bookings where day < current_date - interval '2 years';
$$);
