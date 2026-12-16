-- Vague 1 — durcissement sécurité (idempotent).
-- 1) user_combos : tickets invités côté client uniquement ; accès Supabase = authentifié.
-- 2) ai_analyses : les audits personnels ne sont plus lisibles publiquement.
-- 3) payment_transactions : référence unique + montants autorisés.

-- ---------------------------------------------------------------- user_combos
DROP POLICY IF EXISTS "user_combos_guest" ON public.user_combos;
DROP POLICY IF EXISTS "user_combos_own" ON public.user_combos;
CREATE POLICY "user_combos_own"
  ON public.user_combos
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

REVOKE ALL ON public.user_combos FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_combos TO authenticated;

-- ---------------------------------------------------------------- ai_analyses
DROP POLICY IF EXISTS "Lecture publique des analyses IA" ON public.ai_analyses;
CREATE POLICY "Lecture publique des analyses IA"
  ON public.ai_analyses
  FOR SELECT
  TO anon, authenticated
  USING (match_id NOT LIKE 'audit-%');

-- ---------------------------------------------------------------- paiements
-- Déduplique les références historiques avant de poser l'index unique.
WITH ranked AS (
  SELECT id,
         row_number() OVER (
           PARTITION BY reference
           ORDER BY created_at NULLS LAST, id
         ) AS rn
  FROM public.payment_transactions
  WHERE reference IS NOT NULL
)
UPDATE public.payment_transactions AS tx
   SET reference = tx.reference || '-' || left(tx.id::text, 8)
  FROM ranked
 WHERE tx.id = ranked.id
   AND ranked.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS payment_transactions_reference_unique
  ON public.payment_transactions (reference)
  WHERE reference IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'payment_transactions_amount_allowed'
  ) THEN
    ALTER TABLE public.payment_transactions
      ADD CONSTRAINT payment_transactions_amount_allowed
      CHECK (amount_fcfa IN (2000, 2250, 6500, 7500));
  END IF;
END
$$;
