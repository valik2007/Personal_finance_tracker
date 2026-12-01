-- Velto database schema for Supabase (Postgres).
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- Safe to re-run: every statement is idempotent.

-- Transactions --------------------------------------------------------------
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  text text not null check (length(trim(text)) > 0),
  amount numeric(14, 2) not null check (amount > 0),
  type text not null check (type in ('income', 'expense')),
  category text not null default 'Other',
  currency char(3) not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  date date not null default current_date,
  created_at timestamptz not null default now()
);
create index if not exists transactions_user_date_idx
  on public.transactions (user_id, date desc);

-- Monthly budgets (one per category + currency) -----------------------------
create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category text not null,
  currency char(3) not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  limit_amount numeric(14, 2) not null check (limit_amount > 0),
  created_at timestamptz not null default now(),
  unique (user_id, category, currency)
);

-- Savings goals --------------------------------------------------------------
create table if not exists public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  target numeric(14, 2) not null check (target > 0),
  saved numeric(14, 2) not null default 0 check (saved >= 0),
  currency char(3) not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now()
);

-- Recurring payment reminders (never create transactions on their own) ------
create table if not exists public.recurring_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  description text not null check (length(trim(description)) > 0),
  amount numeric(14, 2) not null check (amount > 0),
  type text not null check (type in ('income', 'expense')),
  category text not null default 'Other',
  currency char(3) not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  frequency text not null check (frequency in ('weekly', 'monthly', 'yearly')),
  next_date date not null,
  -- Original day of month, so a reminder on the 31st returns to the 31st after February.
  anchor_day smallint check (anchor_day between 1 and 31),
  created_at timestamptz not null default now()
);

-- Row-level security: every user sees and changes only their own rows --------
do $$
declare
  t text;
begin
  foreach t in array array['transactions', 'budgets', 'savings_goals', 'recurring_payments'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "Own rows only" on public.%I', t);
    execute format(
      'create policy "Own rows only" on public.%I for all to authenticated
         using ((select auth.uid()) = user_id)
         with check ((select auth.uid()) = user_id)',
      t
    );
  end loop;
end
$$;

-- Length limits (added later; written so re-running the file is safe) -------
do $$
declare
  c record;
begin
  for c in
    select * from (values
      ('transactions', 'transactions_text_length', 'length(text) <= 200'),
      ('transactions', 'transactions_category_length', 'length(category) <= 50'),
      ('budgets', 'budgets_category_length', 'length(category) <= 50'),
      ('savings_goals', 'savings_goals_name_length', 'length(name) <= 80'),
      ('recurring_payments', 'recurring_payments_description_length', 'length(description) <= 200'),
      ('recurring_payments', 'recurring_payments_category_length', 'length(category) <= 50')
    ) as limits(table_name, constraint_name, expression)
  loop
    if not exists (select 1 from pg_constraint where conname = c.constraint_name) then
      execute format(
        'alter table public.%I add constraint %I check (%s) not valid',
        c.table_name, c.constraint_name, c.expression
      );
    end if;
  end loop;
end
$$;
