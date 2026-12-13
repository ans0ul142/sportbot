-- ============================================================================
--  SPORTBOT — schéma Supabase (profils, abonnements, commissions d'affiliation)
-- ============================================================================
--  À exécuter une fois dans le SQL Editor du projet Supabase.
--  Idempotent : peut être relancé sans erreur sur une base déjà migrée.
--
--  ⚠️ IMPORTANT — schéma exposé :
--  Les tables sont créées dans `public`. Dans Supabase, vérifiez que `public`
--  figure bien dans Settings → API → Exposed schemas (ou Data API → Exposed
--  schemas). Sinon PostgREST répond PGRST106/PGRST205 et l'application ne peut
--  lire ni le profil ni l'abonnement (badge « Gratuit » à tort).
--
--  Modèle de parrainage retenu :
--    · profiles.referral_code   : code public unique du parrain (généré à
--                                 l'inscription, ex. « A1B2C3D4 ») ;
--    · profiles.referred_by     : code du parrain, recopié depuis
--                                 `raw_user_meta_data->>'referral_code'` ;
--    · affiliate_commissions    : une ligne par commission due au parrain.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------- profiles
create table if not exists public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  email         text,
  full_name     text,
  referral_code text unique,
  referred_by   text,
  is_admin      boolean not null default false,
  created_at    timestamptz not null default now()
);

-- ------------------------------------------------------------ subscriptions
create table if not exists public.subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  plan_id    text not null,
  plan_label text,
  status     text not null default 'active',
  amount     numeric(12, 2) not null default 0,
  currency   text not null default 'FCFA',
  started_at timestamptz not null default now(),
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------- affiliate_commissions
create table if not exists public.affiliate_commissions (
  id               uuid primary key default gen_random_uuid(),
  partner_id       uuid not null references auth.users (id) on delete cascade,
  referred_user_id uuid references auth.users (id) on delete set null,
  amount           numeric(12, 2) not null default 0,
  currency         text not null default 'FCFA',
  status           text not null default 'pending'
                     check (status in ('pending', 'paid', 'cancelled')),
  plan_label       text,
  created_at       timestamptz not null default now()
);

create index if not exists profiles_referred_by_idx
  on public.profiles (referred_by);
create index if not exists subscriptions_user_expires_idx
  on public.subscriptions (user_id, expires_at desc);
create index if not exists commissions_partner_created_idx
  on public.affiliate_commissions (partner_id, created_at desc);

-- ------------------------------------------------------------- utilitaires
-- SECURITY DEFINER + row_security = off : ces fonctions lisent profiles sans
-- déclencher la RLS, ce qui évite toute récursion de policies.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  select coalesce(
    (select p.is_admin from public.profiles p where p.id = auth.uid()),
    false
  );
$$;

create or replace function public.current_referral_code()
returns text
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  select p.referral_code from public.profiles p where p.id = auth.uid();
$$;

create or replace function public.gen_referral_code()
returns text
language sql
volatile
as $$
  select upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
$$;

-- ------------------------------------------------ création automatique du profil
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code     text;
  v_referrer text;
begin
  v_code := public.gen_referral_code();

  v_referrer := nullif(upper(trim(coalesce(new.raw_user_meta_data ->> 'referral_code', ''))), '');
  -- On n'accepte qu'un code de parrain réellement existant.
  if v_referrer is not null and not exists (
    select 1 from public.profiles p where p.referral_code = v_referrer
  ) then
    v_referrer := null;
  end if;

  insert into public.profiles (id, email, full_name, referral_code, referred_by)
  values (
    new.id,
    new.email,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      split_part(coalesce(new.email, ''), '@', 1)
    ),
    v_code,
    v_referrer
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- ------------------------------------------------------------------ RLS
alter table public.profiles enable row level security;
alter table public.subscriptions enable row level security;
alter table public.affiliate_commissions enable row level security;

-- profiles : soi-même, ses filleuls, administrateurs.
-- La lecture de sa propre ligne est une comparaison directe auth.uid() = id :
-- aucune sous-requête sur public.profiles → pas de récursion RLS.
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (auth.uid() = id);

drop policy if exists profiles_select_referrals on public.profiles;
create policy profiles_select_referrals on public.profiles
  for select to authenticated
  using (referred_by is not null and referred_by = public.current_referral_code());

drop policy if exists profiles_select_admin on public.profiles;
create policy profiles_select_admin on public.profiles
  for select to authenticated
  using (public.is_admin());

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id and is_admin = public.is_admin());

-- subscriptions : lecture seule côté client (écriture = service_role / webhook).
-- Même principe : auth.uid() = user_id, sans sous-requête récursive.
drop policy if exists subscriptions_select_own on public.subscriptions;
create policy subscriptions_select_own on public.subscriptions
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists subscriptions_select_admin on public.subscriptions;
create policy subscriptions_select_admin on public.subscriptions
  for select to authenticated
  using (public.is_admin());

-- commissions : le parrain voit les siennes, l'admin voit tout
drop policy if exists commissions_select_partner on public.affiliate_commissions;
create policy commissions_select_partner on public.affiliate_commissions
  for select to authenticated
  using (auth.uid() = partner_id);

drop policy if exists commissions_select_admin on public.affiliate_commissions;
create policy commissions_select_admin on public.affiliate_commissions
  for select to authenticated
  using (public.is_admin());

