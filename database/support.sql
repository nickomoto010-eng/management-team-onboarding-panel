-- Random Supermarket Support System schema (Supabase / PostgreSQL)
create extension if not exists pgcrypto;

create table if not exists public.support_panels (
  id text primary key,
  name text not null,
  title text,
  description text,
  types jsonb not null default '[]'::jsonb,
  default_category_id text,
  publish_channel_id text,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  guild_id text not null,
  channel_id text not null unique,
  panel_id text references public.support_panels(id) on delete set null,
  type_id text not null,
  type_name text not null,
  opener_discord_id text not null,
  claimed_by_discord_id text,
  claimed_at timestamptz,
  status text not null default 'open' check (status in ('open','closed','deleted')),
  closed_by_discord_id text,
  closed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.support_ticket_events (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  action text not null,
  actor_discord_id text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists support_tickets_opener_status_idx on public.support_tickets(opener_discord_id, status);
create index if not exists support_tickets_status_created_idx on public.support_tickets(status, created_at desc);
create index if not exists support_ticket_events_ticket_created_idx on public.support_ticket_events(ticket_id, created_at);

-- The bot uses the Supabase service-role key on its private host.
-- Never expose that key in browser code. Enable RLS and deny anon/authenticated access.
alter table public.support_panels enable row level security;
alter table public.support_tickets enable row level security;
alter table public.support_ticket_events enable row level security;
