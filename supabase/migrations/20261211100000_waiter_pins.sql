-- Restaurant: waiter PINs on a shared tablet (docs/pms/restaurant.md, R11).
--
-- The tablet stays signed in with one restaurant login; each waiter unlocks it with their own 4–6 digit PIN, and
-- what they do is stamped with their staff record (waiter_id). That gives "who opened this table, who voided that
-- dish, who took this payment" and later the tip split.
--
-- PINs are hashed (bcrypt) in the private schema, never readable through the API. Five wrong tries lock that
-- waiter's PIN for five minutes. The PIN attributes work on a tablet the team trusts; it is not a login.

create table private.staff_pins (
  staff_id uuid primary key references public.staff_members (id) on delete cascade,
  pin_hash text not null,
  failed int not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table private.staff_pins enable row level security;
revoke all on private.staff_pins from public, anon, authenticated;

-- Waiters who can unlock a tablet: active restaurant and management staff, and whether they have a PIN.
create function public.pin_waiters() returns table (id uuid, full_name text, department public.department, has_pin boolean)
language sql stable security definer set search_path = '' as $$
  select s.id, s.full_name, s.department, exists (select 1 from private.staff_pins p where p.staff_id = s.id)
  from public.staff_members s
  where (select private.in_department('restaurant', 'management'))
    and s.active and s.deleted_at is null and s.department in ('restaurant', 'management')
  order by s.full_name;
$$;
revoke execute on function public.pin_waiters() from public, anon;
grant execute on function public.pin_waiters() to authenticated;

-- The hotel manager sets or clears a waiter's PIN.
create function public.set_staff_pin(p_staff uuid, p_pin text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_restaurant_manager()) then raise exception 'only the manager can set PINs'; end if;
  if not exists (select 1 from public.staff_members where id = p_staff and active and deleted_at is null and department in ('restaurant', 'management')) then
    raise exception 'PINs are for active restaurant staff';
  end if;
  if p_pin is null then
    delete from private.staff_pins where staff_id = p_staff;
    return;
  end if;
  if p_pin !~ '^[0-9]{4,6}$' then raise exception 'a PIN is 4 to 6 digits'; end if;
  insert into private.staff_pins (staff_id, pin_hash) values (p_staff, extensions.crypt(p_pin, extensions.gen_salt('bf', 8)))
  on conflict (staff_id) do update set pin_hash = excluded.pin_hash, failed = 0, locked_until = null, updated_at = now();
end;
$$;
revoke execute on function public.set_staff_pin(uuid, text) from public, anon;
grant execute on function public.set_staff_pin(uuid, text) to authenticated;

-- The tablet checks a PIN: 'ok', 'wrong' or 'locked'.
create function public.verify_staff_pin(p_staff uuid, p_pin text) returns text
language plpgsql security definer set search_path = '' as $$
declare r private.staff_pins;
begin
  if not (select private.in_department('restaurant', 'management')) then raise exception 'not allowed'; end if;
  select * into r from private.staff_pins where staff_id = p_staff for update;
  if r.staff_id is null then return 'wrong'; end if;
  if r.locked_until > now() then return 'locked'; end if;
  if r.pin_hash = extensions.crypt(coalesce(p_pin, ''), r.pin_hash) then
    update private.staff_pins set failed = 0, locked_until = null where staff_id = p_staff;
    return 'ok';
  end if;
  update private.staff_pins
    set failed = case when r.failed + 1 >= 5 then 0 else r.failed + 1 end,
        locked_until = case when r.failed + 1 >= 5 then now() + interval '5 minutes' end
    where staff_id = p_staff;
  return case when r.failed + 1 >= 5 then 'locked' else 'wrong' end;
end;
$$;
revoke execute on function public.verify_staff_pin(uuid, text) from public, anon;
grant execute on function public.verify_staff_pin(uuid, text) to authenticated;

-- Who did it, by staff record.
alter table public.dining_checks add column waiter_id uuid references public.staff_members (id);
alter table public.check_items add column waiter_id uuid references public.staff_members (id),
  add column void_waiter_id uuid references public.staff_members (id);
alter table public.dining_payments add column waiter_id uuid references public.staff_members (id);
alter table public.till_movements add column waiter_id uuid references public.staff_members (id);
create index dining_checks_waiter_id_idx on public.dining_checks (waiter_id);
create index check_items_waiter_id_idx on public.check_items (waiter_id);
create index check_items_void_waiter_id_idx on public.check_items (void_waiter_id);
create index dining_payments_waiter_id_idx on public.dining_payments (waiter_id);
create index till_movements_waiter_id_idx on public.till_movements (waiter_id);

-- The waiter named must be on the restaurant team.
create function private.check_waiter() returns trigger
language plpgsql security definer set search_path = '' as $$
declare w uuid;
begin
  -- Only read the column the table has.
  if tg_table_name = 'check_items' and tg_op = 'UPDATE' then w := new.void_waiter_id; else w := new.waiter_id; end if;
  if w is not null and not exists (
    select 1 from public.staff_members where id = w and active and deleted_at is null and department in ('restaurant', 'management')
  ) then
    raise exception 'that waiter is not on the restaurant team';
  end if;
  return new;
end;
$$;
revoke execute on function private.check_waiter() from public, anon, authenticated;
create trigger dining_checks_waiter before insert on public.dining_checks for each row execute function private.check_waiter();
create trigger check_items_waiter before insert or update of void_waiter_id on public.check_items for each row execute function private.check_waiter();
create trigger dining_payments_waiter before insert on public.dining_payments for each row execute function private.check_waiter();
create trigger till_movements_waiter before insert on public.till_movements for each row execute function private.check_waiter();

-- Who added a dish stays fixed; the voiding waiter is only kept on a void.
create or replace function private.check_item_update() returns trigger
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
  new.waiter_id := old.waiter_id;
  if new.status = 'sent' and old.status in ('new', 'held') then new.sent_at := now(); end if;
  if new.status = 'ready' and old.status <> 'ready' then new.ready_at := now(); end if;
  if new.status = 'served' and old.status <> 'served' then new.served_at := now(); end if;
  if new.status = 'void' then
    if old.status in ('new', 'held') then raise exception 'delete an unsent item instead of voiding it'; end if;
    if not (select private.in_department('restaurant', 'management')) then raise exception 'only floor staff and managers can void'; end if;
    new.voided_at := now();
    new.voided_by := (select auth.uid());
  else
    new.voided_at := null; new.voided_by := null; new.void_reason := null; new.void_waiter_id := null;
  end if;
  return new;
end;
$$;
