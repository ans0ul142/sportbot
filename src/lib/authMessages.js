/** Messages d'authentification Supabase (anglais) → français simple. */
const RULES = [
  [/invalid login credentials/i, 'E-mail ou mot de passe incorrect.'],
  [/email not confirmed/i, 'Confirme d’abord ton adresse : ouvre le lien reçu par e-mail.'],
  [/already (been )?registered|already exists/i, 'Un compte existe déjà avec cet e-mail. Connecte-toi.'],
  [/should be different|same.*password/i, 'Choisis un mot de passe différent de l’ancien.'],
  [/password should|weak.?password|at least \d+ char/i, 'Mot de passe trop simple : mets au moins 6 caractères, avec des lettres et des chiffres.'],
  [/rate limit|only request this after|too many/i, 'Trop de demandes. Attends quelques minutes, puis réessaie.'],
  [/error sending|smtp/i, 'L’e-mail n’a pas pu être envoyé. Réessaie plus tard ou contacte-nous.'],
  [/session.*missing|expired|invalid.*(token|link)|otp/i, 'Ce lien n’est plus valable. Demande un nouveau lien.'],
  [/fetch|network|load failed/i, 'Connexion impossible. Vérifie ton réseau.'],
]

export function authMessage(error, fallback = 'Opération impossible pour le moment.') {
  const text = String(error?.message || error || '')
  const rule = RULES.find(([pattern]) => pattern.test(text))
  if (rule) return rule[1]
  // Un message déjà en français est gardé ; un texte anglais inconnu, non.
  return /[éèàçùê’]|impossible|adresse/i.test(text) ? text : fallback
}

/** Retour d'un lien reçu par e-mail : réinitialisation demandée ou lien refusé. */
export function readAuthReturn(hash = '', search = '') {
  const params = new URLSearchParams(String(hash).replace(/^#/, ''))
  const query = new URLSearchParams(search)
  const get = (name) => params.get(name) || query.get(name) || ''
  return { recovery: get('type') === 'recovery', error: get('error_code') || get('error') }
}
