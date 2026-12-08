-- Pick Up: the real app's tables, on the same Supabase project as Studdy and the island.
-- Paste the whole file into the Supabase SQL editor and run it once. It is safe to run again.
-- Everything is prefixed pickup_ and touches nothing that belongs to the other apps.

-- ---------- tables ----------

create table if not exists public.pickup_people (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 20),
  spot_label text,
  spot_lat double precision,
  spot_lng double precision,
  wait_secs int not null default 60 check (wait_secs between 30 and 300),
  created_at timestamptz not null default now()
);

create table if not exists public.pickup_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 30),
  code text not null unique,
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.pickup_members (
  group_id uuid not null references public.pickup_groups (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create table if not exists public.pickup_runs (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.pickup_groups (id) on delete cascade,
  driver uuid not null references auth.users (id) on delete cascade,
  dest_name text not null check (char_length(dest_name) between 1 and 80),
  dest_lat double precision not null,
  dest_lng double precision not null,
  from_lat double precision not null,
  from_lng double precision not null,
  mode text not null check (mode in ('arrive', 'leave')),
  target timestamptz not null,          -- the arrive-by or leave-at time the driver picked
  leave_at timestamptz not null,
  arrive_plan timestamptz not null,
  seats int not null default 4 check (seats between 1 and 8),
  open boolean not null default false,  -- friends may ask to join (D36)
  status text not null default 'scheduled' check (status in ('scheduled', 'live', 'arrived', 'cancelled')),
  stop_secs int not null default 60,    -- the driver's wait at each door (D31)
  legs int[] not null default '{}',     -- planned seconds for each leg, pickups + 1
  meters int not null default 0,
  geom jsonb,                           -- the route as [[lng, lat], ...]
  started_at timestamptz,
  arrived_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists pickup_runs_group on public.pickup_runs (group_id, created_at desc);

create table if not exists public.pickup_stops (
  run_id uuid not null references public.pickup_runs (id) on delete cascade,
  rider uuid not null references auth.users (id) on delete cascade,
  status text not null default 'in' check (status in ('in', 'asked')),
  idx int not null default 0,
  label text,
  lat double precision,
  lng double precision,
  arrive_plan timestamptz,
  door_at timestamptz,      -- the car reached this stop
  outside_at timestamptz,   -- the rider said "I'm outside"
  in_at timestamptz,        -- the driver said they're in
  created_at timestamptz not null default now(),
  primary key (run_id, rider)
);

-- the car's last known position, kept apart from the run so a position update stays small
create table if not exists public.pickup_cars (
  run_id uuid primary key references public.pickup_runs (id) on delete cascade,
  lat double precision not null,
  lng double precision not null,
  at timestamptz not null default now()
);

create table if not exists public.pickup_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.pickup_groups (id) on delete cascade,
  who uuid not null references auth.users (id) on delete cascade,
  kind text not null default 'msg' check (kind in ('msg', 'status')),
  text text not null check (char_length(text) between 1 and 500),
  meta text not null default '' check (char_length(meta) <= 120),
  icon text check (icon in ('car', 'check', 'flag', 'users', 'pin')),
  stop boolean not null default false,
  over boolean not null default false,
  run_id uuid references public.pickup_runs (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists pickup_messages_group on public.pickup_messages (group_id, created_at desc);

create table if not exists public.pickup_reactions (
  message_id uuid not null references public.pickup_messages (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  r text not null check (r in ('up', 'down')),
  primary key (message_id, user_id)
);

-- "Need a ride": one open ask per person per group
create table if not exists public.pickup_asks (
  group_id uuid not null references public.pickup_groups (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

-- web push subscriptions, one per installed phone
create table if not exists public.pickup_push (
  endpoint text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

-- ---------- helpers (security definer, so policies can ask about membership without recursing) ----------

create or replace function public.pickup_is_member(g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from pickup_members where group_id = g and user_id = auth.uid())
$$;

create or replace function public.pickup_knows(u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from pickup_members a join pickup_members b on a.group_id = b.group_id
    where a.user_id = auth.uid() and b.user_id = u)
$$;

create or replace function public.pickup_run_group(r uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select group_id from pickup_runs where id = r
$$;

create or replace function public.pickup_run_driver(r uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select driver from pickup_runs where id = r
$$;

create or replace function public.pickup_msg_group(m uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select group_id from pickup_messages where id = m
$$;

-- ---------- row level security ----------

alter table public.pickup_people enable row level security;
alter table public.pickup_groups enable row level security;
alter table public.pickup_members enable row level security;
alter table public.pickup_runs enable row level security;
alter table public.pickup_stops enable row level security;
alter table public.pickup_cars enable row level security;
alter table public.pickup_messages enable row level security;
alter table public.pickup_reactions enable row level security;
alter table public.pickup_asks enable row level security;
alter table public.pickup_push enable row level security;

-- people: you, and anyone you share a group with
drop policy if exists "pickup people read" on public.pickup_people;
create policy "pickup people read" on public.pickup_people for select to authenticated
  using (user_id = auth.uid() or public.pickup_knows(user_id));
drop policy if exists "pickup people insert" on public.pickup_people;
create policy "pickup people insert" on public.pickup_people for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists "pickup people update" on public.pickup_people;
create policy "pickup people update" on public.pickup_people for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- groups and members: read your own; creating and joining go through the functions below
drop policy if exists "pickup groups read" on public.pickup_groups;
create policy "pickup groups read" on public.pickup_groups for select to authenticated
  using (public.pickup_is_member(id));
drop policy if exists "pickup groups rename" on public.pickup_groups;
create policy "pickup groups rename" on public.pickup_groups for update to authenticated
  using (created_by = auth.uid()) with check (created_by = auth.uid());
drop policy if exists "pickup members read" on public.pickup_members;
create policy "pickup members read" on public.pickup_members for select to authenticated
  using (public.pickup_is_member(group_id));
drop policy if exists "pickup members leave" on public.pickup_members;
create policy "pickup members leave" on public.pickup_members for delete to authenticated
  using (user_id = auth.uid());

-- runs: the group reads; only the driver writes
drop policy if exists "pickup runs read" on public.pickup_runs;
create policy "pickup runs read" on public.pickup_runs for select to authenticated
  using (public.pickup_is_member(group_id));
drop policy if exists "pickup runs insert" on public.pickup_runs;
create policy "pickup runs insert" on public.pickup_runs for insert to authenticated
  with check (driver = auth.uid() and public.pickup_is_member(group_id));
drop policy if exists "pickup runs update" on public.pickup_runs;
create policy "pickup runs update" on public.pickup_runs for update to authenticated
  using (driver = auth.uid()) with check (driver = auth.uid());
drop policy if exists "pickup runs delete" on public.pickup_runs;
create policy "pickup runs delete" on public.pickup_runs for delete to authenticated
  using (driver = auth.uid());

-- stops: the group reads; the driver writes; a rider may add an ask for themselves and remove themselves
drop policy if exists "pickup stops read" on public.pickup_stops;
create policy "pickup stops read" on public.pickup_stops for select to authenticated
  using (public.pickup_is_member(public.pickup_run_group(run_id)));
drop policy if exists "pickup stops insert" on public.pickup_stops;
create policy "pickup stops insert" on public.pickup_stops for insert to authenticated
  with check (
    public.pickup_is_member(public.pickup_run_group(run_id))
    and (public.pickup_run_driver(run_id) = auth.uid() or (rider = auth.uid() and status = 'asked')));
drop policy if exists "pickup stops update" on public.pickup_stops;
create policy "pickup stops update" on public.pickup_stops for update to authenticated
  using (public.pickup_run_driver(run_id) = auth.uid())
  with check (public.pickup_run_driver(run_id) = auth.uid());
drop policy if exists "pickup stops delete" on public.pickup_stops;
create policy "pickup stops delete" on public.pickup_stops for delete to authenticated
  using (public.pickup_run_driver(run_id) = auth.uid() or rider = auth.uid());

-- the car: the group reads; the driver writes
drop policy if exists "pickup cars read" on public.pickup_cars;
create policy "pickup cars read" on public.pickup_cars for select to authenticated
  using (public.pickup_is_member(public.pickup_run_group(run_id)));
drop policy if exists "pickup cars insert" on public.pickup_cars;
create policy "pickup cars insert" on public.pickup_cars for insert to authenticated
  with check (public.pickup_run_driver(run_id) = auth.uid());
drop policy if exists "pickup cars update" on public.pickup_cars;
create policy "pickup cars update" on public.pickup_cars for update to authenticated
  using (public.pickup_run_driver(run_id) = auth.uid())
  with check (public.pickup_run_driver(run_id) = auth.uid());

-- chat
drop policy if exists "pickup messages read" on public.pickup_messages;
create policy "pickup messages read" on public.pickup_messages for select to authenticated
  using (public.pickup_is_member(group_id));
drop policy if exists "pickup messages insert" on public.pickup_messages;
create policy "pickup messages insert" on public.pickup_messages for insert to authenticated
  with check (who = auth.uid() and public.pickup_is_member(group_id));

drop policy if exists "pickup reactions read" on public.pickup_reactions;
create policy "pickup reactions read" on public.pickup_reactions for select to authenticated
  using (public.pickup_is_member(public.pickup_msg_group(message_id)));
drop policy if exists "pickup reactions insert" on public.pickup_reactions;
create policy "pickup reactions insert" on public.pickup_reactions for insert to authenticated
  with check (user_id = auth.uid() and public.pickup_is_member(public.pickup_msg_group(message_id)));
drop policy if exists "pickup reactions update" on public.pickup_reactions;
create policy "pickup reactions update" on public.pickup_reactions for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "pickup reactions delete" on public.pickup_reactions;
create policy "pickup reactions delete" on public.pickup_reactions for delete to authenticated
  using (user_id = auth.uid());

-- asks for a ride
drop policy if exists "pickup asks read" on public.pickup_asks;
create policy "pickup asks read" on public.pickup_asks for select to authenticated
  using (public.pickup_is_member(group_id));
drop policy if exists "pickup asks insert" on public.pickup_asks;
create policy "pickup asks insert" on public.pickup_asks for insert to authenticated
  with check (user_id = auth.uid() and public.pickup_is_member(group_id));
drop policy if exists "pickup asks delete" on public.pickup_asks;
create policy "pickup asks delete" on public.pickup_asks for delete to authenticated
  using (user_id = auth.uid());

-- push subscriptions: your own only (the push function reads them with the service key)
drop policy if exists "pickup push own" on public.pickup_push;
create policy "pickup push own" on public.pickup_push for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- functions the app calls ----------

-- start a group; you are its first member. Returns the new group.
create or replace function public.pickup_create_group(p_name text) returns public.pickup_groups
language plpgsql security definer set search_path = public as $$
declare g public.pickup_groups; c text;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if (select count(*) from pickup_members where user_id = auth.uid()) >= 12 then raise exception 'too many groups'; end if;
  for attempt in 1..8 loop
    select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '')
      into c from generate_series(1, 6);
    begin
      insert into pickup_groups (name, code, created_by) values (btrim(p_name), c, auth.uid()) returning * into g;
      exit;
    exception when unique_violation then null;
    end;
  end loop;
  if g.id is null then raise exception 'could not make a code'; end if;
  insert into pickup_members (group_id, user_id) values (g.id, auth.uid());
  return g;
end $$;

-- what an invite code points at, before you join: the group's name and who is in it
create or replace function public.pickup_peek(p_code text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'id', g.id, 'name', g.name,
    'count', (select count(*) from pickup_members m where m.group_id = g.id),
    'names', coalesce((select json_agg(p.name order by m.joined_at)
                       from pickup_members m join pickup_people p on p.user_id = m.user_id
                       where m.group_id = g.id), '[]'::json))
  from pickup_groups g
  where auth.uid() is not null and g.code = upper(btrim(p_code))
$$;

-- join by invite code. Returns the group id, or null when the code is wrong or the group is full.
create or replace function public.pickup_join(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  if auth.uid() is null then return null; end if;
  select id into g from pickup_groups where code = upper(btrim(p_code));
  if g is null then return null; end if;
  if exists (select 1 from pickup_members where group_id = g and user_id = auth.uid()) then return g; end if;
  if (select count(*) from pickup_members where group_id = g) >= 30 then return null; end if;
  insert into pickup_members (group_id, user_id) values (g, auth.uid());
  return g;
end $$;

-- a rider says "I'm outside" (the only thing a rider writes on a stop)
create or replace function public.pickup_outside(p_run uuid) returns void
language sql security definer set search_path = public as $$
  update pickup_stops set outside_at = now()
  where run_id = p_run and rider = auth.uid() and status = 'in' and outside_at is null
$$;

revoke execute on function public.pickup_create_group(text) from anon, public;
revoke execute on function public.pickup_peek(text) from anon, public;
revoke execute on function public.pickup_join(text) from anon, public;
revoke execute on function public.pickup_outside(uuid) from anon, public;
grant execute on function public.pickup_create_group(text) to authenticated;
grant execute on function public.pickup_peek(text) to authenticated;
grant execute on function public.pickup_join(text) to authenticated;
grant execute on function public.pickup_outside(uuid) to authenticated;

-- ---------- table permissions ----------
-- This project does not hand out table access by default, so it is spelled out here.
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on
  public.pickup_people, public.pickup_groups, public.pickup_members, public.pickup_runs, public.pickup_stops,
  public.pickup_cars, public.pickup_messages, public.pickup_reactions, public.pickup_asks, public.pickup_push
  to authenticated;
grant all on
  public.pickup_people, public.pickup_groups, public.pickup_members, public.pickup_runs, public.pickup_stops,
  public.pickup_cars, public.pickup_messages, public.pickup_reactions, public.pickup_asks, public.pickup_push
  to service_role;
grant execute on function public.pickup_is_member(uuid), public.pickup_knows(uuid), public.pickup_run_group(uuid),
  public.pickup_run_driver(uuid), public.pickup_msg_group(uuid) to authenticated;

-- ---------- live updates ----------

do $$
declare t text;
begin
  foreach t in array array['pickup_people', 'pickup_groups', 'pickup_members', 'pickup_runs', 'pickup_stops',
                           'pickup_cars', 'pickup_messages', 'pickup_reactions', 'pickup_asks'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;
