-- Vague 3 — rétention du cache public ai_analyses.
-- Live : 2 h ; analyses de matchs : 48 h. Nettoyage par échantillonnage à
-- l'insertion + planification pg_cron si l'extension est disponible.
CREATE INDEX IF NOT EXISTS idx_ai_analyses_created_at
  ON public.ai_analyses (created_at);

CREATE OR REPLACE FUNCTION public.cleanup_expired_ai_analyses()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted INTEGER;
BEGIN
  DELETE FROM public.ai_analyses
   WHERE (match_id LIKE 'live-%' AND created_at < now() - interval '2 hours')
      OR (match_id NOT LIKE 'live-%' AND created_at < now() - interval '48 hours');
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

-- Échantillonnage : ~2 % des insertions déclenchent un nettoyage opportuniste.
CREATE OR REPLACE FUNCTION public.maybe_cleanup_ai_analyses()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF random() < 0.02 THEN
    PERFORM public.cleanup_expired_ai_analyses();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS ai_analyses_cleanup_sample ON public.ai_analyses;
CREATE TRIGGER ai_analyses_cleanup_sample
  AFTER INSERT ON public.ai_analyses
  FOR EACH ROW
  EXECUTE FUNCTION public.maybe_cleanup_ai_analyses();

REVOKE ALL ON FUNCTION public.cleanup_expired_ai_analyses() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cleanup_expired_ai_analyses() FROM anon;
REVOKE ALL ON FUNCTION public.cleanup_expired_ai_analyses() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_ai_analyses() TO service_role;

-- Planification fiable si pg_cron est activé sur l'instance.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF NOT EXISTS (
      SELECT 1 FROM cron.job WHERE jobname = 'sportbot-cleanup-ai-analyses'
    ) THEN
      PERFORM cron.schedule(
        'sportbot-cleanup-ai-analyses',
        '17 * * * *',
        'SELECT public.cleanup_expired_ai_analyses();'
      );
    END IF;
  END IF;
END
$$;
