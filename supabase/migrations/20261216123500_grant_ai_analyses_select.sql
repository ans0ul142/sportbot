-- Complément idempotent : accès SELECT public (RLS + privilège PostgREST).
GRANT SELECT ON public.ai_analyses TO anon, authenticated;
