-- Mutual Fund & Policy Tracker - Supabase PostgreSQL Schema

create extension if not exists "pgcrypto";

-- Users table: admin (owner) and workers created by admin
create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  user_id text unique not null,
  password_hash text not null,
  plain_password text,
  full_name text not null,
  phone text,
  bank_account_number text,
  ifsc_code text,
  branch_name text,
  role text not null check (role in ('admin', 'worker')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Commission rates per 100 INR for each product / selling type
create table if not exists public.commission_rates (
  id uuid primary key default gen_random_uuid(),
  product_type text unique not null check (
    product_type in ('mf_sip', 'mf_lumpsum', 'health_insurance', 'life_insurance')
  ),
  rate_per_100 numeric(10, 4) not null default 0,
  updated_at timestamptz not null default now()
);

-- Seed default commission rates (can be updated anytime by admin)
insert into public.commission_rates (product_type, rate_per_100)
values
  ('mf_sip', 0.50),
  ('mf_lumpsum', 0.50),
  ('health_insurance', 1.00),
  ('life_insurance', 1.00)
on conflict (product_type) do nothing;

-- Per-worker custom commission rates (overrides default commission_rates when set)
create table if not exists public.worker_commission_rates (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references public.users(id) on delete cascade,
  product_type text not null check (
    product_type in ('mf_sip', 'mf_lumpsum', 'health_insurance', 'life_insurance')
  ),
  rate_per_100 numeric(10, 4) not null default 0,
  updated_at timestamptz not null default now(),
  unique(worker_id, product_type)
);

-- Client submissions by workers
create table if not exists public.client_submissions (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references public.users(id) on delete cascade,
  client_name text not null,
  phone text not null,
  email text not null,
  address text not null,
  product_type text not null check (
    product_type in ('mf_sip', 'mf_lumpsum', 'health_insurance', 'life_insurance')
  ),
  investment_amount numeric(14, 2) not null check (investment_amount > 0),
  has_bank_details boolean not null default false,
  has_pan_card boolean not null default false,
  has_voter_card boolean not null default false,
  has_aadhar_card boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  is_active boolean not null default true,
  admin_note text,
  applied_rate_per_100 numeric(10, 4),
  calculated_commission numeric(14, 2),
  approved_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_submissions_worker_id on public.client_submissions(worker_id);
create index if not exists idx_submissions_status on public.client_submissions(status);
create index if not exists idx_submissions_approved_at on public.client_submissions(approved_at);
create index if not exists idx_submissions_created_at on public.client_submissions(created_at);

-- Monthly worker payment ledger / receipts
create table if not exists public.worker_payments (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references public.users(id) on delete cascade,
  month text not null,
  amount numeric(14, 2) not null default 0,
  status text not null default 'paid' check (status in ('paid')),
  note text,
  paid_at timestamptz not null default now(),
  unique(worker_id, month)
);

create index if not exists idx_worker_payments_worker_month on public.worker_payments(worker_id, month);
