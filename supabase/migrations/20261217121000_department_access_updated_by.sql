-- Record who last changed a department's screens (the column default only covers inserts).
create or replace function private.department_access_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if ('restaurant' = any (new.tabs)) is distinct from (new.department in ('management', 'kitchen', 'restaurant')) then
    raise exception 'The restaurant screen follows the restaurant''s own access rules' using errcode = 'P0001';
  end if;
  -- Everyone keeps Today, their home screen.
  if not ('today' = any (new.tabs)) then
    raise exception 'Today can''t be switched off' using errcode = 'P0001';
  end if;
  new.updated_by := coalesce((select auth.uid()), new.updated_by);
  return new;
end;
$$;

-- Deleting a login must never be blocked by it having changed these rights.
alter table public.department_access drop constraint department_access_updated_by_fkey,
  add constraint department_access_updated_by_fkey foreign key (updated_by) references auth.users (id) on delete set null;
