-- Migration idempotente : tickets personnels / combinés IA sauvegardés.
CREATE TABLE IF NOT EXISTS public.user_combos (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  guest_id TEXT,
  sport TEXT DEFAULT 'football',
  label TEXT NOT NULL,
  total_odds NUMERIC(10, 2) DEFAULT 1,
  stake NUMERIC(12, 2) DEFAULT 0,
  status TEXT DEFAULT 'pending',
  picks JSONB NOT NULL DEFAULT '[]'::jsonb,
  ai_advice TEXT,
  provider_used TEXT,
  combo_date DATE DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'user_combos_status_check'
  ) THEN
    ALTER TABLE public.user_combos
      ADD CONSTRAINT user_combos_status_check
      CHECK (status IN ('pending', 'won', 'lost'));
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_user_combos_user_date
  ON public.user_combos (user_id, combo_date DESC);

CREATE INDEX IF NOT EXISTS idx_user_combos_guest_date
  ON public.user_combos (guest_id, combo_date DESC);

ALTER TABLE public.user_combos ENABLE ROW LEVEL SECURITY;

-- Un utilisateur connecté ne voit/modifie que ses tickets.
DROP POLICY IF EXISTS "user_combos_own" ON public.user_combos;
CREATE POLICY "user_combos_own"
  ON public.user_combos
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Un visiteur non connecté manipule uniquement ses tickets invités.
DROP POLICY IF EXISTS "user_combos_guest" ON public.user_combos;
CREATE POLICY "user_combos_guest"
  ON public.user_combos
  FOR ALL
  TO anon
  USING (user_id IS NULL AND guest_id IS NOT NULL)
  WITH CHECK (user_id IS NULL AND guest_id IS NOT NULL);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_combos TO anon, authenticated;
