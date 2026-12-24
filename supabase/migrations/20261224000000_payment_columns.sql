-- Rattrapage d'une base créée avant GeniusPay : le webhook échouait avec
-- « column "paid_at" of relation "payment_transactions" does not exist ».
-- Idempotent, n'efface aucune donnée.
alter table public.payment_transactions
  add column if not exists plan_label text,
  add column if not exists provider_tx_id text,
  add column if not exists metadata jsonb not null default '{}'::jsonb,
  add column if not exists paid_at timestamptz,
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by uuid;

alter table public.payment_transactions
  drop constraint if exists payment_transactions_status_check;
alter table public.payment_transactions
  add constraint payment_transactions_status_check
  check (status in ('pending', 'approved', 'rejected', 'failed', 'completed', 'paid'));

alter table public.subscriptions
  add column if not exists plan_label text,
  add column if not exists amount numeric(12, 2) not null default 0,
  add column if not exists currency text not null default 'FCFA',
  add column if not exists started_at timestamptz not null default now(),
  add column if not exists expires_at timestamptz;

alter table public.affiliate_commissions
  add column if not exists plan_label text,
  add column if not exists currency text not null default 'FCFA';

notify pgrst, 'reload schema';
