# Pick Up, the real app

The prototype in `../prototype` is a simulation. This folder is the same design running for real: real accounts, real groups, friends on their own phones, live shared runs and chat, a real map with real routes, the driver's own GPS, and notifications. It installs from a link to the phone's Home Screen (a web app; no App Store).

```
npm install
npm run dev      # http://localhost:5465
npm run build
```

`http://localhost:5465/?local` (development only) runs the whole app against a database kept in the browser, where **each tab is a different person**. Open two tabs to drive in one and ride in the other. Nothing is sent to Supabase in this mode. The dev console handle is `pickup.getState()`.

## What it needs before it runs for real

1. **The database.** Paste `supabase/pickup.sql` into the Supabase SQL editor and run it once (same project as Studdy and the island; every table is prefixed `pickup_`). It is safe to run again.
2. **`.env`** with the project's public address and keys (see `.env.example`). The local copy was taken from `../../island/.env`.
3. **Notifications (optional).** Deploy `supabase/functions/pickup-push` and give it the three secrets in `.env.push` (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`). `.env.push` holds a private key and is never committed. Without the function the app works; people just get no notification while it is closed.
4. **A secure web address.** Location and notifications need https, so the phone cannot use the dev server over Wi-Fi. The Turnstile sign-in check must also list the address.

## On an iPhone

Open the link in Safari, tap Share, then Add to Home Screen, and open Pick Up from there. The account is made on first open and lives in the Home Screen copy, which is why the app asks for that step before the name. An invite link (`?g=CODE`) carries through the install.

## What is real, and its limits

- **Accounts** are anonymous Supabase accounts tied to the phone. There is no phone number or email, so deleting the app from the Home Screen loses the account.
- **The car's position** is the driver's phone GPS, sent every few seconds while Pick Up is open on the screen. A web app cannot track with the screen locked or while the driver is in their maps app; during that time riders see the car placed along the route by the clock, and the times fall back to the plan. The car reaching a stop is detected within 70 m, or the driver taps "I'm here".
- **Routes and times** come from the public OSRM demo server, **address search** from Photon then Nominatim, and **map tiles** from OpenFreeMap (all OpenStreetMap data, no keys). These are free services with no guarantee; each falls back to a straight-line estimate. Addresses people type are sent to those services.
- **Notifications** are sent when something happens (a plan is sent, the driver leaves, someone gets in, the car is outside, someone asks to join). The timed "start getting ready" nudge shows only if the app is open; sending it to a closed phone needs a scheduled job and is not built.
- **No Live Activity** and no Lock Screen countdown: those need a native app.

## Where things live

- `supabase/pickup.sql`: tables, access rules and the four functions the app calls. `supabase/test/run.mjs` checks the rules on a local Postgres (run it from `../../island`, which has PGlite: `node ../pickup/app/supabase/test/run.mjs supabase/test/stub.sql`).
- `src/cloud.ts`: sign-in, loading, live updates, push. `src/localdb.ts`: the `?local` stand-in.
- `src/store.ts`: database rows turned into what the screens read, and every action (plan, start, here, pick up, ask, join, chat).
- `src/lib/run.ts`: plan maths and where a run stands against it. `src/lib/geo.ts`: search, routes, line maths. `src/lib/time.ts`: the app's clock.
- `src/RunMap.tsx`: the MapLibre map. `src/screens/`: the same screens as the prototype, on real data.
