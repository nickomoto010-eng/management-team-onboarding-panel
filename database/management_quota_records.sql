create table if not exists public.management_quota_records (
  user_id text not null,
  username text not null,
  role_name text not null,
  quota_week date not null,
  normal_progress jsonb not null default '{}'::jsonb,
  alternative_progress jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, quota_week)
);

alter table public.management_quota_records enable row level security;

-- The dashboard accesses this table only from its server-side API using
-- SUPABASE_SERVICE_ROLE_KEY. Do not expose that key in browser code.
revoke all on public.management_quota_records from anon, authenticated;
grant all on public.management_quota_records to service_role;

create index if not exists management_quota_records_week_idx
  on public.management_quota_records (quota_week desc);
create index if not exists management_quota_records_role_idx
  on public.management_quota_records (role_name);