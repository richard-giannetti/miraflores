-- Restaurant, phase A, part 2 (docs/pms/restaurant.md, R2 and R3): orders taken on the waiters' tablets and
-- the kitchen and bar screens that work through them.
--
-- A check (cuenta) is one table's or one bar tab's order. Its items are sent to their station, marked ready by the
-- kitchen and served by the waiter. Spain's anti-fraud law (Ley 11/2021) forbids hiding sales: once an item has been
-- sent it can't be edited or deleted, only voided with a reason, and a check is never deleted from the app.
--
-- Growth: about 500 items a day at 80–100 covers, roughly 40 MB a year. Kept 6 years (Código de Comercio, art. 30),
-- then purged by a monthly job. Nothing exists until the hotel opens (2028); revisit the size before then.

create type public.check_status as enum ('open', 'paid', 'cancelled');
create type public.order_item_status as enum ('new', 'held', 'sent', 'ready', 'served', 'void');

create table public.dining_checks (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references public.outlets (id),
  -- Null for a bar tab or a counter sale.
  table_id uuid references public.dining_tables (id),
  name text not null default '',
  covers smallint not null default 0 check (covers between 0 and 200),
  -- Allergies by seat: {"0": [...]} for the whole table, {"2": ["gluten"]} for seat 2.
  allergies jsonb not null default '{}',
  status public.check_status not null default 'open',
  opened_by uuid references public.profiles (id) default auth.uid(),
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  note text not null default '',
  updated_at timestamptz not null default now(),
  check (table_id is not null or length(trim(name)) > 0)
);
create index dining_checks_outlet_status_idx on public.dining_checks (outlet_id, status);
create index dining_checks_table_id_idx on public.dining_checks (table_id);
create index dining_checks_opened_by_idx on public.dining_checks (opened_by);
create index dining_checks_closed_at_idx on public.dining_checks (closed_at);
-- A table has one open check at a time.
create unique index dining_checks_one_open_per_table on public.dining_checks (table_id) where status = 'open' and table_id is not null;

create table public.check_items (
  id uuid primary key default gen_random_uuid(),
  check_id uuid not null references public.dining_checks (id) on delete cascade,
  -- Copied from the check, so a kitchen screen can listen to its own outlet only.
  outlet_id uuid not null references public.outlets (id),
  station_id uuid references public.stations (id),
  menu_item_id uuid references public.menu_items (id),
  -- Name, price and VAT as they were when ordered, so later menu changes don't rewrite sales.
  name text not null check (length(trim(name)) > 0),
  unit_price numeric(10, 2) not null check (unit_price >= 0),
  vat_rate numeric(5, 2) not null check (vat_rate in (0, 4, 10, 21)),
  qty smallint not null default 1 check (qty between 1 and 99),
  seat smallint check (seat between 1 and 99),
  course public.course not null default 'main',
  note text not null default '',
  -- Allergens of this dish that someone at the table is allergic to: shown in red to the kitchen.
  alert text[] not null default '{}',
  status public.order_item_status not null default 'new',
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  ready_at timestamptz,
  served_at timestamptz,
  voided_at timestamptz,
  voided_by uuid references public.profiles (id),
  void_reason text,
  check (status <> 'void' or length(trim(coalesce(void_reason, ''))) > 0)
);
create index check_items_check_id_idx on public.check_items (check_id);
create index check_items_station_id_idx on public.check_items (station_id);
create index check_items_menu_item_id_idx on public.check_items (menu_item_id);
create index check_items_created_by_idx on public.check_items (created_by);
create index check_items_voided_by_idx on public.check_items (voided_by);
-- What the kitchen screens read: items still being prepared, per outlet.
create index check_items_kitchen_idx on public.check_items (outlet_id, sent_at) where status in ('sent', 'ready');

create trigger dining_checks_updated_at before update on public.dining_checks for each row execute function public.set_updated_at();

-- New items: take the outlet from the check, which must still be open.
create function private.check_item_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c public.dining_checks;
begin
  select * into c from public.dining_checks where id = new.check_id;
  if c.status <> 'open' then raise exception 'check is closed'; end if;
  new.outlet_id := c.outlet_id;
  if new.status not in ('new', 'held', 'sent') then new.status := 'new'; end if;
  if new.status = 'sent' then new.sent_at := now(); end if;
  new.created_at := now();
  new.voided_at := null; new.voided_by := null;
  return new;
end;
$$;
revoke execute on function private.check_item_insert() from public, anon, authenticated;
create trigger check_items_insert before insert on public.check_items for each row execute function private.check_item_insert();

