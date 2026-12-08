import { useApp, type Group } from './store'

export const inviteUrl = (code: string) => `${location.origin}${location.pathname}?g=${code}`

/** hand the invite link to the phone's share sheet, or copy it where there is none */
export async function shareInvite(g: Group) {
  const url = inviteUrl(g.code), text = `Join ${g.name} on Pick Up`
  try {
    if (navigator.share) { await navigator.share({ title: 'Pick Up', text, url }); return }
    await navigator.clipboard.writeText(url)
    useApp.getState().showToast('Invite link copied')
  } catch (e) {
    if ((e as Error).name !== 'AbortError') useApp.getState().showToast(`Invite code: ${g.code}`)
  }
}
