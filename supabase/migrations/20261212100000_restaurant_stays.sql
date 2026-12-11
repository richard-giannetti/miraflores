-- Restaurant Phase B, part 1 (docs/pms/restaurant.md, R7): tie the tables to the hotel stays.
--   - Online check-in asks hotel guests for allergies and dietary needs; kept only until 30 days after departure.
--   - A table can be linked to an in-house stay: the guest's allergies flow onto it, and the bill offers charge to room.
--   - Charge to room: the guest signs on the tablet; signatures are kept 90 days (enough to settle a dispute at check-out).
--   - The stay's invoice picks up its room charges (done in the app from dining_payments.reservation_id).

-- ---------- Allergies from online check-in ----------
alter table public.checkins
  add column allergies text[] not null default '{}',
  add column diet_note text not null default '' check (length(diet_note) <= 300);

create or replace function private.valid_allergens(a text[]) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(a <@ array['gluten', 'crustaceans', 'eggs', 'fish', 'peanuts', 'soy', 'milk', 'nuts', 'celery', 'mustard',
    'sesame', 'sulphites', 'lupin', 'molluscs']::text[], true) and coalesce(cardinality(a), 0) <= 14;
$$;
alter table public.checkins add constraint checkins_allergies_check check (private.valid_allergens(allergies));

-- The guest page also learns whether this is a hotel stay (only hotels ask about allergies) and what was given.
create or replace function public.checkin_get(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.checkins;
  r public.reservations;
  u public.units;
  p public.properties;
  g public.guests;
begin
  select * into c from public.checkins where token = p_token;
  if c.id is null then return null; end if;
  select * into r from public.reservations where id = c.reservation_id and deleted_at is null and status <> 'cancelled';
  if r.id is null or r.check_out + 7 < (now() at time zone 'Europe/Madrid')::date then return null; end if;
  select * into u from public.units where id = r.unit_id;
  select * into p from public.properties where id = u.property_id;
  select * into g from public.guests where id = r.guest_id;
  return jsonb_build_object(
    'status', c.status,
    'villa', p.name,
    'locality', p.locality,
    'check_in', r.check_in,
    'check_out', r.check_out,
    'check_in_time', to_char(p.check_in_time, 'HH24:MI'),
    'check_out_time', to_char(p.check_out_time, 'HH24:MI'),
    'adults', r.adults,
    'children', r.children,
    'guest_first_name', coalesce(g.first_name, ''),
    'hotel', p.kind = 'hotel',
    'allergies', to_jsonb(c.allergies),
    'diet_note', c.diet_note,
    'rules', (select coalesce(jsonb_agg(jsonb_build_object('title', gi.title, 'body', gi.body) order by gi.sort), '[]')
              from public.guide_items gi where gi.property_id = p.id and gi.kind = 'rules' and gi.deleted_at is null),
    'guide', case when c.status = 'complete' then
              (select coalesce(jsonb_agg(jsonb_build_object('kind', gi.kind, 'title', gi.title, 'body', gi.body) order by gi.sort), '[]')
               from public.guide_items gi where gi.property_id = p.id and gi.kind <> 'rules' and gi.deleted_at is null)
             else null end
  );
end;
$$;

-- Hotel guests give (or later correct) their allergies while the link works.
create function public.checkin_set_diet(p_token text, p_allergies text[], p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare info jsonb := public.checkin_get(p_token);
begin
  if info is null then raise exception 'Invalid link' using errcode = 'P0002'; end if;
  if not (info ->> 'hotel')::boolean then raise exception 'Only for hotel stays' using errcode = 'P0001'; end if;
  if not private.valid_allergens(coalesce(p_allergies, '{}')) then raise exception 'Unknown allergen' using errcode = 'P0001'; end if;
  update public.checkins set allergies = coalesce(p_allergies, '{}'), diet_note = left(trim(coalesce(p_note, '')), 300)
  where token = p_token;
end;
$$;
revoke execute on function public.checkin_set_diet(text, text[], text) from public;
grant execute on function public.checkin_set_diet(text, text[], text) to anon, authenticated;

-- ---------- In-house guests for the restaurant ----------
-- Waiters can't read guests or check-ins; this gives them only what service needs, for one hotel.
create function public.in_house_guests(p_property uuid) returns table (
  reservation_id uuid, unit_id uuid, guest_name text, adults smallint, children smallint,
  check_in date, check_out date, allergies text[], diet_note text
)
language sql stable security definer set search_path = '' as $$
  select r.id, r.unit_id, trim(coalesce(g.first_name, '') || ' ' || coalesce(g.last_name, '')), r.adults::smallint, r.children::smallint,
    r.check_in, r.check_out, coalesce(c.allergies, '{}'), coalesce(c.diet_note, '')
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

-- ---------- A table linked to a stay ----------
alter table public.dining_checks add column reservation_id uuid references public.reservations (id) on delete set null;
create index dining_checks_reservation_id_idx on public.dining_checks (reservation_id);

create function private.check_stay() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.reservation_id is not null and (tg_op = 'INSERT' or new.reservation_id is distinct from old.reservation_id) and not exists (
    select 1 from public.reservations r join public.units u on u.id = r.unit_id
    where r.id = new.reservation_id and r.status = 'checked_in' and r.deleted_at is null
      and u.property_id = (select property_id from public.outlets where id = new.outlet_id)
  ) then
    raise exception 'that guest isn''t checked in at this hotel';
  end if;
  return new;
end;
$$;
revoke execute on function private.check_stay() from public, anon, authenticated;
create trigger dining_checks_stay before insert or update of reservation_id on public.dining_checks
  for each row execute function private.check_stay();

-- ---------- Signature for a room charge ----------
create table public.room_charge_signatures (
  payment_id uuid primary key references public.dining_payments (id) on delete cascade,
  -- A small PNG (the tablet sends a 600 px wide copy).
  signature text not null check (signature like 'data:image/png;base64,%' and length(signature) <= 60000),
  created_at timestamptz not null default now()
);
alter table public.room_charge_signatures enable row level security;
create policy "floor signs room charges" on public.room_charge_signatures for insert to authenticated
  with check (
    (select private.in_department('restaurant', 'management'))
    and exists (select 1 from public.dining_payments p where p.id = payment_id and p.method = 'room' and p.created_at > now() - interval '15 minutes')
  );
create policy "managers read signatures" on public.room_charge_signatures for select to authenticated
  using ((select private.is_restaurant_manager()) or (select private.my_role()) in ('owner', 'manager'));

-- ---------- Retention ----------
-- Allergies are health data: cleared 30 days after departure. Signatures: deleted after 90 days.
create function private.purge_stay_dining_data() returns void
language sql security definer set search_path = '' as $$
  update public.checkins c set allergies = '{}', diet_note = ''
  from public.reservations r
  where r.id = c.reservation_id and r.check_out < (now() at time zone 'Europe/Madrid')::date - 30
    and (c.allergies <> '{}' or c.diet_note <> '');
  delete from public.room_charge_signatures where created_at < now() - interval '90 days';
$$;
revoke execute on function private.purge_stay_dining_data() from public, anon, authenticated;
select cron.schedule('purge-stay-dining-data', '40 3 * * *', 'select private.purge_stay_dining_data()');
