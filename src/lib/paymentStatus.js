/** État du dernier paiement, lu dans Supabase (jamais supposé). */
const RECENT_MS = 6 * 36e5
const PAID = ['completed', 'paid', 'approved']
const REFUSED = ['failed', 'rejected']

/**
 * 'paid' | 'waiting' | 'refused' | 'none' à partir de la dernière transaction.
 * Une transaction trop ancienne ne concerne pas le paiement qui vient d'être fait.
 */
export function paymentState(transaction, now = Date.now()) {
  if (!transaction) return 'none'
  const age = now - Date.parse(transaction.created_at)
  if (!Number.isFinite(age) || age > RECENT_MS) return 'none'
  if (PAID.includes(transaction.status)) return 'paid'
  return REFUSED.includes(transaction.status) ? 'refused' : 'waiting'
}

export async function fetchLastPayment(client, userId) {
  const { data, error } = await client
    .from('payment_transactions')
    .select('reference, status, plan_id, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw error
  return data
}
