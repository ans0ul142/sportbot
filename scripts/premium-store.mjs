/**
 * Fichiers complets de la nuit dans Supabase (table `premium_data`).
 * Secrets GitHub : SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY. Sans eux, rien
 * n'est privé et le script garde l'ancien fonctionnement.
 */
const trimmed = (value) => String(value || '').trim()

export function premiumStore(env = process.env, request = fetch) {
  const url = trimmed(env.SUPABASE_URL).replace(/\/+$/, '')
  const key = trimmed(env.SUPABASE_SERVICE_ROLE_KEY)
  if (!url || !key) return null
  const call = async (path, options = {}) => {
    const response = await request(`${url}/rest/v1/premium_data${path}`, {
      ...options,
      headers: {
        apikey: key,
        // Les nouvelles clés (sb_secret_…) ne sont pas des jetons : `apikey` suffit.
        ...(key.startsWith('sb_') ? {} : { Authorization: `Bearer ${key}` }),
        'Accept-Profile': 'public',
        'Content-Profile': 'public',
        'Content-Type': 'application/json',
        ...options.headers,
      },
      signal: AbortSignal.timeout(60000),
    })
    if (!response.ok) throw new Error(`Supabase ${response.status} : ${(await response.text()).slice(0, 200)}`)
    return response
  }
  return {
    /** Document complet, ou null s'il n'a jamais été envoyé. */
    async read(name) {
      const rows = await (await call(`?name=eq.${name}&select=data`)).json()
      return rows[0]?.data || null
    },
    async write(name, data) {
      await call('?on_conflict=name', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify([{ name, data, updated_at: new Date().toISOString() }]),
      })
    },
  }
}
