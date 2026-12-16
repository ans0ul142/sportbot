-- Migration idempotente : analyses IA mises en cache par match + stratégie.
CREATE TABLE IF NOT EXISTS public.ai_analyses (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  match_id TEXT NOT NULL,
  strategy_name TEXT NOT NULL,
  discipline TEXT DEFAULT 'general',
  analysis_data JSONB NOT NULL,
  provider_used TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ai_analyses_match_id_strategy_name_key'
  ) THEN
    ALTER TABLE public.ai_analyses
      ADD CONSTRAINT ai_analyses_match_id_strategy_name_key UNIQUE (match_id, strategy_name);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_ai_analyses_discipline_created
  ON public.ai_analyses (discipline, created_at DESC);

ALTER TABLE public.ai_analyses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lecture publique des analyses IA" ON public.ai_analyses;
CREATE POLICY "Lecture publique des analyses IA"
  ON public.ai_analyses
  FOR SELECT
  USING (true);

-- La RLS seule ne suffit pas : PostgREST a aussi besoin du privilège SELECT.
GRANT SELECT ON public.ai_analyses TO anon, authenticated;
