import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const PROVIDERS = [
  {
    name: "DeepSeek",
    url: "https://api.deepseek.com/chat/completions",
    apiKey: Deno.env.get("DEEPSEEK_API_KEY"),
    model: "deepseek-chat",
  },
  {
    name: "Groq (Llama 3.3)",
    url: "https://api.groq.com/openai/v1/chat/completions",
    apiKey: Deno.env.get("GROQ_API_KEY"),
    model: "llama-3.3-70b-versatile",
  },
  {
    name: "OpenRouter Free",
    url: "https://openrouter.ai/api/v1/chat/completions",
    apiKey: Deno.env.get("OPENROUTER_API_KEY"),
    model: "meta-llama/llama-3.3-70b-instruct:free",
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
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { action, match, available_markets, strategy, matches_list, discipline, audit_context, live_context } = await req.json();

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // CAS 1 : Analyse d'un match + proposition de pari selon la stratégie
    if (action === "analyze_match") {
      const { data: cached } = await supabase
        .from("ai_analyses")
        .select("*")
        .eq("match_id", String(match.id))
        .eq("strategy_name", strategy.name)
        .maybeSingle();

      if (cached) {
        return new Response(JSON.stringify(cached), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const audit = Boolean(audit_context);
      const live = Boolean(live_context);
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

      await supabase.from("ai_analyses").upsert(record, { onConflict: "match_id,strategy_name" });

      return new Response(JSON.stringify(record), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // CAS 2 : Génération d'un combiné par discipline
    if (action === "generate_combo") {
      const systemPrompt = `Tu es un expert en construction de tickets combinés pour la discipline : ${discipline}.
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
        discipline,
        strategy_name: strategy.name,
        combo_data: aiResponse.result,
        provider_used: aiResponse.provider,
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    throw new Error("Action non reconnue");
  } catch (error) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
