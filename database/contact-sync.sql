-- Random Supermarket Contact Information Hub
-- Run this once in Supabase SQL Editor before using /synccontacts.
create table if not exists public.contact_sync_state (
  guild_id text primary key,
  channel_id text not null,
  message_id text not null,
  group_id text not null default '188626462',
  updated_at timestamptz not null default now()
);

create table if not exists public.roblox_rank_snapshots (
  guild_id text not null,
  roblox_user_id text not null,
  username text not null,
  rank_number integer not null default 0,
  rank_name text not null,
  checked_at timestamptz not null default now(),
  primary key (guild_id, roblox_user_id)
);

create table if not exists public.roblox_discord_links (
  discord_user_id text primary key,
  roblox_user_id text not null unique,
  roblox_username text not null,
  linked_at timestamptz not null default now()
);

create table if not exists public.roblox_link_codes (
  discord_user_id text primary key,
  roblox_user_id text not null,
  roblox_username text not null,
  verification_code text not null,
  expires_at timestamptz not null
);

alter table public.contact_sync_state enable row level security;
alter table public.roblox_rank_snapshots enable row level security;
alter table public.roblox_discord_links enable row level security;
alter table public.roblox_link_codes enable row level security;
