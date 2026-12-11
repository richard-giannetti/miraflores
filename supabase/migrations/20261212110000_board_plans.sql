-- Restaurant Phase B, part 2 (docs/pms/restaurant.md, R7 and R11):
--   - Board plans on hotel stays (room only, breakfast, half board, full board). Not decided for the hotel yet, so the
--     default is room only and nothing changes until a stay is given a plan.
--   - "Included in the stay" payment for meals a stay's board plan covers (drinks stay extra unless the hotel decides).
--   - Breakfast list for a day: who slept in house the night before, party size, board, allergies, departures.
--   - Tip sharing: hours worked per person from the time clock, for the restaurant manager.

-- ---------- Board plans ----------
alter table public.reservations
  add column board text not null default 'room_only' check (board in ('room_only', 'breakfast', 'half', 'full'));

alter type public.pay_method add value if not exists 'board';
-- The new value is used by the next migration (Postgres can't use a new enum value in the transaction that adds it).
