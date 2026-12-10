-- Restaurant, phase A, part 1 (docs/pms/restaurant.md): the hotel's outlets (restaurant, bar), their kitchen
-- and bar stations, dining zones and tables on a floor plan, and the course and station of each menu item.
-- Set-up data only: a few dozen rows that barely grow.

create type public.outlet_kind as enum ('restaurant', 'bar');
create type public.course as enum ('drink', 'starter', 'main', 'dessert');
create type public.table_shape as enum ('square', 'round', 'rect');

-- A point of sale with its own floor plan, stations and till: the restaurant, the bar.
create table public.outlets (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id),
  name text not null check (length(trim(name)) > 0),
  kind public.outlet_kind not null default 'restaurant',
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index outlets_property_id_idx on public.outlets (property_id);

-- Where orders are prepared: hot kitchen, cold kitchen, pastry, bar. Each gets its own screen or printer.
create table public.stations (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references public.outlets (id),
  name text not null check (length(trim(name)) > 0),
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index stations_outlet_id_idx on public.stations (outlet_id);

-- Dining room, terrace…: each zone has its own floor plan.
create table public.dining_zones (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references public.outlets (id),
  name text not null check (length(trim(name)) > 0),
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index dining_zones_outlet_id_idx on public.dining_zones (outlet_id);

create table public.dining_tables (
  id uuid primary key default gen_random_uuid(),
  zone_id uuid not null references public.dining_zones (id),
  label text not null check (length(trim(label)) between 1 and 12),
  seats smallint not null default 4 check (seats between 1 and 40),
  shape public.table_shape not null default 'square',
  -- Position of the table's centre on the plan, in % of the plan's width and height.
  x numeric(5, 2) not null default 50 check (x between 0 and 100),
  y numeric(5, 2) not null default 50 check (y between 0 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index dining_tables_label_idx on public.dining_tables (zone_id, lower(label)) where deleted_at is null;

-- Menu routing: a category belongs to one outlet (or every outlet of its property), sets the course, and sends
-- its items to a station; an item can go to another station.
alter table public.menu_categories
  add column outlet_id uuid references public.outlets (id),
  add column course public.course not null default 'main',
  add column station_id uuid references public.stations (id);
alter table public.menu_items add column station_id uuid references public.stations (id);
create index menu_categories_outlet_id_idx on public.menu_categories (outlet_id);
create index menu_categories_station_id_idx on public.menu_categories (station_id);
create index menu_items_station_id_idx on public.menu_items (station_id);

create trigger outlets_updated_at before update on public.outlets for each row execute function public.set_updated_at();
create trigger stations_updated_at before update on public.stations for each row execute function public.set_updated_at();
create trigger dining_zones_updated_at before update on public.dining_zones for each row execute function public.set_updated_at();
create trigger dining_tables_updated_at before update on public.dining_tables for each row execute function public.set_updated_at();

-- True for owners and managers, and for active staff of one of the given departments. Used by the restaurant's
-- service tables (orders, kitchen) in the next migrations.
create function private.in_department(variadic depts public.department[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select private.is_manager()) or exists (
    select 1 from public.staff_members
    where user_id = (select auth.uid()) and active and deleted_at is null and department = any (depts)
  );
$$;
revoke execute on function private.in_department(public.department[]) from public, anon;
grant execute on function private.in_department(public.department[]) to authenticated;

alter table public.outlets enable row level security;
alter table public.stations enable row level security;
alter table public.dining_zones enable row level security;
alter table public.dining_tables enable row level security;

-- Like the menu: the whole team reads the set-up, owners and managers change it. Separate insert, update and
-- delete policies, so reads are checked by one policy only.
do $$
declare t text;
begin
  foreach t in array array['outlets', 'stations', 'dining_zones', 'dining_tables'] loop
    execute format('create policy "team reads %1$s" on public.%1$I for select to authenticated using ((select private.my_role()) is not null)', t);
    execute format('create policy "managers add %1$s" on public.%1$I for insert to authenticated with check ((select private.is_manager()))', t);
    execute format('create policy "managers change %1$s" on public.%1$I for update to authenticated using ((select private.is_manager())) with check ((select private.is_manager()))', t);
    execute format('create policy "managers delete %1$s" on public.%1$I for delete to authenticated using ((select private.is_manager()))', t);
  end loop;
end $$;
revoke all on public.outlets, public.stations, public.dining_zones, public.dining_tables from anon;
