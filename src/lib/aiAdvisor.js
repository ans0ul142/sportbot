import { supabase } from './supabase'; // Adaptez selon le chemin de votre client Supabase

/**
 * Analyse un match spécifique et choisit le meilleur pari 1xBet selon la stratégie
 */
export async function analyzeMatchWithAI({ match, markets, strategy }) {
  // Pré-filtrage strict côté client selon le plancher de cote de la stratégie (ex: 1.45)
  const eligibleMarkets = markets.filter((m) => Number(m.odds) >= (strategy.minOdds || 1.45));

  if (eligibleMarkets.length === 0) {
    throw new Error("Aucun marché disponible ne respecte la cote minimale de cette stratégie.");
  }

  const { data, error } = await supabase.functions.invoke('sports-ai-advisor', {
    body: {
      action: 'analyze_match',
      match: {
        id: match.id,
        name: `${match.homeTeam} vs ${match.awayTeam}`,
        discipline: match.sport || match.discipline,
        league: match.league,
        date: match.date,
        stats: match.stats || {},
      },
      available_markets: eligibleMarkets,
      strategy: {
        name: strategy.name,
        rules: strategy.rules,
      },
    },
  });

  if (error) throw error;
  return data;
}

/**
 * Génère un ticket combiné 1xBet (3 à 5 matchs) pour une discipline donnée
 */
export async function generateDisciplineComboWithAI({ discipline, matches, strategy }) {
  // On ne garde que les matchs de la discipline avec au moins un marché valide (>= plancher)
  const candidates = matches
    .filter((m) => (m.sport || m.discipline)?.toLowerCase() === discipline.toLowerCase())
    .map((m) => ({
      id: m.id,
      name: `${m.homeTeam} vs ${m.awayTeam}`,
      markets: (m.markets || []).filter((mk) => Number(mk.odds) >= (strategy.minOdds || 1.45)),
    }))
    .filter((m) => m.markets.length > 0)
    .slice(0, 15); // Limite à 15 matchs max pour garder une réponse rapide et gratuite

  const { data, error } = await supabase.functions.invoke('sports-ai-advisor', {
    body: {
      action: 'generate_combo',
      discipline,
      matches_list: candidates,
      strategy: {
        name: strategy.name,
        rules: strategy.rules,
      },
    },
  });

  if (error) throw error;
  return data;
}