-- ------------------------------------------------------------- privilèges
grant usage on schema public to anon, authenticated;
grant select on public.profiles to authenticated;
grant update (email, full_name) on public.profiles to authenticated;
grant select on public.subscriptions to authenticated;
grant select on public.affiliate_commissions to authenticated;

-- Empêche un utilisateur de s'auto-promouvoir ou de modifier son parrainage.
revoke update (referral_code, referred_by, is_admin) on public.profiles from authenticated;
revoke update (referral_code, referred_by, is_admin) on public.profiles from anon;

-- ============================================================================
--  PAIEMENTS MANUELS (Mobile Money) + validation administrateur
-- ============================================================================

create table if not exists public.payment_transactions (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  plan_id        text not null,
  plan_label     text,
  amount_fcfa    numeric(12, 2) not null,
  payment_method text not null,
  reference      text,
  provider_tx_id text,
  status         text not null default 'pending'
                   check (status in ('pending', 'approved', 'rejected', 'failed', 'completed', 'paid')),
  metadata       jsonb not null default '{}'::jsonb,
  created_at     timestamptz not null default now(),
  paid_at        timestamptz,
  reviewed_at    timestamptz,
  reviewed_by    uuid references auth.users (id) on delete set null
);

create index if not exists payment_transactions_status_created_idx
  on public.payment_transactions (status, created_at desc);

-- Migration GeniusPay : colonne paid_at + statuts completed/paid.
alter table public.payment_transactions
  add column if not exists paid_at timestamptz;
alter table public.payment_transactions
  drop constraint if exists payment_transactions_status_check;
alter table public.payment_transactions
  add constraint payment_transactions_status_check
  check (status in ('pending', 'approved', 'rejected', 'failed', 'completed', 'paid'));
create index if not exists payment_transactions_user_idx
  on public.payment_transactions (user_id, created_at desc);
create index if not exists payment_transactions_reference_idx
  on public.payment_transactions (provider_tx_id);

alter table public.payment_transactions enable row level security;

-- Un utilisateur crée uniquement sa propre transaction, en statut pending.
drop policy if exists payment_transactions_insert_own on public.payment_transactions;
create policy payment_transactions_insert_own on public.payment_transactions
  for insert to authenticated
  with check (auth.uid() = user_id and status = 'pending');

drop policy if exists payment_transactions_select_own on public.payment_transactions;
create policy payment_transactions_select_own on public.payment_transactions
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists payment_transactions_select_admin on public.payment_transactions;
create policy payment_transactions_select_admin on public.payment_transactions
  for select to authenticated
  using (public.is_admin());

grant select, insert on public.payment_transactions to authenticated;

-- Validation d'un paiement manuel : réservée aux administrateurs.
-- SECURITY DEFINER : contourne la RLS pour écrire la transaction et créer
-- l'abonnement correspondant, après vérification du rôle.
create or replace function public.approve_manual_payment(p_tx_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tx              public.payment_transactions%rowtype;
  v_days            integer;
  v_expires         timestamptz;
  v_subscription_id uuid;
begin
  if not public.is_admin() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select * into v_tx
    from public.payment_transactions
   where id = p_tx_id
   for update;

  if not found then
    raise exception 'transaction_not_found';
  end if;

  if v_tx.status <> 'pending' then
    return jsonb_build_object('status', v_tx.status, 'already_processed', true);
  end if;

  v_days := case v_tx.plan_id
              when 'weekly' then 7
              when 'monthly' then 30
              else 30
            end;
  v_expires := now() + make_interval(days => v_days);

  update public.payment_transactions
     set status = 'approved',
         reviewed_at = now(),
         reviewed_by = auth.uid()
   where id = v_tx.id;

  insert into public.subscriptions (
    user_id, plan_id, plan_label, status, amount, currency, started_at, expires_at
  )
  values (
    v_tx.user_id,
    v_tx.plan_id,
    coalesce(v_tx.plan_label, v_tx.plan_id),
    'active',
    v_tx.amount_fcfa,
    'FCFA',
    now(),
    v_expires
  )
  returning id into v_subscription_id;

  return jsonb_build_object(
    'status', 'approved',
    'subscription_id', v_subscription_id,
    'expires_at', v_expires
  );
end;
$$;

revoke all on function public.approve_manual_payment(uuid) from public;
revoke all on function public.approve_manual_payment(uuid) from anon;
grant execute on function public.approve_manual_payment(uuid) to authenticated;

-- ============================================================================
--  Exemples utiles (à lancer manuellement, en service_role) :
--
--  -- rendre un compte administrateur
--  update public.profiles set is_admin = true where email = 'vous@exemple.com';
--
--  -- activer 7 jours d'abonnement hebdomadaire (2 250 FCFA)
--  insert into public.subscriptions (user_id, plan_id, plan_label, expires_at, amount)
--  values ('<uuid-utilisateur>', 'weekly', 'Hebdomadaire', now() + interval '7 days', 2250);
--
--  -- activer 30 jours d'abonnement mensuel (7 500 FCFA)
--  insert into public.subscriptions (user_id, plan_id, plan_label, expires_at, amount)
--  values ('<uuid-utilisateur>', 'monthly', 'Mensuel', now() + interval '30 days', 7500);
--
--  -- enregistrer une commission de parrainage (25 % du montant net)
--  insert into public.affiliate_commissions (partner_id, referred_user_id, amount, plan_label)
--  values ('<uuid-parrain>', '<uuid-filleul>', 1875, 'Mensuel');
--  -- hebdomadaire : 563 FCFA (25 % de 2 250 FCFA)
-- ============================================================================
