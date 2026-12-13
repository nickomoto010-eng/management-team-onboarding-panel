-- Random Supermarket Contact Hub compatibility migration
-- Safe to run after the first Contact Sync SQL. Does not delete existing data.

ALTER TABLE public.contact_sync_state
  ADD COLUMN IF NOT EXISTS group_id TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.roblox_rank_snapshots
  ADD COLUMN IF NOT EXISTS guild_id TEXT,
  ADD COLUMN IF NOT EXISTS username TEXT,
  ADD COLUMN IF NOT EXISTS rank_number INTEGER,
  ADD COLUMN IF NOT EXISTS checked_at TIMESTAMPTZ;

-- Backfill the newer field names from the original table columns.
UPDATE public.roblox_rank_snapshots
SET username = COALESCE(username, roblox_username),
    rank_number = COALESCE(rank_number, rank_id),
    checked_at = COALESCE(checked_at, last_checked_at),
    guild_id = COALESCE(guild_id, '1557254920300929046')
WHERE username IS NULL OR rank_number IS NULL OR checked_at IS NULL OR guild_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS roblox_rank_snapshots_guild_user_uidx
  ON public.roblox_rank_snapshots(guild_id, roblox_user_id);

CREATE TABLE IF NOT EXISTS public.roblox_link_codes (
  discord_user_id TEXT PRIMARY KEY,
  roblox_user_id TEXT NOT NULL,
  roblox_username TEXT NOT NULL,
  verification_code TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.contact_sync_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roblox_discord_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roblox_rank_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roblox_link_codes ENABLE ROW LEVEL SECURITY;
