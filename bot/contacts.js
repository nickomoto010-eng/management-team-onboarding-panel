"use strict";
const crypto = require("node:crypto");

const ROBLOX_GROUP_URL = "https://groups.roblox.com/v1/groups";
const ROBLOX_USERS_URL = "https://users.roblox.com/v1";

function safeText(value, max = 900) {
  return String(value || "").replace(/[`*_~|]/g, "").slice(0, max);
}
function categoryFor(roleName) {
  const n = String(roleName || "").toLowerCase();
  if (/chairman|vice.?chairman|president|vice.?president/.test(n)) return "👑 Presidential Board";
  if (/chief|\bceo\b|\bcoo\b|\bcao\b/.test(n)) return "🏢 Chief Board";
  if (/executive|board of executives/.test(n)) return "💼 Executive Team";
  if (/staffing|recruit/.test(n)) return "👥 Staffing Department";
  if (/public relations|\brelations\b|pr department/.test(n)) return "📢 Public Relations Department";
  if (/engineer|development|developer/.test(n)) return "🛠️ Development & Engineering Division";
  return null;
}
async function robloxJson(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { "Content-Type": "application/json", ...(options.headers || {}) } });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`Roblox API returned ${response.status}: ${body.slice(0, 180)}`);
  }
  return response.json();
}
async function fetchRobloxGroupRank(userId, groupId) {
  const result = await robloxJson(`https://groups.roblox.com/v2/users/${encodeURIComponent(userId)}/groups/roles`);
  const membership = (result.data || []).find(item => String(item.group?.id) === String(groupId));
  if (!membership?.role) return null;
  return { rank: Number(membership.role.rank || 0), roleName: String(membership.role.name || "Member") };
}
async function fetchGroupMembers(groupId) {
  const members = [];
  let cursor = "";
  do {
    const url = new URL(`${ROBLOX_GROUP_URL}/${groupId}/users`);
    url.searchParams.set("limit", "100");
    url.searchParams.set("sortOrder", "Asc");
    if (cursor) url.searchParams.set("cursor", cursor);
    const page = await robloxJson(url.toString());
    for (const item of page.data || []) {
      const user = item.user || {};
      const role = item.role || {};
      members.push({
        id: String(user.userId || user.id || ""),
        username: user.username || "Unknown",
        displayName: user.displayName || user.username || "Unknown",
        rank: Number(role.rank || item.rank || 0),
        roleName: role.name || item.roleName || "Member"
      });
    }
    cursor = page.nextPageCursor || "";
  } while (cursor);
  return members.filter(m => m.id);
}
function makeContactEmbeds(members, checkedAt, groupId) {
  const groups = new Map();
  for (const m of members) {
    const category = categoryFor(m.roleName);
    if (!category) continue; // Keep this directory focused on corporate leadership and department leadership.
    if (!groups.has(category)) groups.set(category, []);
    groups.get(category).push(m);
  }
  const fields = [];
  for (const [category, list] of groups) {
    list.sort((a,b) => b.rank-a.rank || a.username.localeCompare(b.username));
    let lines = "";
    for (const m of list) {
      const discordContact = m.discordUserId ? `<@${m.discordUserId}> · ` : "";
      const line = `• ${discordContact}[${safeText(m.displayName, 40)}](https://www.roblox.com/users/${m.id}/profile) — **${safeText(m.roleName, 60)}** (@${safeText(m.username, 40)})`;
      if ((lines + "\n" + line).length > 1000) {
        fields.push({ name: category, value: lines || "No listed members." });
        lines = "";
      }
      lines += (lines ? "\n" : "") + line;
    }
    if (lines) fields.push({ name: category, value: lines });
  }
  if (!fields.length) fields.push({ name: "Group directory", value: "No members were returned by Roblox." });
  const chunks = [];
  for (let i=0;i<fields.length;i+=25) {
    chunks.push({
      color: 0x1685d5,
      title: "📞 CONTACT INFORMATION HUB",
      description: "Live directory for Random Supermarket leadership and departments. Positions are read from Roblox group rank names.",
      fields: fields.slice(i,i+25),
      footer: { text: `Random Supermarket • Group ${groupId} • Auto-sync enabled` },
      timestamp: checkedAt
    });
  }
  const leadershipCount = members.filter(m => categoryFor(m.roleName)).length;
  chunks[0].description += `\n\n**Group:** [Staffing Department](https://www.roblox.com/communities/${groupId}/#!/about)\n**Leadership members listed:** ${leadershipCount}`;
  return chunks;
}

function createContactSync({ client, supabase, isPresidential, groupId }) {
  const guildId = process.env.DISCORD_GUILD_ID;
  const intervalMs = Math.max(60000, Number(process.env.CONTACT_SYNC_INTERVAL_MS) || 300000);
  let timer = null;
  let busy = false;

  async function saveSnapshot(members, notifyChanges) {
    const { data: oldRows, error: readError } = await supabase.from("roblox_rank_snapshots")
      .select("roblox_user_id,rank_number,rank_name").eq("guild_id", guildId);
    if (readError) throw readError;
    const previous = new Map((oldRows || []).map(r => [String(r.roblox_user_id), r]));
    const changes = [];
    for (const m of members) {
      const old = previous.get(m.id);
      if (old && (Number(old.rank_number) !== m.rank || String(old.rank_name) !== m.roleName)) changes.push({ member: m, old });
    }
    const rows = members.map(m => ({
      guild_id: guildId, roblox_user_id: m.id, username: m.username, roblox_username: m.username,
      rank_number: m.rank, rank_id: m.rank, rank_name: m.roleName,
      checked_at: new Date().toISOString(), last_checked_at: new Date().toISOString()
    }));
    for (let i=0;i<rows.length;i+=500) {
      const { error } = await supabase.from("roblox_rank_snapshots").upsert(rows.slice(i,i+500), { onConflict: "guild_id,roblox_user_id" });
      if (error) throw error;
    }
    if (notifyChanges && changes.length) {
      for (const change of changes) {
        const { data: link } = await supabase.from("roblox_discord_links").select("discord_user_id")
          .eq("roblox_user_id", change.member.id).maybeSingle();
        if (!link?.discord_user_id) continue;
        try {
          const user = await client.users.fetch(link.discord_user_id);
          await user.send({
            embeds: [{
              color: 0x1685d5, title: "📣 Random Supermarket rank update",
              description: `Your Roblox group rank has changed.\n\n**Previous rank:** ${safeText(change.old.rank_name, 80)}\n**Current rank:** ${safeText(change.member.roleName, 80)}\n\n[View your Roblox profile](https://www.roblox.com/users/${change.member.id}/profile)`,
              timestamp: new Date().toISOString()
            }]
          });
        } catch (e) { console.warn(`Could not DM linked Discord user for Roblox ${change.member.id}:`, e.message); }
      }
    }
    return changes;
  }

  async function updateSavedMessage(channel, embeds) {
    const { data: state, error } = await supabase.from("contact_sync_state").select("*").eq("guild_id", guildId).maybeSingle();
    if (error) throw error;
    if (state?.channel_id && state?.message_id) {
      const savedChannel = await client.channels.fetch(state.channel_id).catch(() => null);
      if (savedChannel?.isTextBased()) {
        const message = await savedChannel.messages.fetch(state.message_id).catch(() => null);
        if (message) {
          await message.edit({ embeds });
          return { channelId: savedChannel.id, messageId: message.id, recreated: false };
        }
      }
      // The stored message was manually deleted or is inaccessible; recreate it in the saved channel if possible.
      const target = savedChannel?.isTextBased() ? savedChannel : channel;
      const sent = await target.send({ embeds });
      const { error: saveError } = await supabase.from("contact_sync_state").upsert({
        guild_id: guildId, channel_id: target.id, message_id: sent.id, group_id: String(groupId), updated_at: new Date().toISOString()
      }, { onConflict: "guild_id" });
      if (saveError) throw saveError;
      return { channelId: target.id, messageId: sent.id, recreated: true };
    }
    const sent = await channel.send({ embeds });
    const { error: saveError } = await supabase.from("contact_sync_state").upsert({
      guild_id: guildId, channel_id: channel.id, message_id: sent.id, group_id: String(groupId), updated_at: new Date().toISOString()
    }, { onConflict: "guild_id" });
    if (saveError) throw saveError;
    return { channelId: channel.id, messageId: sent.id, recreated: true };
  }

  async function performSync(fallbackChannel, notifyChanges = true) {
    if (busy) return null;
    busy = true;
    try {
      const members = await fetchGroupMembers(groupId);
      const { data: links, error: linksError } = await supabase.from("roblox_discord_links").select("roblox_user_id,discord_user_id");
      if (linksError) throw linksError;
      const linkMap = new Map((links || []).map(link => [String(link.roblox_user_id), String(link.discord_user_id)]));
      for (const member of members) member.discordUserId = linkMap.get(member.id) || null;
      const changes = await saveSnapshot(members, notifyChanges);
      const embeds = makeContactEmbeds(members, new Date().toISOString(), groupId);
      const { data: state } = await supabase.from("contact_sync_state").select("channel_id").eq("guild_id", guildId).maybeSingle();
      let channel = fallbackChannel;
      if (state?.channel_id) channel = await client.channels.fetch(state.channel_id).catch(() => fallbackChannel);
      if (!channel?.isTextBased()) throw new Error("The configured Contact Information channel is unavailable.");
      const posted = await updateSavedMessage(channel, embeds);
      return { members: members.length, changes: changes.length, ...posted };
    } finally { busy = false; }
  }

  async function syncInChannel(interaction) {
    await interaction.deferReply({ ephemeral: true });
    try {
      const result = await performSync(interaction.channel, true);
      if (!result) return interaction.editReply("A contact sync is already running. Please wait a moment.");
      await interaction.editReply(`✅ Contact Information Hub synced. **${result.members}** Roblox group members checked; **${result.changes}** rank change(s) detected. Message: <#${result.channelId}>.${result.recreated ? " A new permanent message was created." : " The existing message was updated."}`);
    } catch (error) {
      console.error("Contact sync failed:", error);
      await interaction.editReply(`❌ Contact sync failed: ${String(error.message || error).slice(0, 700)}. Check that the contact-sync SQL migration has been run and the bot can access the channel.`);
    }
  }

  const presidentialRankNames = (process.env.PRESIDENTIAL_ROBLOX_RANKS || "Store Chairman,Vice Chairman,President,Vice President,Owner")
    .split(",").map(x => x.trim().toLowerCase()).filter(Boolean);
  const rankCache = new Map();
  async function hasPresidentialAccess(discordUserId) {
    const { data: link, error } = await supabase.from("roblox_discord_links")
      .select("roblox_user_id").eq("discord_user_id", String(discordUserId)).maybeSingle();
    if (error) throw error;
    if (!link?.roblox_user_id) return false;
    const key = String(link.roblox_user_id);
    const cached = rankCache.get(key);
    if (cached && Date.now() - cached.checkedAt < 60000) return cached.allowed;
    const current = await fetchRobloxGroupRank(key, groupId);
    const allowed = Boolean(current && presidentialRankNames.includes(current.roleName.trim().toLowerCase()));
    rankCache.set(key, { allowed, checkedAt: Date.now() });
    return allowed;
  }

  async function beginLink(interaction, username) {
    await interaction.deferReply({ ephemeral: true });
    try {
      const search = await robloxJson(`${ROBLOX_USERS_URL}/usernames/users`, {
        method: "POST", body: JSON.stringify({ usernames: [username], excludeBannedUsers: false })
      });
      const found = search.data?.[0];
      if (!found?.id) return interaction.editReply("I couldn't find that Roblox username. Check the spelling and try again.");
      const code = `RS-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
      const { error } = await supabase.from("roblox_link_codes").upsert({
        discord_user_id: interaction.user.id, roblox_user_id: String(found.id),
        roblox_username: found.name || username, verification_code: code,
        expires_at: new Date(Date.now()+15*60*1000).toISOString()
      }, { onConflict: "discord_user_id" });
      if (error) throw error;
      return interaction.editReply(`To prove you own **${safeText(found.name || username, 40)}**, add this exact code to your Roblox profile description:\n\n`+`\`\`${code}\`\`\`\n\nThen run **/verify-roblox-link** here. The code expires in 15 minutes. Remove it from your description after verification.`);
    } catch (error) {
      console.error("Roblox link start failed:", error);
      return interaction.editReply("I couldn't start account linking. Please try again later.");
    }
  }

  async function verifyLink(interaction) {
    await interaction.deferReply({ ephemeral: true });
    try {
      const { data: pending, error } = await supabase.from("roblox_link_codes").select("*")
        .eq("discord_user_id", interaction.user.id).maybeSingle();
      if (error) throw error;
      if (!pending || new Date(pending.expires_at).getTime() < Date.now()) return interaction.editReply("No active link code was found. Run /link-roblox again.");
      const profile = await robloxJson(`${ROBLOX_USERS_URL}/users/${pending.roblox_user_id}`);
      if (!String(profile.description || "").includes(pending.verification_code)) {
        return interaction.editReply("I can't see your verification code in that Roblox profile description yet. Add it, save your profile, then try again.");
      }
      const { error: linkError } = await supabase.from("roblox_discord_links").upsert({
        discord_user_id: interaction.user.id, roblox_user_id: String(pending.roblox_user_id),
        roblox_username: pending.roblox_username, linked_at: new Date().toISOString()
      }, { onConflict: "discord_user_id" });
      if (linkError) throw linkError;
      await supabase.from("roblox_link_codes").delete().eq("discord_user_id", interaction.user.id);
      return interaction.editReply(`✅ Your Discord account is now securely linked to Roblox user **${safeText(pending.roblox_username, 40)}**. Rank-change notifications can be sent to your DMs.`);
    } catch (error) {
      console.error("Roblox link verification failed:", error);
      return interaction.editReply("Verification failed. Please try again in a moment.");
    }
  }

  function startPolling() {
    if (timer) return;
    timer = setInterval(async () => {
      try {
        const { data: state, error } = await supabase.from("contact_sync_state").select("channel_id").eq("guild_id", guildId).maybeSingle();
        if (error || !state?.channel_id) return;
        const channel = await client.channels.fetch(state.channel_id).catch(() => null);
        if (!channel?.isTextBased()) return;
        const result = await performSync(channel, true);
        if (result?.changes) console.log(`Contact hub auto-sync: ${result.changes} rank change(s), ${result.members} members.`);
      } catch (error) { console.error("Contact hub auto-sync failed:", error.message); }
    }, intervalMs);
    if (typeof timer.unref === "function") timer.unref();
    console.log(`Contact hub auto-sync enabled (every ${Math.round(intervalMs/60000)} minute(s)).`);
  }

  return { syncInChannel, beginLink, verifyLink, startPolling, hasPresidentialAccess };
}

module.exports = { createContactSync };
