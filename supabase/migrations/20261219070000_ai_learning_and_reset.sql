-- ============================================================================
-- 20261219070000_ai_learning_and_reset.sql
-- Boucle d'apprentissage IA (notes post-match) + remise à zéro admin des stats.
-- Migration idempotente : ré-exécutable sans erreur.
-- ============================================================================

-- 1. Notes d'apprentissage issues des bilans post-match.
create table if not exists public.ai_learning_notes (
  id uuid primary key default gen_random_uuid(),
  match_id text,
  sport text not null default 'football',
  discipline text,
  competition text,
  market text not null,
  market_type text,
  selection text,
  outcome text not null default 'pending'
    check (outcome in ('won', 'lost', 'pending')),
  probability numeric,
  projected_total numeric,
  actual_total numeric,
  score text,
  lesson text,
  review jsonb not null default '{}'::jsonb,
  source text not null default 'post_match_review',
  dedupe_key text,
  created_at timestamptz not null default now()
);

alter table public.ai_learning_notes
  add column if not exists discipline text;

create unique index if not exists ai_learning_notes_dedupe_key_idx
  on public.ai_learning_notes (dedupe_key)
  where dedupe_key is not null;

create index if not exists ai_learning_notes_created_at_idx
  on public.ai_learning_notes (created_at desc);

create index if not exists ai_learning_notes_market_type_idx
  on public.ai_learning_notes (market_type);

create index if not exists ai_learning_notes_sport_idx
  on public.ai_learning_notes (sport);

-- Lecture publique des leçons ; aucune écriture directe anon/authenticated.
-- L'écriture est réservée à l'Edge Function (service_role) via record_post_match_lesson.
alter table public.ai_learning_notes enable row level security;

drop policy if exists "ai_learning_notes_public_read" on public.ai_learning_notes;
create policy "ai_learning_notes_public_read"
  on public.ai_learning_notes
  for select
  using (true);

revoke all on table public.ai_learning_notes from anon, authenticated;
grant select on table public.ai_learning_notes to anon, authenticated;
-- L'Edge Function écrit avec la clé service_role (aucune écriture directe client).
grant all on table public.ai_learning_notes to service_role;

-- 2. Remise à zéro des compteurs IA & tickets, réservée aux administrateurs.
--    Vérification stricte via public.is_admin() (profiles.is_admin pour auth.uid()).
create or replace function public.admin_reset_stats()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ai_analyses integer := 0;
  v_user_combos integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Accès administrateur requis' using errcode = '42501';
  end if;

  delete from public.ai_analyses;
  get diagnostics v_ai_analyses = row_count;

  delete from public.user_combos;
  get diagnostics v_user_combos = row_count;

  return jsonb_build_object(
    'ok', true,
    'ai_analyses_deleted', v_ai_analyses,
    'user_combos_deleted', v_user_combos,
    'reset_at', now()
  );
end;
$$;

revoke all on function public.admin_reset_stats() from public;
grant execute on function public.admin_reset_stats() to authenticated;
