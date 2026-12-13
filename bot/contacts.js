"use strict";

function clean(value, max = 80) {
  return String(value || "").replace(/[`*_~|]/g, "").slice(0, max);
}

const ROLE_CATEGORIES = [
  { title: "👑 Presidential Board", match: n => /^(store )?(chairman|vice chairman|president|vice president)$/.test(n) },
  { title: "🏢 Chief Board", match: n => /^(ceo|coo|cao|chief executive officer|chief operating officer|chief administrative officer)$/.test(n) },
  { title: "💼 Executive Team", match: n => /board of executives|executive director|senior executive|store executive/.test(n) },
  { title: "👥 Staffing Department", match: n => /staffing lead|staffing co-lead|staffing department/.test(n) },
  { title: "📢 Public Relations Department", match: n => /public relations lead|public relations co-lead|public relations department/.test(n) },
  { title: "🛠️ Development & Engineering Division", match: n => /head of engineers|server engineer|engineer/.test(n) }
];

function createContactSync({ client, supabase }) {
  const guildId = process.env.DISCORD_GUILD_ID;
  const intervalMs = Math.max(60000, Number(process.env.CONTACT_SYNC_INTERVAL_MS) || 300000);
  let timer = null;
  let busy = false;

  function buildEmbeds(members, checkedAt) {
    const groups = new Map(ROLE_CATEGORIES.map(category => [category.title, []]));
    for (const member of members) {
      const roles = [...member.roles.cache.values()].filter(role => role.id !== member.guild.id);
      for (const role of roles) {
        const category = ROLE_CATEGORIES.find(item => item.match(role.name.trim().toLowerCase()));
        if (category) groups.get(category.title).push({ member, role });
      }
    }
    const fields = [];
    for (const [title, entries] of groups) {
      const unique = new Map();
      for (const entry of entries) unique.set(entry.member.id + ":" + entry.role.id, entry);
      const sorted = [...unique.values()].sort((a,b) => a.role.position - b.role.position || a.member.displayName.localeCompare(b.member.displayName));
      let lines = "";
      for (const { member, role } of sorted) {
        const line = `• <@${member.id}> — **${clean(role.name, 60)}**`;
        if ((lines + "\\n" + line).length > 1000) {
          fields.push({ name: title, value: lines || "No listed members." });
          lines = "";
        }
        lines += (lines ? "\\n" : "") + line;
      }
      if (lines) fields.push({ name: title, value: lines });
    }
    if (!fields.length) fields.push({ name: "Directory", value: "No matching Discord roles or members were found." });
    const embeds = [];
    for (let i = 0; i < fields.length; i += 25) {
      embeds.push({
        color: 0x1685d5,
        title: "📞 RANDOM SUPERMARKET CONTACT INFORMATION HUB",
        description: "Live staff directory. **All positions and access are based on Discord server roles**, not Roblox group ranks. Assign or change a member's Discord roles to update this directory.",
        fields: fields.slice(i, i + 25),
        footer: { text: "Random Supermarket • Discord role sync enabled" },
        timestamp: checkedAt
      });
    }
    return embeds;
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
          return { channelId: savedChannel.id, recreated: false };
        }
      }
      const target = savedChannel?.isTextBased() ? savedChannel : channel;
      const sent = await target.send({ embeds });
      const { error: saveError } = await supabase.from("contact_sync_state").upsert({
        guild_id: guildId, channel_id: target.id, message_id: sent.id,
        group_id: "discord-roles", updated_at: new Date().toISOString()
      }, { onConflict: "guild_id" });
      if (saveError) throw saveError;
      return { channelId: target.id, recreated: true };
    }
    const sent = await channel.send({ embeds });
    const { error: saveError } = await supabase.from("contact_sync_state").upsert({
      guild_id: guildId, channel_id: channel.id, message_id: sent.id,
      group_id: "discord-roles", updated_at: new Date().toISOString()
    }, { onConflict: "guild_id" });
    if (saveError) throw saveError;
    return { channelId: channel.id, recreated: true };
  }

  async function performSync(fallbackChannel) {
    if (busy) return null;
    busy = true;
    try {
      const guild = await client.guilds.fetch(guildId);
      await guild.members.fetch();
      const members = [...guild.members.cache.values()].filter(member => !member.user.bot);
      const embeds = buildEmbeds(members, new Date().toISOString());
      const { data: state } = await supabase.from("contact_sync_state").select("channel_id").eq("guild_id", guildId).maybeSingle();
      let channel = fallbackChannel;
      if (state?.channel_id) channel = await client.channels.fetch(state.channel_id).catch(() => fallbackChannel);
      if (!channel?.isTextBased()) throw new Error("The configured Contact Information channel is unavailable.");
      const posted = await updateSavedMessage(channel, embeds);
      return { members: members.length, ...posted };
    } finally {
      busy = false;
    }
  }

  async function syncInChannel(interaction) {
    await interaction.deferReply({ ephemeral: true });
    try {
      const result = await performSync(interaction.channel);
      if (!result) return interaction.editReply("A contact sync is already running. Please wait a moment.");
      await interaction.editReply(`✅ Contact Information Hub synced using Discord roles. **${result.members}** server members checked. Message: <#${result.channelId}>.${result.recreated ? " A new permanent message was created." : " The existing message was updated."}`);
    } catch (error) {
      console.error("Contact sync failed:", error);
      await interaction.editReply(`❌ Contact sync failed: ${String(error.message || error).slice(0, 700)}. Check the bot's Server Members Intent and channel permissions.`);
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
        const result = await performSync(channel);
        if (result) console.log(`Discord contact hub auto-sync: ${result.members} members checked.`);
      } catch (error) {
        console.error("Discord contact hub auto-sync failed:", error.message);
      }
    }, intervalMs);
    if (typeof timer.unref === "function") timer.unref();
    console.log(`Discord role contact sync enabled (every ${Math.round(intervalMs / 60000)} minute(s)).`);
  }

  return { syncInChannel, startPolling };
}

module.exports = { createContactSync };
