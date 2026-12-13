# Random Supermarket Support Bot

Discord.js v14 bot for the Random Supermarket ticket system.

## Features in this first bot release
- Presidential+ slash command to publish a panel that is marked published in Supabase.
- Ticket buttons create private Discord channels.
- Configured Discord server role IDs are pinged on ticket creation.
- MR/HR/Presidential staff roles configured for claiming can claim tickets.
- Ticket opener or authorized staff can close a ticket.
- Ticket events are recorded in Supabase.
- A transcript is sent to the configured Presidential log channel on close.

## Setup
1. Create a Discord application and bot in the Discord Developer Portal.
2. Invite it to your server with View Channels, Send Messages, Embed Links, Attach Files, Read Message History, Manage Channels, and Use Application Commands. Keep the bot role above staff roles it must grant channel access to.
3. Run the SQL in `database/support.sql` in the Supabase SQL editor.
4. Copy `.env.example` values into your bot host's secret/environment settings. Never commit real tokens.
5. In this folder run `npm install`, then `npm start`. Use an always-on Node host (Railway, Render worker, or VPS), not a Vercel serverless function.
6. Configure a panel row in `support_panels` with its `id`, `name`, `title`, `description`, `types` JSON array, and set `is_published=true`. Then run `/publish-ticket-panel panel_id:<id>` in the server as Presidential+.

Each type JSON object uses: `id`, `name`, `button`, `emoji`, `color` (blue/green/gray), `description`, `welcome`, `questions`, `roles` (array of Discord role IDs), `pingMessage`, and optional `category` (Discord category ID).

## Permissions
- `PRESIDENTIAL_ROLE_IDS`: comma-separated Discord role IDs. Only these roles can publish panels.
- `CLAIM_ROLE_IDS`: comma-separated MR/HR Discord role IDs allowed to claim/handle tickets. Presidential roles are automatically included.
- The bot never lets MR/HR configure panel ping roles or channels. That configuration belongs in the Presidential dashboard.
- Make the log channel private to Presidential+ in Discord permissions. The bot sends transcripts there.

## Required environment variables
See the root `.env.example`. Do not share the bot token in chat or commit it to GitHub.


## Live Roblox Contact Information Hub
- `/synccontacts` is Presidential+ only and publishes/updates the directory in the channel where it is first run.
- The bot stores the channel and message IDs in Supabase and edits that same message on later checks. If the message is deleted, the next sync recreates it in the saved channel.
- The bot polls the Roblox group every 5 minutes by default (`CONTACT_SYNC_INTERVAL_MS` can change this; minimum 60 seconds), updates rank names and directory membership, and detects promotions/demotions.
- The first snapshot is a baseline; DMs are sent only for rank changes detected after that baseline.
- Members can link Discord to Roblox with `/link-roblox username`, place the one-time code in their Roblox profile description, and run `/verify-roblox-link`. This ownership check is required before rank-change DMs are sent.
- Department sections are inferred from Roblox group rank names. Rename Roblox roles to include department/leadership terms (for example Staffing, Public Relations, Engineer, Executive, President) for automatic categorization.
- Run `database/contact-sync.sql` in Supabase SQL Editor before using these commands.
- Optional environment variables: `ROBLOX_GROUP_ID=188626462`, `CONTACT_SYNC_INTERVAL_MS=300000`.
- The bot needs View Channel, Send Messages, Embed Links, Read Message History, and Use Application Commands in the chosen channel. The bot must have DMs enabled by the recipient; Discord may block DMs.
