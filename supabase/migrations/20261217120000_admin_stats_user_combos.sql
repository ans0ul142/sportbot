-- Statistiques Admin : lecture de tous les tickets personnels par un administrateur.
-- Les tickets restent privés pour les utilisateurs (user_combos_own) ; seule la
-- console Admin (profiles.is_admin) peut agréger les tickets de tous les comptes.
DROP POLICY IF EXISTS "user_combos_admin_select" ON public.user_combos;

CREATE POLICY "user_combos_admin_select"
  ON public.user_combos
  FOR SELECT
  TO authenticated
  USING (public.is_admin());
