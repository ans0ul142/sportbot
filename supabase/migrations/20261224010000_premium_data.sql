-- Prévisions et historique complets : réservés aux abonnés actifs.
-- Le site et le dépôt public ne contiennent plus que la version sans les paris.

create or replace function public.has_active_access()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin() or exists (
    select 1 from public.subscriptions s
    where s.user_id = auth.uid()
      and lower(trim(s.status)) = 'active'
      and (s.expires_at is null or s.expires_at > now())
  );
$$;
revoke all on function public.has_active_access() from public;
grant execute on function public.has_active_access() to anon, authenticated, service_role;

create table if not exists public.premium_data (
  name       text primary key check (name in ('previsions', 'history')),
  data       jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.premium_data enable row level security;
revoke all on table public.premium_data from anon, authenticated;
grant select on table public.premium_data to authenticated;
grant select, insert, update on table public.premium_data to service_role;

drop policy if exists premium_data_select_subscribers on public.premium_data;
create policy premium_data_select_subscribers on public.premium_data
  for select to authenticated
  using ((select public.has_active_access()));

-- Dôni Dôni : résultats publics, palier en cours réservé, écriture par les
-- abonnés seulement (elle était ouverte à tous, visiteurs compris).
drop policy if exists "single_sure_picks_select_public" on public.single_sure_picks;
create policy "single_sure_picks_select_public" on public.single_sure_picks
  for select using (status in ('won', 'lost') or (select public.has_active_access()));
drop policy if exists "single_sure_picks_insert_public" on public.single_sure_picks;
create policy "single_sure_picks_insert_public" on public.single_sure_picks
  for insert to authenticated with check ((select public.has_active_access()));
drop policy if exists "single_sure_picks_update_public" on public.single_sure_picks;
create policy "single_sure_picks_update_public" on public.single_sure_picks
  for update to authenticated
  using ((select public.has_active_access())) with check ((select public.has_active_access()));
revoke insert, update on table public.single_sure_picks from anon;

notify pgrst, 'reload schema';