-- Once sent, an item's content is fixed; only its progress changes, and a void needs a reason and is stamped.
create function private.check_item_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'void' then raise exception 'a voided item can''t change'; end if;
  if old.status not in ('new', 'held') and (
    new.check_id, new.menu_item_id, new.name, new.unit_price, new.vat_rate, new.qty, new.seat, new.course, new.note, new.alert, new.station_id
  ) is distinct from (
    old.check_id, old.menu_item_id, old.name, old.unit_price, old.vat_rate, old.qty, old.seat, old.course, old.note, old.alert, old.station_id
  ) then
    raise exception 'an item sent to the kitchen can''t be changed, only voided';
  end if;
  new.outlet_id := old.outlet_id;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  if new.status = 'sent' and old.status in ('new', 'held') then new.sent_at := now(); end if;
  if new.status = 'ready' and old.status <> 'ready' then new.ready_at := now(); end if;
  if new.status = 'served' and old.status <> 'served' then new.served_at := now(); end if;
  if new.status = 'void' then
    if old.status in ('new', 'held') then raise exception 'delete an unsent item instead of voiding it'; end if;
    if not (select private.in_department('restaurant', 'management')) then raise exception 'only floor staff and managers can void'; end if;
    new.voided_at := now();
    new.voided_by := (select auth.uid());
  else
    new.voided_at := null; new.voided_by := null; new.void_reason := null;
  end if;
  return new;
end;
$$;
revoke execute on function private.check_item_update() from public, anon, authenticated;
create trigger check_items_update before update on public.check_items for each row execute function private.check_item_update();

-- People can only delete what hasn't reached the kitchen. The retention job (no signed-in user) purges old checks.
create function private.check_item_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and old.status not in ('new', 'held') then
    raise exception 'an item sent to the kitchen can''t be deleted, only voided';
  end if;
  return old;
end;
$$;
revoke execute on function private.check_item_delete() from public, anon, authenticated;
create trigger check_items_delete before delete on public.check_items for each row execute function private.check_item_delete();

-- A check closes as paid (next migration) or cancelled; cancelling needs every item voided or unsent-and-removed.
create function private.dining_check_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.status <> 'open' then raise exception 'check is closed'; end if;
  new.outlet_id := old.outlet_id;
  new.opened_by := old.opened_by;
  new.opened_at := old.opened_at;
  if new.status = 'cancelled' then
    if exists (select 1 from public.check_items where check_id = old.id and status <> 'void') then
      raise exception 'a check with items can''t be cancelled';
    end if;
    new.closed_at := now();
  end if;
  return new;
end;
$$;
revoke execute on function private.dining_check_update() from public, anon, authenticated;
create trigger dining_checks_guard before update on public.dining_checks for each row execute function private.dining_check_update();

alter table public.dining_checks enable row level security;
alter table public.check_items enable row level security;

-- Floor staff, kitchen and managers see service; floor staff and managers open checks and order; the kitchen
-- marks items ready. Nobody deletes a check from the app.
create policy "service reads checks" on public.dining_checks for select to authenticated
  using ((select private.in_department('restaurant', 'kitchen', 'management')));
create policy "floor opens checks" on public.dining_checks for insert to authenticated
  with check ((select private.in_department('restaurant', 'management')) and status = 'open');
create policy "floor changes checks" on public.dining_checks for update to authenticated
  using ((select private.in_department('restaurant', 'management')))
  with check ((select private.in_department('restaurant', 'management')));
create policy "service reads items" on public.check_items for select to authenticated
  using ((select private.in_department('restaurant', 'kitchen', 'management')));
create policy "floor orders items" on public.check_items for insert to authenticated
  with check ((select private.in_department('restaurant', 'management')));
create policy "service updates items" on public.check_items for update to authenticated
  using ((select private.in_department('restaurant', 'kitchen', 'management')))
  with check ((select private.in_department('restaurant', 'kitchen', 'management')));
create policy "floor removes unsent items" on public.check_items for delete to authenticated
  using ((select private.in_department('restaurant', 'management')) and status in ('new', 'held'));
revoke all on public.dining_checks, public.check_items from anon;

-- Sold out (86): the kitchen and the floor switch a dish off and on, without the rights to edit the menu.
create function public.set_menu_item_available(p_id uuid, p_available boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.in_department('kitchen', 'restaurant', 'management')) then raise exception 'not allowed'; end if;
  update public.menu_items set available = p_available where id = p_id and deleted_at is null;
end;
$$;
revoke execute on function public.set_menu_item_available(uuid, boolean) from public, anon;
grant execute on function public.set_menu_item_available(uuid, boolean) to authenticated;

alter publication supabase_realtime add table public.menu_items;
alter publication supabase_realtime add table public.dining_checks;
alter publication supabase_realtime add table public.check_items;

-- Retention: sales records are kept 6 years, then purged (with their items) once a month.
select cron.schedule('purge-old-checks', '50 3 1 * *', $$delete from public.dining_checks where closed_at < now() - interval '6 years'$$);
