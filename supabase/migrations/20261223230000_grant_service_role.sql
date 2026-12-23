-- Droits du rôle serveur (Edge Functions).
-- Sur ce projet, `service_role` ne reçoit pas automatiquement les droits des
-- tables : `create-payment` échouait avec « permission denied for table
-- payment_transactions ». On accorde uniquement ce que les fonctions utilisent.
grant usage on schema public to service_role;

-- create-payment, notify-admin-payment
grant select, insert, update on table public.payment_transactions to service_role;
grant select on table public.profiles to service_role;

-- payment-webhook (fonction SECURITY DEFINER, réservée au serveur)
grant execute on function public.process_payment_webhook(text, text, text) to service_role;

-- sports-ai-advisor (cache des analyses)
grant select, insert, update, delete on table public.ai_analyses to service_role;

-- L'utilisateur connecté lit l'état de ses propres paiements (RLS inchangée).
grant select, insert on table public.payment_transactions to authenticated;
