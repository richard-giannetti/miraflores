-- Restaurant, phase A, part 3 (docs/pms/restaurant.md, R5–R6): paying the bill, and each outlet's till with its
-- opening float, cash movements and cash-up (arqueo).
--
-- Rules (Ley 11/2021, anti-fraud): payments and cash movements are never edited or deleted; a mistake is
-- corrected by a negative payment. A closed till session is locked. Discounts and invitations need a reason and
-- the hotel manager (owner/manager role, or the management department).
--
-- Invoices: the bill printed here is a pre-bill (cuenta). Numbered simplified invoices for the restaurant, and
-- VeriFactu, go through the invoicing module and its certified provider, decided with the gestor before opening.

create type public.pay_method as enum ('cash', 'card', 'bizum', 'room', 'house');

create table public.till_sessions (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references public.outlets (id),
  opened_by uuid references public.profiles (id) default auth.uid(),
  opened_at timestamptz not null default now(),
  opening_float numeric(10, 2) not null default 0 check (opening_float >= 0),
  closed_by uuid references public.profiles (id),
  closed_at timestamptz,
  counted_cash numeric(10, 2),
  counted_card numeric(10, 2),
  close_note text not null default ''
);
create index till_sessions_outlet_id_idx on public.till_sessions (outlet_id, opened_at desc);
create index till_sessions_opened_by_idx on public.till_sessions (opened_by);
create index till_sessions_closed_by_idx on public.till_sessions (closed_by);
create index till_sessions_closed_at_idx on public.till_sessions (closed_at);
-- One open session per outlet.
create unique index till_sessions_one_open on public.till_sessions (outlet_id) where closed_at is null;

create table public.dining_payments (
  id uuid primary key default gen_random_uuid(),
  check_id uuid not null references public.dining_checks (id) on delete cascade,
  session_id uuid not null references public.till_sessions (id) on delete cascade,
  method public.pay_method not null,
  -- Negative to correct a mistake (manager only).
  amount numeric(10, 2) not null check (amount <> 0),
  tip numeric(10, 2) not null default 0 check (tip >= 0),
  -- Charge to room: the hotel stay that will pay it.
  reservation_id uuid references public.reservations (id),
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  check (method <> 'room' or reservation_id is not null)
);
create index dining_payments_check_id_idx on public.dining_payments (check_id);
create index dining_payments_session_id_idx on public.dining_payments (session_id);
create index dining_payments_reservation_id_idx on public.dining_payments (reservation_id);
create index dining_payments_created_by_idx on public.dining_payments (created_by);

-- Cash put in or taken out of the drawer (paying a supplier, change from the bank).
create table public.till_movements (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.till_sessions (id) on delete cascade,
  amount numeric(10, 2) not null check (amount <> 0),
  reason text not null check (length(trim(reason)) > 0),
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index till_movements_session_id_idx on public.till_movements (session_id);
create index till_movements_created_by_idx on public.till_movements (created_by);

-- Discounts on a check: an amount off with a reason. An invitation is a discount of the whole bill.
alter table public.dining_checks
  add column discount numeric(10, 2) not null default 0 check (discount >= 0),
  add column discount_reason text,
  add column discount_by uuid references public.profiles (id),
  add check (discount = 0 or length(trim(coalesce(discount_reason, ''))) > 0);
create index dining_checks_discount_by_idx on public.dining_checks (discount_by);

-- What a check comes to: its items not voided, minus the discount.
create function public.check_total(p_check uuid) returns numeric
language sql stable security invoker set search_path = '' as $$
  select greatest(0, coalesce((select sum(unit_price * qty) from public.check_items where check_id = p_check and status <> 'void'), 0)
    - (select discount from public.dining_checks where id = p_check));
$$;

create function private.is_restaurant_manager() returns boolean
language sql stable security definer set search_path = '' as $$
  select (select private.is_manager()) or (select private.in_department('management'));
$$;
revoke execute on function private.is_restaurant_manager() from public, anon;
grant execute on function private.is_restaurant_manager() to authenticated;

-- Extend the check guard: discounts by managers only; a check is paid only when payments cover it and nothing is
-- left unsent.
create or replace function private.dining_check_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare paid numeric;
begin
  if old.status <> 'open' then raise exception 'check is closed'; end if;
  new.outlet_id := old.outlet_id;
  new.opened_by := old.opened_by;
  new.opened_at := old.opened_at;
  if (new.discount, new.discount_reason) is distinct from (old.discount, old.discount_reason) then
    if not (select private.is_restaurant_manager()) then raise exception 'only the manager can give a discount'; end if;
    new.discount_by := (select auth.uid());
  else
    new.discount_by := old.discount_by;
  end if;
  if new.status = 'cancelled' then
    if exists (select 1 from public.check_items where check_id = old.id and status <> 'void') then
      raise exception 'a check with items can''t be cancelled';
    end if;
    new.closed_at := now();
  elsif new.status = 'paid' then
    if exists (select 1 from public.check_items where check_id = old.id and status in ('new', 'held')) then
      raise exception 'send or remove the unsent items first';
    end if;
    select coalesce(sum(amount), 0) into paid from public.dining_payments where check_id = old.id;
    if paid + 0.005 < greatest(0, coalesce((select sum(unit_price * qty) from public.check_items where check_id = old.id and status <> 'void'), 0) - new.discount) then
      raise exception 'the payments don''t cover the bill';
    end if;
    new.closed_at := now();
  end if;
  return new;
end;
$$;

-- Payments go into the outlet's open till, on an open check; corrections (negative) are for managers.
create function private.payment_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c public.dining_checks; s public.till_sessions;
begin
  select * into c from public.dining_checks where id = new.check_id;
  if c.status <> 'open' then raise exception 'check is closed'; end if;
  select * into s from public.till_sessions where outlet_id = c.outlet_id and closed_at is null;
  if s.id is null then raise exception 'open the till first'; end if;
  new.session_id := s.id;
  if new.amount < 0 and not (select private.is_restaurant_manager()) then raise exception 'only the manager can correct a payment'; end if;
  if new.method = 'room' and not exists (
    select 1 from public.reservations r join public.units u on u.id = r.unit_id
    where r.id = new.reservation_id and r.status = 'checked_in' and u.property_id = (select property_id from public.outlets where id = c.outlet_id)
  ) then
    raise exception 'charge to room needs a guest checked in at this hotel';
  end if;
  new.created_at := now();
  new.created_by := (select auth.uid());
  return new;
end;
$$;
revoke execute on function private.payment_insert() from public, anon, authenticated;
create trigger dining_payments_insert before insert on public.dining_payments for each row execute function private.payment_insert();

create function private.movement_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.till_sessions where id = new.session_id and closed_at is not null) then raise exception 'the till is closed'; end if;
  new.created_at := now();
  new.created_by := (select auth.uid());
  return new;
