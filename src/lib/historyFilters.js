/** Filtres et sous-filtres de l'historique (dont Stratégie Pro 1xBet). */

/**
 * Identifie la règle d'un combiné Stratégie 1xBet.
 * Les archives récentes ont `ruleId`; les tickets personnels enregistrés via
 * les tickets Stratégie conservent `rule` dans leurs picks et le libellé.
 */
export function strategyRuleId(combo) {
  if (!combo || combo.sport !== 'strategie-1xbet') return null
  if (combo.ruleId) return String(combo.ruleId)

  const label = String(combo.label || '')
  if (/SAFE 5/i.test(label)) return 'safe-5'
  if (/FUN 5/i.test(label)) return 'fun-5'
  if (/S[ÉE]CURIS[ÉE] 50/i.test(label)) return 'safe-50'
  if (/personnalis/i.test(label)) return 'other'
  if (combo.rule !== null && combo.rule !== undefined) return `rule-${combo.rule}`

  const pickRule = (combo.picks || []).find(
    (pick) => pick.rule !== null && pick.rule !== undefined,
  )?.rule
  if (pickRule !== undefined) return `rule-${pickRule}`

  const match = label.match(/\bR(\d+[A-Z]?)\b/i)
  if (match) {
    const code = match[1].toUpperCase()
    const mapped = { '9A': '9', '9B': '10', '9C': '11' }[code] || code
    return `rule-${mapped}`
  }
  return 'other'
}

/** Libellé lisible d'une règle présente dans l'historique. */
export function strategyRuleLabel(combo, id = strategyRuleId(combo)) {
  if (id === 'safe-5') return 'Safe 5'
  if (id === 'fun-5') return 'Fun 5'
  if (id === 'safe-50') return 'Combiné Sécurisé 50'
  if (id === 'other') return 'Autres'
  const pickLabel = (combo?.picks || []).find((pick) => pick.ruleLabel)?.ruleLabel
  const base = combo?.ruleLabel || pickLabel || `Règle ${String(id).replace('rule-', '')}`
  return id?.startsWith('rule-') ? `R${id.replace('rule-', '')} · ${base}` : base
}

/** Options du sous-filtre par règle pour les combinés Stratégie présents. */
export function historyRuleOptions(combos = []) {
  const options = new Map()
  for (const combo of combos || []) {
    if (combo?.sport !== 'strategie-1xbet') continue
    const id = strategyRuleId(combo)
    if (id && !options.has(id)) options.set(id, strategyRuleLabel(combo, id))
  }
  const order = (id) => {
    if (id === 'safe-5') return 0
    if (id === 'fun-5') return 1
    const number = Number(String(id).replace('rule-', ''))
    return Number.isFinite(number) ? 10 + number : 100
  }
  const sorted = [...options.entries()].sort(([a], [b]) => order(a) - order(b))
  return [{ id: 'all', label: 'Toutes les règles' }, ...sorted.map(([id, label]) => ({ id, label }))]
}

/** Filtre principal de l'historique (statut, sport, règle, date). */
export function filterHistoryCombos(
  combos = [],
  { status = 'all', sport = 'all', rule = 'all', date = 'all' } = {},
) {
  return (combos || []).filter((combo) => {
    if (!combo) return false
    if (status !== 'all' && combo.status !== status) return false
    if (date !== 'all' && combo.date !== date) return false
    if (sport !== 'all' && combo.sport !== sport) return false
    if (sport === 'strategie-1xbet' && rule !== 'all' && strategyRuleId(combo) !== rule) {
      return false
    }
    return true
  })
}
