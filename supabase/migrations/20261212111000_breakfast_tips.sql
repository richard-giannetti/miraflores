-- Restaurant Phase B, part 2 continued: rules for "Included in the stay", the breakfast list and hours for tip sharing.

-- ---------- "Included in the stay" ----------
alter table public.dining_payments drop constraint dining_payments_check;
alter table public.dining_payments add constraint dining_payments_check check (method not in ('room', 'board') or reservation_id is not null);

create or replace function private.payment_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c public.dining_checks; s public.till_sessions;
begin
  select * into c from public.dining_checks where id = new.check_id;
  if c.status <> 'open' then raise exception 'check is closed'; end if;
  select * into s from public.till_sessions where outlet_id = c.outlet_id and closed_at is null;
  if s.id is null then raise exception 'open the till first'; end if;
  new.session_id := s.id;
  if new.amount < 0 and not (select private.is_restaurant_manager()) then raise exception 'only the manager can correct a payment'; end if;
  if new.method in ('room', 'board') and not exists (
    select 1 from public.reservations r join public.units u on u.id = r.unit_id
    where r.id = new.reservation_id and r.status = 'checked_in' and u.property_id = (select property_id from public.outlets where id = c.outlet_id)
  ) then
    raise exception 'charge to room needs a guest checked in at this hotel';
  end if;
  if new.method = 'board' then
    if (select board from public.reservations where id = new.reservation_id) = 'room_only' then
      raise exception 'that stay has no board plan';
    end if;
    -- A meal included in the stay carries no tip through the till.
    new.tip := 0;
  end if;
  new.created_at := now();
  new.created_by := (select auth.uid());
  return new;
end;
$$;

-- The in-house list also says each stay's board plan.
drop function public.in_house_guests(uuid);
create function public.in_house_guests(p_property uuid) returns table (
  reservation_id uuid, unit_id uuid, guest_name text, adults smallint, children smallint,
  check_in date, check_out date, allergies text[], diet_note text, board text
)
language sql stable security definer set search_path = '' as $$
  select r.id, r.unit_id, trim(coalesce(g.first_name, '') || ' ' || coalesce(g.last_name, '')), r.adults::smallint, r.children::smallint,
    r.check_in, r.check_out, coalesce(c.allergies, '{}'), coalesce(c.diet_note, ''), r.board
  from public.reservations r
  join public.units u on u.id = r.unit_id
  left join public.guests g on g.id = r.guest_id
  left join public.checkins c on c.reservation_id = r.id
  where u.property_id = p_property and r.status = 'checked_in' and r.deleted_at is null and r.kind = 'booking'
    and (select private.in_department('restaurant', 'kitchen', 'management', 'reception'))
  order by u.name;
$$;
revoke execute on function public.in_house_guests(uuid) from public, anon;
grant execute on function public.in_house_guests(uuid) to authenticated;

-- ---------- Breakfast list ----------
-- Breakfast on p_day is for whoever slept at the hotel the night before: arrived on or before the day before,
-- leaving on p_day or later. Stays not yet checked in (arriving tonight) count too, for tomorrow's list.
create function public.breakfast_list(p_property uuid, p_day date) returns table (
  reservation_id uuid, unit_id uuid, guest_name text, adults smallint, children smallint,
  board text, allergies text[], diet_note text, leaving boolean, arrival_time text, checked_in boolean
)
language sql stable security definer set search_path = '' as $$
  select r.id, r.unit_id, trim(coalesce(g.first_name, '') || ' ' || coalesce(g.last_name, '')), r.adults::smallint, r.children::smallint,
    r.board, coalesce(c.allergies, '{}'), coalesce(c.diet_note, ''), r.check_out = p_day, coalesce(c.arrival_time, ''), r.status = 'checked_in'
  from public.reservations r
  join public.units u on u.id = r.unit_id
  left join public.guests g on g.id = r.guest_id
  left join public.checkins c on c.reservation_id = r.id
  where u.property_id = p_property and r.kind = 'booking' and r.deleted_at is null
    and r.status in ('confirmed', 'checked_in', 'checked_out')
    and r.check_in < p_day and r.check_out >= p_day
    and p_day between (now() at time zone 'Europe/Madrid')::date - 1 and (now() at time zone 'Europe/Madrid')::date + 7
    and (select private.in_department('restaurant', 'kitchen', 'management', 'reception'))
  order by u.name;
$$;
revoke execute on function public.breakfast_list(uuid, date) from public, anon;
grant execute on function public.breakfast_list(uuid, date) to authenticated;

-- ---------- Tip sharing ----------
-- Hours each restaurant, kitchen or management person clocked between two days (Madrid time), cut to the period;
-- open entries count up to now. Only for the restaurant manager, who can't read other people's time entries.
create function public.tip_hours(p_from date, p_to date) returns table (staff_id uuid, full_name text, department public.department, hours numeric)
language sql stable security definer set search_path = '' as $$
  with span as (
    select (p_from::timestamp at time zone 'Europe/Madrid') as t0, ((p_to + 1)::timestamp at time zone 'Europe/Madrid') as t1
  )
  select s.id, s.full_name, s.department,
    round(coalesce(sum(extract(epoch from (least(coalesce(e.clock_out, now()), span.t1) - greatest(e.clock_in, span.t0))) / 3600)
      filter (where e.id is not null and least(coalesce(e.clock_out, now()), span.t1) > greatest(e.clock_in, span.t0)), 0)::numeric, 2)
  from public.staff_members s
  cross join span
  left join public.time_entries e on e.staff_id = s.id and e.voided_at is null and e.clock_in < span.t1 and coalesce(e.clock_out, now()) > span.t0
  where s.deleted_at is null and s.department in ('restaurant', 'kitchen', 'management')
    and p_to >= p_from and p_to - p_from <= 62
    and (select private.is_restaurant_manager())
  group by s.id, s.full_name, s.department
  order by s.department, s.full_name;
$$;
revoke execute on function public.tip_hours(date, date) from public, anon;
grant execute on function public.tip_hours(date, date) to authenticated;
