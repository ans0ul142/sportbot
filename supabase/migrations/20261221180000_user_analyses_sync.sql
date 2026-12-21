-- ============================================================================
-- 20261221180000_user_analyses_sync.sql
-- LA MONTANTE : historique communautaire des paliers (1 match, cote 1.48–1.65)
-- + rappel de la synchronisation user_analyses (déjà créée précédemment).
-- Migration idempotente.
-- ============================================================================

-- La table user_analyses existe déjà (20261220080000_create_user_analyses.sql).
-- On ne recrée pas les données ; on garantit juste la contrainte de déduplication.
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'user_analyses'
  ) and not exists (
    select 1 from pg_constraint
    where conrelid = 'public.user_analyses'::regclass
      and conname = 'user_analyses_user_match_key'
  ) then
    alter table public.user_analyses
      add constraint user_analyses_user_match_key unique (user_id, match_key);
  end if;
end;
$$;

create table if not exists public.single_sure_picks (
  id uuid primary key default gen_random_uuid(),
  match_id text unique not null,
  step_number integer default 1,
  sport text,
  competition text,
  home_team text,
  away_team text,
  kickoff_iso timestamptz,
  market text,
  selection text,
  probability numeric,
  confidence integer,
  odds numeric(6, 2),
  status text default 'pending',
  final_score text,
  created_at timestamptz default now(),
  resolved_at timestamptz
);

create index if not exists single_sure_picks_step_idx
  on public.single_sure_picks (step_number asc);
create index if not exists single_sure_picks_status_idx
  on public.single_sure_picks (status);

alter table public.single_sure_picks enable row level security;

-- Lecture publique : l'historique de LA MONTANTE est commun à tous.
drop policy if exists "single_sure_picks_select_public" on public.single_sure_picks;
create policy "single_sure_picks_select_public"
  on public.single_sure_picks
  for select
  using (true);

-- Insertion / mise à jour publiques pour synchroniser le palier actif et
-- l'historique commun (pas de suppression publique).
drop policy if exists "single_sure_picks_insert_public" on public.single_sure_picks;
create policy "single_sure_picks_insert_public"
  on public.single_sure_picks
  for insert
  with check (true);

drop policy if exists "single_sure_picks_update_public" on public.single_sure_picks;
create policy "single_sure_picks_update_public"
  on public.single_sure_picks
  for update
  using (true)
  with check (true);

revoke all on table public.single_sure_picks from anon, authenticated;
grant select, insert, update on table public.single_sure_picks to anon, authenticated;
grant all on table public.single_sure_picks to service_role;
