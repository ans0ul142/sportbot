import { createClient } from "npm:@supabase/supabase-js@2";

const MAX_PAYLOAD_LENGTH = 25000;
const MAX_MATCHES = 15;
const APP_URL = (Deno.env.get("APP_URL") || "").trim();

/** Origines officielles + tout *.vercel.app + localhost + APP_URL. */
const PUBLIC_ORIGINS = [
  "https://sportbot-ai.js.org",
  "https://sportbot-ai.vercel.app",
  "https://sportbot-nine.vercel.app",
];
const ALLOWED_HEADERS = "authorization, x-client-info, apikey, content-type";

function normalizeOrigin(value: string): string {
  const raw = String(value || "").trim();
  if (!raw || raw === "null") return "";
  try {
    const url = new URL(raw.includes("://") ? raw : `https://${raw}`);
    return url.origin;
  } catch {
    return "";
  }
}

function appOrigin(): string {
  if (!APP_URL) return "";
  return normalizeOrigin(APP_URL);
}

function corsHeaders(origin: string) {
  return {
    "Access-Control-Allow-Origin": origin || "*",
    "Access-Control-Allow-Headers": ALLOWED_HEADERS,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function isAllowedOrigin(origin: string) {
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;
  if (PUBLIC_ORIGINS.includes(normalized)) return true;
  const configured = appOrigin();
  if (configured && normalized === configured) return true;
  try {
    const url = new URL(normalized);
    if (!["http:", "https:"].includes(url.protocol)) return false;
    if (["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return true;
    if (url.hostname === "vercel.app" || url.hostname.endsWith(".vercel.app")) return true;
    return false;
  } catch {
    return false;
  }
}

function hasSupabaseCredential(req: Request): boolean {
  const apikey = (req.headers.get("apikey") || "").trim();
  const authorization = (req.headers.get("authorization") || "").trim();
  return Boolean(apikey || /^Bearer\s+/i.test(authorization));
}

function resolveAllowedOrigin(req: Request) {
  const origin = normalizeOrigin(req.headers.get("origin") || "");
  if (isAllowedOrigin(origin)) return origin;

  const referer = (req.headers.get("referer") || "").trim();
  if (referer) {
    const refOrigin = normalizeOrigin(referer);
    if (isAllowedOrigin(refOrigin)) return refOrigin;
  }

  // Requête serveur / curl / Edge-to-Edge avec apikey Supabase valide :
  // jamais de 403 sans CORS. On renvoie une origine officielle plutôt que "*".
  if (hasSupabaseCredential(req)) {
    return PUBLIC_ORIGINS[0];
  }
  return null;
}

const TOURNAMENT_PATTERN = /(world cup|coupe du monde|\bcan\b|afcon|\beuro\b|champions league|ligue des champions|\bcopa\b|europa|européen|european)/i

function scoreValue(value: unknown, max: number): number {
  if (value === true) return max
  if (value === false || value === null || value === undefined || value === "") return 0
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) return 0
    return Math.min(max, Math.max(0, value <= 1 ? value * max : value))
  }
  if (typeof value === "string") {
    const text = value.toLowerCase()
    if (/(high|fort|strong|good|oui|yes|true|derby|final|europe|titre|maintien)/.test(text)) return max
    if (/(medium|moyen|average|normal)/.test(text)) return max * 0.5
  }
  return 0
}

function strategyAiScore(context: Record<string, any> = {}) {
  const c = context && typeof context === "object" ? context : {}
  const points = (keys: string[], max: number) =>
    Math.max(0, ...keys.map((key) => scoreValue(c[key], max)))
  const stake = points(
    ["stake", "enjeu", "importance", "pressure", "knockout", "elimination", "eliminationDirecte", "final", "title", "titleRace", "titre", "europe", "european", "europeen", "relegation", "maintien", "maintenance", "derby", "rivalry", "rivalite", "mustWin", "qualification", "playoff", "cupFinal", "coupe", "topMatch"],
    20,
  )
  const tactical = points(
    ["tactical", "tactique", "tactics", "form", "forme", "formIndex", "bonneForme", "momentum", "tacticalEdge", "goodForm", "xgEdge", "styleEdge", "pressing", "qualiteTactique"],
    20,
  )
  const calendar = points(
    ["home", "homeAdvantage", "avantageDomicile", "domicile", "isHome", "rest", "rested", "repos", "calendar", "calendrier", "calendarAdvantage", "schedule", "scheduleAdvantage", "homeCrowd", "frais"],
    10,
  )
  const trap = points(
    ["trap", "piege", "noStake", "sansEnjeu", "deadRubber", "rotation", "rotationBeforeCup", "rotationAvantCoupe", "cupRotation", "motivationLow", "peuMotivation", "tired", "fatigue", "trapMatch"],
    25,
  )
  const score = Math.max(0, Math.min(100, Math.round(50 + stake + tactical + calendar - trap)))
  return {
    score,
    breakdown: { base: 50, stake, tactical, calendar, trap },
    tier: score >= 80 ? "high-confidence" : score >= 60 ? "standard" : "low",
    palier: score >= 80 ? "Haute Confiance" : score >= 60 ? "Standard" : "Surveillance",
  }
}

function learningMarketType(note: any): string {
  const raw = String(note?.market_type || note?.market || "Autre").trim()
  const text = `${raw} ${note?.selection || ""}`.toLowerCase()
  if (/^strat|stratégie|strategie/.test(raw.toLowerCase())) return "Stratégie 1xBet"
  if (/btts|deux équipes|deux equipes|both teams|les deux marquent/.test(text)) return "Les deux équipes marquent"
  if (/double chance|\b1x\b|\b12\b|\bx2\b|ou nul|pas de nul/.test(text)) return "Double chance"
  if (/over\/under|plus de|moins de|total|buts|points|sets|jeux/.test(text)) return "Over/Under 2.5"
  if (/1x2|1n2|résultat|resultat|vainqueur|issue|victoire|moneyline/.test(text)) return "1X2"
  return raw || "Autre"
}

function buildLearningContext(notes: any[] = []) {
  const byDiscipline = new Map<string, any>()
  const byMarket = new Map<string, any>()
  let totalNotes = 0
  for (const note of Array.isArray(notes) ? notes : []) {
    const outcome = String(note?.outcome || "").toLowerCase()
    if (!["won", "lost"].includes(outcome)) continue
    totalNotes += 1
    const discipline = String(note?.sport || note?.discipline || "football")
    const market = String(note?.market_type || note?.market || "Autre")
    for (const [map, key] of [
      [byDiscipline, discipline],
      [byMarket, market],
    ] as const) {
      const entry = map.get(key) || { key, total: 0, won: 0, lost: 0 }
      entry.total += 1
      if (outcome === "won") entry.won += 1
      else entry.lost += 1
      map.set(key, entry)
    }
  }

  const finalize = (map: Map<string, any>, label: string) =>
    [...map.values()]
      .map((entry) => ({
        [label]: entry.key,
        total: entry.total,
        won: entry.won,
        lost: entry.lost,
        winRate: entry.total ? Math.round((entry.won / entry.total) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.total - a.total)

  const by_discipline = finalize(byDiscipline, "discipline")
  const by_market = finalize(byMarket, "market")
  const reliable_markets = by_market
    .filter((item) => item.total >= 2 && item.winRate >= 65)
    .map((item) => item.market)
  const trap_markets = by_market
    .filter((item) => item.total >= 2 && item.winRate <= 40)
    .map((item) => item.market)

  const directives: string[] = []
  for (const item of by_market) {
    if (item.winRate >= 65) {
      directives.push(
        `- Marché "${item.market}" : ${item.winRate}% de réussite réelle sur ${item.total} évaluation(s) → privilégie ce marché.`,
      )
    } else if (item.winRate <= 40) {
      directives.push(
        `- Marché "${item.market}" : ${item.winRate}% de réussite réelle sur ${item.total} évaluation(s) → pénalise ce marché piège.`,
      )
    }
  }
  for (const item of by_discipline) {
    directives.push(
      `- Discipline "${item.discipline}" : ${item.winRate}% de réussite réelle (${item.won} gagnés / ${item.lost} perdus).`,
    )
  }
  if (!directives.length) {
    directives.push("- Aucune leçon récente : conserve une calibration prudente et neutre.")
  }

  return {
    total_notes: totalNotes,
    by_discipline,
    by_market,
    reliable_markets,
    trap_markets,
    directives,
  }
}

function learningPromptBlock(context: any = {}): string {
  const directives = Array.isArray(context?.directives) ? context.directives : []
  return `\n\nDirectives de calibration issues de l'expérience réelle (learning_context) :
${directives.join("\n")}
Applique-les de façon critique : pénalise les marchés qui sous-performent réellement et privilégie les marchés les plus fiables, sans jamais garantir un gain.`
}

async function loadLearningContext(
  supabase: any,
  { discipline = "", limit = 200 }: { discipline?: string; limit?: number } = {},
) {
  try {
    let query = supabase
      .from("ai_learning_notes")
      .select("sport, discipline, market, market_type, outcome, lesson, created_at")
      .order("created_at", { ascending: false })
      .limit(Math.min(500, Math.max(1, Number(limit) || 200)))
    if (discipline) query = query.eq("sport", discipline)
    const { data, error } = await query
    if (error) return buildLearningContext([])
    return buildLearningContext(data || [])
  } catch {
    return buildLearningContext([])
  }
}

const PROVIDERS = [
  {
    name: "Mistral Small (Direct Free)",
    url: "https://api.mistral.ai/v1/chat/completions",
    apiKey: Deno.env.get("MISTRAL_API_KEY"),
    model: "mistral-small-latest",
  },
  {
    name: "OpenAI OSS Free (OpenRouter)",
    url: "https://openrouter.ai/api/v1/chat/completions",
    apiKey: Deno.env.get("OPENROUTER_API_KEY"),
    model: "openai/gpt-oss-120b:free",
  },
  {
    name: "Groq (Llama 3.3)",
    url: "https://api.groq.com/openai/v1/chat/completions",
    apiKey: Deno.env.get("GROQ_API_KEY"),
    model: "llama-3.3-70b-versatile",
  },
  {
    name: "Gemini Flash Free",
    url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    apiKey: Deno.env.get("GEMINI_API_KEY"),
    model: "gemini-2.5-flash",
  },
  {
    name: "Mistral / Qwen Free (OpenRouter)",
    url: "https://openrouter.ai/api/v1/chat/completions",
    apiKey: Deno.env.get("OPENROUTER_API_KEY"),
    model: "mistralai/mistral-small-3.1-24b-instruct:free",
  },
  {
    name: "DeepSeek",
    url: "https://api.deepseek.com/chat/completions",
    apiKey: Deno.env.get("DEEPSEEK_API_KEY"),
    model: "deepseek-chat",
  },
];


async function callLLMWithFallback(systemPrompt: string, userPayload: unknown) {
  let lastError = "";

  for (const provider of PROVIDERS) {
    if (!provider.apiKey) continue;

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);

      const response = await fetch(provider.url, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Authorization": `Bearer ${provider.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: provider.model,
          temperature: 0.2,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: JSON.stringify(userPayload) },
          ],
        }),
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        lastError = `${provider.name} HTTP ${response.status}`;
        continue;
      }

      const data = await response.json();
      const rawContent = data.choices?.[0]?.message?.content || "";
      const cleanJson = rawContent.replace(/^```json\s*|```\s*$/g, "").trim();

      return {
        provider: provider.name,
        result: JSON.parse(cleanJson),
      };
    } catch (err) {
      lastError = `${provider.name}: ${err instanceof Error ? err.message : String(err)}`;
    }
  }
  throw new Error(`Échec de tous les LLM (${lastError})`);
}