end;
$$;
revoke execute on function private.movement_insert() from public, anon, authenticated;
create trigger till_movements_insert before insert on public.till_movements for each row execute function private.movement_insert();

-- Only closing changes a session, once, by the manager; then it's locked.
create function private.till_session_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.closed_at is not null then raise exception 'this cash-up is closed'; end if;
  if new.closed_at is null then raise exception 'a till session can only be closed'; end if;
  if not (select private.is_restaurant_manager()) then raise exception 'only the manager can close the till'; end if;
  if new.counted_cash is null then raise exception 'count the cash first'; end if;
  if exists (select 1 from public.dining_checks where outlet_id = old.outlet_id and status = 'open'
             and exists (select 1 from public.dining_payments p where p.check_id = dining_checks.id)) then
    raise exception 'a check with payments is still open';
  end if;
  new.outlet_id := old.outlet_id; new.opened_by := old.opened_by; new.opened_at := old.opened_at; new.opening_float := old.opening_float;
  new.closed_at := now();
  new.closed_by := (select auth.uid());
  return new;
end;
$$;
revoke execute on function private.till_session_update() from public, anon, authenticated;
create trigger till_sessions_update before update on public.till_sessions for each row execute function private.till_session_update();

alter table public.till_sessions enable row level security;
alter table public.dining_payments enable row level security;
alter table public.till_movements enable row level security;

create policy "floor reads tills" on public.till_sessions for select to authenticated
  using ((select private.in_department('restaurant', 'management')));
create policy "floor opens tills" on public.till_sessions for insert to authenticated
  with check ((select private.in_department('restaurant', 'management')) and closed_at is null);
create policy "manager closes tills" on public.till_sessions for update to authenticated
  using ((select private.is_restaurant_manager())) with check ((select private.is_restaurant_manager()));
create policy "floor reads payments" on public.dining_payments for select to authenticated
  using ((select private.in_department('restaurant', 'management')));
create policy "floor takes payments" on public.dining_payments for insert to authenticated
  with check ((select private.in_department('restaurant', 'management')));
create policy "floor reads movements" on public.till_movements for select to authenticated
  using ((select private.in_department('restaurant', 'management')));
create policy "floor records movements" on public.till_movements for insert to authenticated
  with check ((select private.in_department('restaurant', 'management')));
revoke all on public.till_sessions, public.dining_payments, public.till_movements from anon;

-- Retention: like checks, 6 years. Payments go with their check or session.
select cron.unschedule('purge-old-checks');
select cron.schedule('purge-old-checks', '50 3 1 * *', $$
  delete from public.dining_checks where closed_at < now() - interval '6 years';
  delete from public.till_sessions where closed_at < now() - interval '6 years';
$$);
