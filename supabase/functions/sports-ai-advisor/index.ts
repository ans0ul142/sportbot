import { createClient } from "npm:@supabase/supabase-js@2";

const MAX_PAYLOAD_LENGTH = 25000;
const MAX_MATCHES = 15;
const APP_URL = (Deno.env.get("APP_URL") || "").trim();

function corsHeaders(origin: string) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function isAllowedOrigin(origin: string) {
  if (!origin || origin === "null") return false;
  try {
    const url = new URL(origin);
    if (!["http:", "https:"].includes(url.protocol)) return false;
    if (["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return true;
    if (url.hostname === "vercel.app" || url.hostname.endsWith(".vercel.app")) return true;
    if (APP_URL) {
      const allowed = new URL(APP_URL);
      if (url.origin === allowed.origin) return true;
    }
    return false;
  } catch {
    return false;
  }
}

function resolveAllowedOrigin(req: Request) {
  const origin = (req.headers.get("origin") || "").trim();
  if (isAllowedOrigin(origin)) return origin;
  const referer = (req.headers.get("referer") || "").trim();
  if (referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (isAllowedOrigin(refOrigin)) return refOrigin;
    } catch {
      /* Referer invalide */
    }
  }
  return null;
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
  const origin = resolveAllowedOrigin(req);
  if (!origin) {
    return new Response(JSON.stringify({ error: "Origine non autorisée" }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    });
  }
  const cors = corsHeaders(origin);

  if (req.method === "OPTIONS") {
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

    // CAS 1 : analyse de match, audit d'historique ou avis live.
    if (["analyze_match", "audit_history", "analyze_live"].includes(action)) {
      const auditMatch = action === "audit_history" || /^audit-/.test(String(match?.id || ""));
      let cached = null;
      if (!auditMatch) {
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
      const systemPrompt = audit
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
          : `Tu es un analyste sportif strict. 
      Stratégie à appliquer : ${strategy.name} (${strategy.rules}).
      Analyse le match fourni et choisis UNIQUEMENT un pari dans la liste 'available_markets'.
      Réponds strictement en JSON :
      {
        "selected_market_id": "id du marché choisi",
        "selection_label": "nom du pari",
        "odds": 1.50,
        "confidence": 80,
        "reasoning": "explication courte en 2 phrases max"
      }`;

      const aiResponse = await callLLMWithFallback(systemPrompt, {
        match,
        available_markets,
        ...(audit ? { audit_context } : {}),
        ...(live ? { live_context } : {}),
      });

      const record = {
        match_id: String(match.id),
        strategy_name: strategy.name,
        discipline: match.discipline || "general",
        analysis_data: aiResponse.result,
        provider_used: aiResponse.provider,
      };

      // Les audits personnels ne sont jamais écrits dans le cache public.
      if (!auditMatch) {
        await supabase.from("ai_analyses").upsert(record, { onConflict: "match_id,strategy_name" });
      }

      return new Response(JSON.stringify(record), {
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    // CAS 2 : génération d'un combiné ou radar des 3 meilleures opportunités.
    if (["generate_combo", "scan_matches"].includes(action)) {
      const systemPrompt =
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

      const aiResponse = await callLLMWithFallback(systemPrompt, { matches_list });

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
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }), {
      status: 400,
      headers: { ...cors, "Content-Type": "application/json" },
    });
  }
});