Deno.serve(async (req) => {
  const isOptions = req.method === "OPTIONS";
  const origin = resolveAllowedOrigin(req);
  if (!origin && !isOptions) {
    return new Response(JSON.stringify({ error: "Origine non autorisée" }), {
      status: 403,
      headers: { ...corsHeaders("*"), "Content-Type": "application/json" },
    });
  }
  const cors = corsHeaders(origin || "*");

  if (isOptions) {
    return new Response("ok", { headers: cors });
  }

  try {
    const rawBody = await req.text();
    if (rawBody.length > MAX_PAYLOAD_LENGTH) {
      return new Response(JSON.stringify({ error: "Payload trop volumineux" }), {
        status: 413,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }
    let body: any;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return new Response(JSON.stringify({ error: "JSON invalide" }), {
        status: 400,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }
    if (JSON.stringify(body).length > MAX_PAYLOAD_LENGTH) {
      return new Response(JSON.stringify({ error: "Payload trop volumineux" }), {
        status: 413,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    const {
      action,
      match = {},
      available_markets = [],
      strategy = {},
      matches_list = [],
      discipline,
      audit_context,
      live_context,
      bettor_profile,
      profile,
      context,
      tournament_context,
      rule = {},
      market_available,
    } = body || {};

    if (
      ["generate_combo", "scan_matches"].includes(action) &&
      (!Array.isArray(matches_list) || matches_list.length > MAX_MATCHES)
    ) {
      return new Response(JSON.stringify({ error: `matches_list limité à ${MAX_MATCHES} matchs` }), {
        status: 400,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // CAS 0 : boucle d'apprentissage post-match.
    if (action === "get_learning_context") {
      const context = await loadLearningContext(supabase, {
        discipline: String(body.discipline || ""),
        limit: body.limit,
      })
      return new Response(JSON.stringify({ action, learning_context: context }), {
        headers: { ...cors, "Content-Type": "application/json" },
      })
    }

    if (action === "record_post_match_lesson") {
      const review = body.review || {}
      const match = body.match || {}
      const sport = String(body.sport || match.sport || review.sport || "football")
      const matchId = body.match_id || match.id || review.matchId || null
      const score = body.score || review.score || match.score || null
      const scoreText =
        score && typeof score === "object"
          ? `${score.home ?? ""}-${score.away ?? ""}`
          : typeof score === "string"
            ? score
            : null
      const competition = String(
        body.competition || match.competition || match.leagueName || review.competition || "",
      )

      const rawItems: any[] = Array.isArray(body.lessons)
        ? body.lessons
        : Array.isArray(review.items)
          ? review.items
          : []

      const rows = rawItems
        .map((item: any) => {
          const outcome = ["won", "lost", "pending"].includes(item?.outcome)
            ? item.outcome
            : item?.validated === true
              ? "won"
              : item?.validated === false
                ? "lost"
                : "pending"
          if (!["won", "lost"].includes(outcome)) return null
          const market = String(item?.market || item?.key || "Autre")
          const marketType = learningMarketType({
            market,
            market_type: item?.marketType || item?.market_type,
            selection: item?.selection,
          })
          return {
            match_id: matchId,
            sport,
            discipline: sport,
            competition,
            market,
            market_type: marketType,
            selection: String(item?.selection || item?.label || ""),
            outcome,
            probability: Number.isFinite(Number(item?.probability)) ? Number(item.probability) : null,
            projected_total: Number.isFinite(Number(item?.projected))
              ? Number(item.projected)
              : null,
            actual_total: Number.isFinite(Number(item?.actual)) ? Number(item.actual) : null,
            score: scoreText,
            lesson: String(item?.detail || item?.lesson || item?.label || ""),
            review,
            source: "post_match_review",
            dedupe_key:
              matchId && scoreText
                ? `${matchId}|${item?.key || market}|${scoreText}`
                : null,
          }
        })
        .filter(Boolean)

      // Évaluation d'un combiné (won/lost) sans détail par marché : une note globale.
      if (!rows.length) {
        const combo = body.combo || null
        const outcome = String(body.outcome || combo?.status || review.outcome || "").toLowerCase()
        if (["won", "lost"].includes(outcome)) {
          const market = "Combiné"
          rows.push({
            match_id: matchId || combo?.id || null,
            sport,
            discipline: sport,
            competition,
            market,
            market_type: market,
            selection: String(combo?.label || review.selection || "Combiné"),
            outcome,
            probability: null,
            projected_total: null,
            actual_total: null,
            score: scoreText,
            lesson: `Combiné "${combo?.label || review.selection || "Combiné"}" ${outcome === "won" ? "gagné" : "perdu"}.`,
            review,
            source: "combo_evaluation",
            dedupe_key:
              matchId || combo?.id
                ? `${matchId || combo?.id}|combo|${outcome}`
                : null,
          })
        }
      }

      // Déduplication simple des notes déjà enregistrées.
      const keys = rows.map((row: any) => row.dedupe_key).filter(Boolean)
      let existing = new Set<string>()
      if (keys.length) {
        const { data: found } = await supabase
          .from("ai_learning_notes")
          .select("dedupe_key")
          .in("dedupe_key", keys)
        existing = new Set((found || []).map((row: any) => String(row.dedupe_key)))
      }
      const fresh = rows.filter(
        (row: any) => !row.dedupe_key || !existing.has(String(row.dedupe_key)),
      )
      if (fresh.length) {
        const { error } = await supabase.from("ai_learning_notes").insert(fresh)
        if (error) throw new Error(`Enregistrement des leçons impossible : ${error.message}`)
      }
      const learningContext = await loadLearningContext(supabase)
      return new Response(
        JSON.stringify({
          action,
          recorded: fresh.length,
          skipped: rows.length - fresh.length,
          learning_context: learningContext,
        }),
        { headers: { ...cors, "Content-Type": "application/json" } },
      )
    }

    // CAS 3 : vérification IA d'un marché de règle Stratégie 1xBet (3 étapes).
    if (action === "verify_strategy_match") {
      const ruleCode = String(rule.code || rule.rule_code || body.rule_code || "");
      const marketLabel = String(rule.marketLabel || rule.market_label || body.market_label || "");
      const selection = String(rule.selection || body.selection || "");
      const odds = Number(rule.odds ?? body.odds ?? 0);
      const aiContext = {
        ...(context && typeof context === "object" ? context : {}),
        ...(rule.context && typeof rule.context === "object" ? rule.context : {}),
      };
      const scored = strategyAiScore(aiContext);
      const assigned =
        market_available !== false &&
        !(Array.isArray(body.available_markets) && body.available_markets.length === 0);
      const baseResult = {
        action: "verify_strategy_match",
        verified: assigned,
        market_assigned: assigned,
        rule_code: ruleCode,
        market_label: marketLabel,
        selection,
        odds,
        ai_score: scored.score,
        ai_breakdown: scored.breakdown,
        tier: scored.tier,
        palier: scored.palier,
        target_odds_min: 1.5,
        odds_ok: odds >= 1.5,
        palier_confirmed: assigned ? (scored.score >= 80 ? odds >= 1.5 : scored.score >= 60) : false,
        risk_level: scored.score >= 80 ? "faible" : scored.score >= 60 ? "moyen" : "élevé",
        reasoning: assigned
          ? "Marché attribué au match ; score contextuel calculé selon l'enjeu, la tactique/forme, le calendrier et les pièges."
          : "Marché non attribué à ce match : aucun pari validé.",
        missing_data: [],
        provider_used: "Calcul déterministe",
      };

      if (!assigned) {
        return new Response(JSON.stringify(baseResult), {
          headers: { ...cors, "Content-Type": "application/json" },
        });
      }

      const verifyLearning = await loadLearningContext(supabase)
      const verifyLearningBlock = learningPromptBlock(verifyLearning)
      const verifyPrompt = `Tu es un vérificateur IA de la Stratégie 1xBet en 3 étapes.
Étape 1 — Vérification préalable : confirme si le marché cible est bien attribué au match et si les seuils 1xBet sont respectés (2:2 <= 10.00 pour 1.1, <= 13.00 pour 1.2, 0:0/1:0/0:1 >= 10.00 pour 1.3, MIN(TR) <= 5.00 pour 1.4, 3:2 favori <= 18.00 pour 1.5, 0:0 MT1 >= 3.00 pour 2.1 et >= 4.00 pour 2.2, MIN(MT1) et MIN(TR) dans {0:0,1:1,2:2} pour 2.3, |a-b| <= 0.10 pour Catégorie 3). Si le marché n'est pas attribué, réponds market_assigned=false.
Étape 2 — Score contextuel IA /100 : base 50 + Enjeu +20 (élimination directe, titre, Europe, maintien, derby) + Tactique/Forme +20 + Calendrier/Domicile +10 - Malus Piège -25 (match sans enjeu, rotation avant coupe). Utilise le contexte fourni.
Étape 3 — Calibration : Standard 60-79, Haute Confiance >= 80. Corners D=2, Fautes D=3, Touches D=4 ; en Haute Confiance le décalage devient D-1. Confirme le palier et vérifie que la cote cible est >= 1.50.
Posture neutre, critique, 100 % factuelle. Ne présente jamais un pari comme sûr ou garanti. Signale missing_data.
Réponds strictement en JSON :
{
  "market_assigned": true,
  "ai_score": 84,
  "tier": "high-confidence",
  "palier": "Haute Confiance",
  "palier_confirmed": true,
  "target_odds_min": 1.5,
  "risk_level": "faible",
  "reasoning": "explication factuelle en 2 phrases",
  "missing_data": ["donnée manquante éventuelle"]
}${verifyLearningBlock}`;

      let llmResult: any = null;
      let provider = "Calcul déterministe";
      try {
        const aiResponse = await callLLMWithFallback(verifyPrompt, {
          match,
          rule: { code: ruleCode, market_label: marketLabel, selection, odds },
          context: aiContext,
          market_assigned: assigned,
        });
        llmResult = aiResponse.result;
        provider = aiResponse.provider;
      } catch {
        llmResult = null;
      }
      const llmScore = Number(llmResult?.ai_score);
      const finalScore = Number.isFinite(llmScore) ? Math.max(0, Math.min(100, Math.round(llmScore))) : scored.score;
      const tier = finalScore >= 80 ? "high-confidence" : finalScore >= 60 ? "standard" : "low";
      const palier = tier === "high-confidence" ? "Haute Confiance" : tier === "standard" ? "Standard" : "Surveillance";
      return new Response(JSON.stringify({
        ...baseResult,
        ...(llmResult && typeof llmResult === "object" ? llmResult : {}),
        market_assigned: assigned,
        verified: assigned,
        ai_score: finalScore,
        tier,
        palier,
        target_odds_min: 1.5,
        odds_ok: odds >= 1.5,
        palier_confirmed: assigned && (tier === "high-confidence" ? odds >= 1.5 : tier === "standard"),
        provider_used: provider,
      }), {
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    // CAS 1 : analyse de match, audit d'historique ou avis live.
    if (["analyze_match", "audit_history", "analyze_live"].includes(action)) {
      const auditMatch = action === "audit_history" || /^audit-/.test(String(match?.id || ""));
      const proMode = Boolean(bettor_profile || profile || strategy?.profile || /^pro/i.test(String(strategy?.name || "")));
      let cached = null;
      if (!auditMatch && !proMode) {
        const result = await supabase
          .from("ai_analyses")
          .select("*")
          .eq("match_id", String(match.id))
          .eq("strategy_name", strategy.name)
          .maybeSingle();
        cached = result.data;
      }

      if (cached) {
        return new Response(JSON.stringify(cached), {
          headers: { ...cors, "Content-Type": "application/json" },
        });
      }

      const audit = action === "audit_history" || Boolean(audit_context);
      const live = action === "analyze_live" || Boolean(live_context);
      const bettorProfile = String(bettor_profile || profile || strategy?.profile || "Équilibré");
      const competition = String(
        match?.competition || match?.league || match?.leagueName || tournament_context?.competition || "",
      );
      const tournamentDetected =
        Boolean(tournament_context?.detected) || TOURNAMENT_PATTERN.test(`${competition} ${match?.name || ""}`);
      const proTournamentContext = {
        competition,
        detected: tournamentDetected,
        factors: tournamentDetected
          ? ["pression psychologique", "expérience tournoi", "fatigue/rotations", "coups de pied arrêtés", "gestion émotionnelle"]
          : [],
        ...(tournament_context && typeof tournament_context === "object" ? tournament_context : {}),
      };
      const learningContext = !audit ? await loadLearningContext(supabase) : null
      const learningBlock = learningContext ? learningPromptBlock(learningContext) : ""
      let systemPrompt = audit
        ? `Tu es un auditeur objectif des performances de pronostics sportifs.
Analyse les statistiques globales et les 10 derniers combinés fournis.
Réponds strictement en JSON :
{
  "summary": "diagnostic synthétique en 2 phrases",
  "strengths": ["point fort 1", "point fort 2"],
  "recurring_mistakes": ["erreur récurrente 1", "erreur récurrente 2"],
  "adjustment_advice": "conseil d'ajustement concret en 1 à 2 phrases",
  "confidence": 75
}`
        : live
          ? `Tu es un analyste live de paris sportifs 1xBet.
Analyse le match en cours fourni (score, minute, domicile, extérieur) et choisis UNIQUEMENT un pari parmi 'available_markets'.
Réponds strictement en JSON :
{
  "selected_market_id": "id du marché choisi",
  "selection_label": "nom du pari",
  "odds": 1.50,
  "confidence": 80,
  "reasoning": "explication courte en 2 phrases maximum"
}`
          : `Tu es un analyste sportif Pro multi-sport, pour le profil de parieur : ${bettorProfile}.
Profil et attentes : ${strategy?.rules || ""}.
Tu dois adopter une posture neutre, critique et 100 % factuelle. Ne présente JAMAIS un pari comme « sûr » ou « garanti ». Si une donnée manque, indique-la explicitement dans missing_data au lieu de l'inventer.
Détecte automatiquement les tournois internationaux (Coupe du Monde, World Cup, CAN, Euro, Copa, Champions League) : intègre la pression psychologique, l'expérience tournoi, la fatigue/rotations, les coups de pied arrêtés et la gestion émotionnelle dans context_and_tournament_factors.
Analyse le match fourni et choisis UNIQUEMENT un pari dans 'available_markets'.
Réponds strictement en JSON :
{
  "selected_market_id": "id du marché choisi",
  "selection_label": "nom du pari",
  "odds": 1.50,
  "confidence": 72,
  "risk_level": "faible | moyen | élevé",
  "reasoning": "explication factuelle en 2 à 4 phrases",
  "teams_analysis": {
    "home": { "strengths": ["..."], "weaknesses": ["..."] },
    "away": { "strengths": ["..."], "weaknesses": ["..."] }
  },
  "context_and_tournament_factors": ["..."],
  "probable_scenarios": ["scénario 1", "scénario 2"],
  "value_bets": [
    { "market": "...", "selection": "...", "odds": 1.65, "confidence": 68, "reasoning": "..." }
  ],
  "traps_to_avoid": ["..."],
  "missing_data": ["..."]
}`;

      if (learningBlock) systemPrompt += learningBlock

      const aiResponse = await callLLMWithFallback(systemPrompt, {
        match,
        available_markets,
        ...(audit ? { audit_context } : {}),
        ...(live ? { live_context } : {}),
        ...(!audit && !live
          ? {
              bettor_profile: bettorProfile,
              context,
              tournament_context: proTournamentContext,
              learning_context: learningContext?.directives || [],
            }
          : {}),
      });

      const record = {
        match_id: String(match.id),
        strategy_name: strategy.name,
        discipline: match.discipline || "general",
        analysis_data: aiResponse.result,
        provider_used: aiResponse.provider,
      };

      // Les audits personnels et analyses Pro ne sont jamais écrits dans le cache public.
      if (!auditMatch && !proMode) {
        await supabase.from("ai_analyses").upsert(record, { onConflict: "match_id,strategy_name" });
      }

      return new Response(JSON.stringify(record), {
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    // CAS 1bis : filtre IA silencieux du Combiné Sécurisé 50.
    // L'IA élimine les matchs pièges et ordonne les candidats ; seuls les IDs
    // et l'ordre sont renvoyés, aucun commentaire n'est affiché sur le ticket.
    if (action === "filter_safe50_events") {
      const rawCandidates = Array.isArray(body.candidates) ? body.candidates : [];
      if (rawCandidates.length === 0 || rawCandidates.length > 50) {
        return new Response(
          JSON.stringify({ error: "candidates doit contenir entre 1 et 50 sélections" }),
          { status: 400, headers: { ...cors, "Content-Type": "application/json" } },
        );
      }
      const inputIds = rawCandidates
        .map((candidate: any) => String(candidate?.match_id || candidate?.matchId || candidate?.id || ""))
        .filter(Boolean);
      const scope = String(body.scope || "multi");
      const sport = String(body.sport || "");
      const systemPrompt = `Tu es un analyste sportif senior chargé de sécuriser un Combiné Sécurisé 50 (cotes 1.10–1.30, probabilité cible >= 90 %).
Périmètre : ${scope === "single" ? `discipline ${sport || "active"}` : "multi-discipline (5 sports)"}.
Analyse en profondeur chaque candidat fourni : enjeu réel de la rencontre, dynamique récente, calendrier et rotation probable, derby/opposition indécise, absences ou compositions, risque de match piège.
Élimine sans hésiter tout match piège (keep=false). Classe les matchs retenus du plus solide au moins solide (rank 1 = plus solide).
Réponds STRICTEMENT en JSON, sans texte autour :
{"selections":[{"match_id":"identifiant fourni","keep":true,"rank":1}]}
N'ajoute aucun commentaire, aucune justification : seuls match_id, keep et rank sont attendus.`;
      let aiResponse: any = null;
      try {
        aiResponse = await callLLMWithFallback(systemPrompt, {
          candidates: rawCandidates,
          scope,
          sport,
          consigne: "Filtrer les pièges et classer les plus solides. Aucun commentaire retourné.",
        });
      } catch {
        aiResponse = null;
      }
      let rawSelections: any[] = [];
      if (aiResponse?.result && typeof aiResponse.result === "object") {
        const source = (aiResponse.result as any).selections;
        if (Array.isArray(source)) rawSelections = source;
      }
      rawSelections = rawSelections
        .filter((item: any) => item && typeof item === "object")
        .sort((a: any, b: any) => {
          const ra = Number.isFinite(Number(a.rank)) ? Number(a.rank) : 999;
          const rb = Number.isFinite(Number(b.rank)) ? Number(b.rank) : 999;
          return ra - rb;
        });
      const selected: string[] = [];
      for (const item of rawSelections) {
        if (item.keep === false) continue;
        const id = String(item.match_id || item.matchId || item.id || "");
        if (!id || !inputIds.includes(id) || selected.includes(id)) continue;
        selected.push(id);
      }
      const orderedIds = selected.length ? selected : inputIds;
      return new Response(
        JSON.stringify({
          action,
          selections: orderedIds.map((match_id: string, index: number) => ({
            match_id,
            rank: index + 1,
          })),
          excluded: inputIds.filter((id: string) => !orderedIds.includes(id)),
          filtered: selected.length > 0,
          provider_used: aiResponse?.provider || "Repli local",
        }),
        { headers: { ...cors, "Content-Type": "application/json" } },
      );
    }

    // CAS 2 : génération d'un combiné ou radar des 3 meilleures opportunités.
    if (["generate_combo", "scan_matches"].includes(action)) {
      let systemPrompt =
        action === "scan_matches"
          ? `Tu es un scout de paris 1xBet. À partir de 'matches_list', retiens exactement les 3 meilleures opportunités individuelles (une sélection par match, cotes calibrées 1xBet).
Réponds strictement en JSON :
{
  "selections": [
    { "match_id": "...", "match_name": "...", "market_id": "...", "selection": "...", "odds": 1.65, "reasoning": "1 phrase" }
  ],
  "global_advice": "conseil court pour le jour"
}`
          : `Tu es un expert en construction de tickets combinés pour la discipline : ${discipline}.
      Stratégie : ${strategy.name} (${strategy.rules}).
      Sélectionne entre 3 et 5 matchs maximum parmi 'matches_list' (un seul pari par match).
      Réponds strictement en JSON :
      {
        "selections": [
          { "match_id": "...", "match_name": "...", "market_id": "...", "selection": "...", "odds": 1.65 }
        ],
        "total_odds": 4.50,
        "global_advice": "justification globale du ticket"
      }`;

      const learningContext = await loadLearningContext(supabase, {
        discipline: discipline || "",
      })
      const learningBlock = learningPromptBlock(learningContext)
      if (learningBlock) systemPrompt += learningBlock

      const aiResponse = await callLLMWithFallback(systemPrompt, {
        matches_list,
        learning_context: learningContext.directives,
      });

      return new Response(JSON.stringify({
        action,
        discipline,
        strategy_name: strategy.name,
        combo_data: aiResponse.result,
        provider_used: aiResponse.provider,
      }), {
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    throw new Error("Action non reconnue");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const isClientError = /Action non reconnue|JSON invalide/i.test(message);
    return new Response(JSON.stringify({ error: message }), {
      status: isClientError ? 400 : 500,
      headers: { ...cors, "Content-Type": "application/json" },
    });
  }
});
