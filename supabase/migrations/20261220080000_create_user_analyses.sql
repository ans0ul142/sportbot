-- ============================================================================
-- 20261220080000_create_user_analyses.sql
-- Analyses individuelles synchronisées multi-appareils (PC / Android / iPhone).
-- Migration idempotente : ré-exécutable sans erreur.
-- ============================================================================

create table if not exists public.user_analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  match_key text not null,
  sport text not null default 'football',
  competition text,
  home_team text not null,
  away_team text not null,
  confidence integer,
  bettor_profile text default 'equilibre',
  result_payload jsonb not null,
  match_status text default 'pending',
  final_score text,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  constraint user_analyses_user_match_key unique (user_id, match_key)
);

create index if not exists user_analyses_user_updated_idx
  on public.user_analyses (user_id, updated_at desc);

-- updated_at automatique (le client l'envoie aussi pour la fusion locale/cloud).
create or replace function public.touch_user_analyses_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists user_analyses_touch_updated_at on public.user_analyses;
create trigger user_analyses_touch_updated_at
  before update on public.user_analyses
  for each row
  execute function public.touch_user_analyses_updated_at();

-- RLS strict : chacun lit/écrit uniquement ses analyses ; admin en lecture.
alter table public.user_analyses enable row level security;

drop policy if exists "user_analyses_select_own" on public.user_analyses;
create policy "user_analyses_select_own"
  on public.user_analyses
  for select
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "user_analyses_insert_own" on public.user_analyses;
create policy "user_analyses_insert_own"
  on public.user_analyses
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "user_analyses_update_own" on public.user_analyses;
create policy "user_analyses_update_own"
  on public.user_analyses
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "user_analyses_delete_own" on public.user_analyses;
create policy "user_analyses_delete_own"
  on public.user_analyses
  for delete
  using (auth.uid() = user_id);

revoke all on table public.user_analyses from anon;
grant select, insert, update, delete on table public.user_analyses to authenticated;
grant all on table public.user_analyses to service_role;
