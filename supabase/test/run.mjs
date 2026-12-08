// Exercise pickup.sql on PGlite (Postgres in WASM) with stubbed Supabase pieces.
// Run from the island folder, which has PGlite installed: node ../pickup/app/supabase/test/run.mjs
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
const here = path.dirname(fileURLToPath(import.meta.url))
const require = createRequire(path.join(process.cwd(), 'x.js'))
const { PGlite } = await import(require.resolve('@electric-sql/pglite'))
const db = new PGlite()
await db.exec(fs.readFileSync(process.argv[2], 'utf8'))
await db.exec(`create publication supabase_realtime;`).catch(() => {})
// match the real project: no table or function access is handed out by default
await db.exec(`create role service_role nologin;`).catch(() => {})
await db.exec(`alter default privileges in schema public revoke all on tables from anon, authenticated;
  alter default privileges in schema public revoke all on sequences from anon, authenticated;
  alter default privileges in schema public revoke execute on functions from anon, authenticated;
  alter default privileges revoke execute on functions from public;`)
const sql = fs.readFileSync(path.join(here, '..', 'pickup.sql'), 'utf8')
await db.exec(sql); await db.exec(sql)
console.log('pickup.sql applied twice')
const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b', C = '00000000-0000-0000-0000-00000000000c'
const su = () => db.exec('reset role;')
const as = uid => db.exec(`reset role; set request.jwt.claim.sub = '${uid}'; set role authenticated;`)
await su(); await db.exec(`insert into auth.users (id) values ('${A}'),('${B}'),('${C}') on conflict do nothing`)
let fails = 0
const q = async (label, s, want) => {
  let got
  try { got = JSON.stringify((await db.query(s)).rows) } catch (e) { got = 'ERROR: ' + e.message }
  const ok = want === undefined || (want instanceof RegExp ? want.test(got) : got === want)
  if (!ok) fails++
  console.log((ok ? 'ok   ' : 'FAIL ') + label.padEnd(44), got.slice(0, 150))
  return got
}
await as(A)
await q('A profile', `insert into pickup_people (user_id, name) values ('${A}', 'Ana') returning name`, /Ana/)
const g = JSON.parse(await q('A creates group', `select id, code from pickup_create_group('dinner crew')`, /code/))[0]
await as(B)
await q('B profile', `insert into pickup_people (user_id, name) values ('${B}', 'Ben') returning name`, /Ben/)
await q('B cannot see group yet', `select count(*)::int n from pickup_groups`, '[{"n":0}]')
await q('B cannot see Ana yet', `select count(*)::int n from pickup_people`, '[{"n":1}]')
await q('B peeks', `select pickup_peek('${g.code.toLowerCase()}') p`, /dinner crew/)
await q('B wrong code', `select pickup_join('ZZZZZZ') j`, '[{"j":null}]')
await q('B joins', `select pickup_join('${g.code}') j`, new RegExp(g.id))
await q('B sees both people', `select count(*)::int n from pickup_people`, '[{"n":2}]')
await q('B cannot write Ana', `update pickup_people set name = 'x' where user_id = '${A}' returning name`, '[]')
await as(A)
const run = JSON.parse(await q('A posts a run', `insert into pickup_runs (group_id, driver, dest_name, dest_lat, dest_lng, from_lat, from_lng, mode, target, leave_at, arrive_plan) values ('${g.id}', '${A}', 'Rosa''s', 1, 1, 0, 0, 'leave', now(), now(), now()) returning id`, /id/))[0].id
await q('A adds B as a stop', `insert into pickup_stops (run_id, rider, idx) values ('${run}', '${B}', 0) returning idx`, /idx/)
await q('A car', `insert into pickup_cars (run_id, lat, lng) values ('${run}', 1, 2) returning lat`, /lat/)
await as(B)
await q('B sees the run', `select count(*)::int n from pickup_runs`, '[{"n":1}]')
await q('B cannot edit the run', `update pickup_runs set status = 'live' returning id`, '[]')
await q('B cannot mark in', `update pickup_stops set in_at = now() returning rider`, '[]')
await q('B cannot fake a run as A', `insert into pickup_runs (group_id, driver, dest_name, dest_lat, dest_lng, from_lat, from_lng, mode, target, leave_at, arrive_plan) values ('${g.id}', '${A}', 'x', 1, 1, 0, 0, 'leave', now(), now(), now())`, /ERROR/)
await q('B says outside', `select pickup_outside('${run}')`)
await q('B outside is set', `select outside_at is not null o from pickup_stops`, '[{"o":true}]')
await q('B message', `insert into pickup_messages (group_id, who, text) values ('${g.id}', '${B}', 'hi') returning id`, /id/)
await q('B cannot post as A', `insert into pickup_messages (group_id, who, text) values ('${g.id}', '${A}', 'hi')`, /ERROR/)
await q('B reacts', `insert into pickup_reactions (message_id, user_id, r) select id, '${B}', 'up' from pickup_messages returning r`, /up/)
await q('B asks for a ride', `insert into pickup_asks (group_id, user_id) values ('${g.id}', '${B}') returning user_id`, /user_id/)
await as(C)
await q('C profile', `insert into pickup_people (user_id, name) values ('${C}', 'Cy') returning name`, /Cy/)
await q('C sees no runs', `select count(*)::int n from pickup_runs`, '[{"n":0}]')
await q('C sees no stops', `select count(*)::int n from pickup_stops`, '[{"n":0}]')
await q('C sees no car', `select count(*)::int n from pickup_cars`, '[{"n":0}]')
await q('C sees no messages', `select count(*)::int n from pickup_messages`, '[{"n":0}]')
await q('C sees no reactions', `select count(*)::int n from pickup_reactions`, '[{"n":0}]')
await q('C cannot post to the group', `insert into pickup_messages (group_id, who, text) values ('${g.id}', '${C}', 'hi')`, /ERROR/)
await q('C cannot ask to join the run', `insert into pickup_stops (run_id, rider, status) values ('${run}', '${C}', 'asked')`, /ERROR/)
await q('C cannot add self as member', `insert into pickup_members (group_id, user_id) values ('${g.id}', '${C}')`, /ERROR/)
await q('C joins', `select pickup_join('${g.code}') j`, new RegExp(g.id))
await q('C asks to join the run', `insert into pickup_stops (run_id, rider, status) values ('${run}', '${C}', 'asked') returning status`, /asked/)
await q('C cannot add self as in', `insert into pickup_stops (run_id, rider, status) values ('${run}', '${C}', 'in')`, /ERROR/)
await as(A)
await q('A approves C', `update pickup_stops set status = 'in', idx = 1 where rider = '${C}' returning status`, /"in"/)
await q('A push row', `insert into pickup_push (endpoint, user_id, p256dh, auth) values ('e', '${A}', 'k', 'a') returning endpoint`, /e/)
await as(B)
await q('B cannot read A push', `select count(*)::int n from pickup_push`, '[{"n":0}]')
await q('B leaves the group', `delete from pickup_members where user_id = '${B}' returning user_id`, /user_id/)
await q('B sees no runs after leaving', `select count(*)::int n from pickup_runs`, '[{"n":0}]')
console.log(fails ? `${fails} FAILED` : 'all passed')
process.exit(fails ? 1 : 0)
