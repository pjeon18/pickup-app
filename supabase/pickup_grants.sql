-- Pick Up: table permissions. Safe to run more than once.
-- Signed-in people may reach the tables; the row rules in pickup.sql still decide which rows.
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
