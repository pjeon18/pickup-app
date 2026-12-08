// Pick Up: send web push notifications to people in a group.
// The app calls this with { group_id, notes: [{ to, title, body }] } and the caller's own sign-in.
// It only delivers when the caller and every recipient are members of that group.
//
// Secrets it needs (Supabase dashboard → Edge Functions → Secrets):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (a mailto: address or the app's https address)
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const url = Deno.env.get('SUPABASE_URL')!, service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const pub = Deno.env.get('VAPID_PUBLIC_KEY'), priv = Deno.env.get('VAPID_PRIVATE_KEY')
    if (!pub || !priv) return json({ error: 'push keys are not set' }, 503)
    webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') ?? 'https://pauljeon.org', pub, priv)

    // who is asking
    const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } })
    const { data: who } = await asUser.auth.getUser()
    if (!who.user) return json({ error: 'not signed in' }, 401)

    const { group_id, notes } = await req.json() as { group_id: string; notes: { to: string; title: string; body: string }[] }
    if (!group_id || !Array.isArray(notes) || notes.length === 0 || notes.length > 40) return json({ error: 'bad request' }, 400)

    const admin = createClient(url, service)
    const { data: members } = await admin.from('pickup_members').select('user_id').eq('group_id', group_id)
    const inGroup = new Set((members ?? []).map(m => m.user_id as string))
    if (!inGroup.has(who.user.id)) return json({ error: 'not in this group' }, 403)

    const wanted = notes.filter(n => inGroup.has(n.to) && n.to !== who.user!.id)
    const { data: subs } = await admin.from('pickup_push').select('endpoint, user_id, p256dh, auth').in('user_id', wanted.map(n => n.to))
    let sent = 0
    await Promise.all((subs ?? []).map(async s => {
      const n = wanted.find(x => x.to === s.user_id)
      if (!n) return
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify({ title: String(n.title).slice(0, 80), body: String(n.body).slice(0, 180) }), { TTL: 900, urgency: 'high' })
        sent++
      } catch (e) {
        // the phone removed the app or turned notifications off: forget that subscription
        const code = (e as { statusCode?: number }).statusCode
        if (code === 404 || code === 410) await admin.from('pickup_push').delete().eq('endpoint', s.endpoint)
      }
    }))
    return json({ sent })
  } catch (e) {
    return json({ error: (e as Error).message }, 500)
  }
})
