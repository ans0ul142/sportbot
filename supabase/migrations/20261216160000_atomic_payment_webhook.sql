-- Vague 2 — webhook de paiement atomique et idempotent.
-- Une seule transaction PostgreSQL : verrouillage de la transaction, mise à jour,
-- prolongation d'abonnement et commission parrain.
CREATE OR REPLACE FUNCTION public.process_payment_webhook(
  p_reference TEXT,
  p_provider_tx_id TEXT,
  p_status TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tx public.payment_transactions%rowtype;
  v_days INTEGER;
  v_plan_label TEXT;
  v_previous TIMESTAMPTZ;
  v_start TIMESTAMPTZ;
  v_expires TIMESTAMPTZ;
  v_subscription_id UUID;
  v_referred_by TEXT;
  v_referrer_id UUID;
  v_commission_id UUID;
  v_commission_amount NUMERIC(12, 2);
BEGIN
  IF p_reference IS NULL OR btrim(p_reference) = '' THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  IF p_status IS NOT NULL
     AND lower(p_status) NOT IN ('completed', 'paid', 'success', 'succeeded') THEN
    RETURN jsonb_build_object(
      'found', true,
      'processed', false,
      'ignored', true,
      'status', p_status
    );
  END IF;

  SELECT * INTO v_tx
    FROM public.payment_transactions
   WHERE reference = p_reference OR provider_tx_id = p_reference
   ORDER BY CASE WHEN reference = p_reference THEN 0 ELSE 1 END, created_at ASC
   LIMIT 1
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  -- Idempotence stricte : un second webhook concurrent voit le statut completed
  -- après avoir attendu le verrou et ne recrée ni abonnement ni commission.
  IF v_tx.status IN ('completed', 'paid', 'approved') THEN
    RETURN jsonb_build_object(
      'found', true,
      'processed', false,
      'already_processed', true,
      'status', v_tx.status,
      'reference', v_tx.reference,
      'subscription_id', NULL,
      'expires_at', NULL
    );
  END IF;

  v_days := CASE v_tx.plan_id
              WHEN 'weekly' THEN 7
              WHEN 'monthly' THEN 30
              ELSE 30
            END;
  v_plan_label := COALESCE(
    NULLIF(v_tx.plan_label, ''),
    CASE v_tx.plan_id
      WHEN 'weekly' THEN 'Hebdomadaire'
      WHEN 'monthly' THEN 'Mensuel'
      ELSE v_tx.plan_id
    END
  );

  UPDATE public.payment_transactions
     SET status = 'completed',
         provider_tx_id = COALESCE(NULLIF(btrim(p_provider_tx_id), ''), provider_tx_id),
         paid_at = now()
   WHERE id = v_tx.id;

  SELECT expires_at INTO v_previous
    FROM public.subscriptions
   WHERE user_id = v_tx.user_id
     AND status = 'active'
   ORDER BY expires_at DESC
   LIMIT 1;

  v_start := GREATEST(now(), COALESCE(v_previous, now()));
  v_expires := v_start + make_interval(days => v_days);

  INSERT INTO public.subscriptions (
    user_id, plan_id, plan_label, status, amount, currency, started_at, expires_at
  )
  VALUES (
    v_tx.user_id,
    v_tx.plan_id,
    v_plan_label,
    'active',
    v_tx.amount_fcfa,
    'FCFA',
    now(),
    v_expires
  )
  RETURNING id INTO v_subscription_id;

  v_commission_id := NULL;
  v_commission_amount := NULL;
  SELECT referred_by INTO v_referred_by
    FROM public.profiles
   WHERE id = v_tx.user_id;

  IF v_referred_by IS NOT NULL THEN
    SELECT id INTO v_referrer_id
      FROM public.profiles
     WHERE referral_code = v_referred_by;

    IF v_referrer_id IS NOT NULL THEN
      v_commission_amount := ROUND(v_tx.amount_fcfa * 0.25, 2);
      INSERT INTO public.affiliate_commissions (
        partner_id, referred_user_id, amount, currency, status, plan_label
      )
      VALUES (
        v_referrer_id,
        v_tx.user_id,
        v_commission_amount,
        'FCFA',
        'pending',
        v_plan_label
      )
      RETURNING id INTO v_commission_id;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'found', true,
    'processed', true,
    'already_processed', false,
    'reference', v_tx.reference,
    'status', 'completed',
    'subscription_id', v_subscription_id,
    'expires_at', v_expires,
    'commission_id', v_commission_id,
    'commission_amount', v_commission_amount
  );
END;
$$;

REVOKE ALL ON FUNCTION public.process_payment_webhook(TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.process_payment_webhook(TEXT, TEXT, TEXT) FROM anon;
REVOKE ALL ON FUNCTION public.process_payment_webhook(TEXT, TEXT, TEXT) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.process_payment_webhook(TEXT, TEXT, TEXT) TO service_role;
