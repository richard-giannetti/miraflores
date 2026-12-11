-- Hotel reports (R7): restaurant and bar revenue for a hotel over a period, for revenue per occupied room.
-- Summed in the database (a year of payments is too many rows to send to the app). Meals included in the board plan
-- ('board') are left out: they're part of the room revenue already.
create function public.restaurant_revenue(p_property uuid, p_from date, p_to date) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(p.amount), 0)
  from public.dining_payments p
  join public.till_sessions s on s.id = p.session_id
  join public.outlets o on o.id = s.outlet_id
  where o.property_id = p_property and p.method <> 'board'
    and s.opened_at >= (p_from::timestamp at time zone 'Europe/Madrid') and s.opened_at < (p_to::timestamp at time zone 'Europe/Madrid')
    and (select private.my_role()) in ('owner', 'manager');
$$;
revoke execute on function public.restaurant_revenue(uuid, date, date) from public, anon;
grant execute on function public.restaurant_revenue(uuid, date, date) to authenticated;
