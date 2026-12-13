"use strict";

const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");

function normalizeRole(value) {
  return String(value || "").normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

function clean(value, max = 80) {
  return String(value || "").replace(/[`*_~|]/g, "").slice(0, max);
}

const ROLE_CATEGORIES = [
  { key: "presidential", title: "👑 Presidential Board", color: 0xF1C40F, banner: "https://raw.githubusercontent.com/nickomoto010-eng/management-team-onboarding-panel/main/bot/assets/contact-banners/presidential.svg", icon: "https://raw.githubusercontent.com/nickomoto010-eng/management-team-onboarding-panel/main/bot/assets/rank-icons/presidential.svg", match: n => /^(store chairman|vice chairperson|president|vice president)$/.test(normalizeRole(n)) || /presidential board|presidential team/.test(normalizeRole(n)) },
  { key: "chief", title: "🏛️ Chief Board", color: 0xE74C3C, banner: "https://raw.githubusercontent.com/nickomoto010-eng/management-team-onboarding-panel/main/bot/assets/contact-banners/chief.svg", icon: "https://raw.githubusercontent.com/nickomoto010-eng/management-team-onboarding-panel/main/bot/assets/rank-icons/chief.svg", match: n => /^(ceo|coo|cao|chief executive officer|chief operating officer|chief administrative officer)$/.test(normalizeRole(n)) },
  { key: "executive", title: "💼 Executive Team", color: 0x9B59B6, banner: "https://raw.githubusercontent.com/nickomoto010-eng/management-team-onboarding-panel/main/bot/assets/contact-banners/executive.svg", icon: "https://raw.githubusercontent.com/nickomoto010-eng/management-team-onboarding-panel/main/bot/assets/rank-icons/executive.svg", match: n => /board of executives|executive director|senior executive|store executive/.test(normalizeRole(n)) },
  { key: "staffing", title: "👥 Staffing Department", color: 0x3498DB, banner: "https://raw.githubusercontent.com/nickomoto010-eng/management-team-onboarding-panel/main/bot/assets/contact-banners/staffing.svg", icon: "https://raw.githubusercontent.com/nickomoto010-eng/management-team-onboarding-panel/main/bot/assets/rank-icons/staffing.svg", match: n => /staffing lead|staffing co lead|staffing department/.test(normalizeRole(n)) },
  { key: "relations", title: "📣 Public Relations Department", color: 0xE84393, banner: "https://raw.githubusercontent.com/nickomoto010-eng/management-team-onboarding-panel/main/bot/assets/contact-banners/relations.svg", icon: "https://raw.githubusercontent.com/nickomoto010-eng/management-team-onboarding-panel/main/bot/assets/rank-icons/relations.svg", match: n => /public relations lead|public relations co lead|public relations department/.test(normalizeRole(n)) },
  { key: "engineering", title: "🛠️ Development & Engineering Division", color: 0x16A085, banner: "https://raw.githubusercontent.com/nickomoto010-eng/management-team-onboarding-panel/main/bot/assets/contact-banners/engineering.svg", icon: "https://raw.githubusercontent.com/nickomoto010-eng/management-team-onboarding-panel/main/bot/assets/rank-icons/engineering.svg", match: n => /head of engineers|head engineer|server engineer|engineer/.test(normalizeRole(n)) }
];

function createContactSync({ client, supabase }) {
  const guildId = process.env.DISCORD_GUILD_ID;
  const intervalMs = Math.max(60000, Number(process.env.CONTACT_SYNC_INTERVAL_MS) || 300000);
  let timer = null;
  let busy = false;

  async function buildEmbeds(members, checkedAt) {
    // Convert SVG artwork to PNG attachments. Discord thumbnails render in the
    // upper-right of an embed, so department logos stay at the TOP instead of
    // being buried in the large banner image.
    const files = [];
    const imageNames = { header: "contact-information-header-v2.png" };
    const headerPath = path.join(__dirname, "assets", "contact-banners", "contact-header.svg");
    const headerPng = await sharp(fs.readFileSync(headerPath)).png().toBuffer();
    files.push({ attachment: headerPng, name: imageNames.header });

    for (const category of ROLE_CATEGORIES) {
      const bannerName = `${category.key}-banner-v2.png`;
      const bannerPath = path.join(__dirname, "assets", "contact-banners", `${category.key}.svg`);
      const iconPath = path.join(__dirname, "assets", "rank-icons", `${category.key}.svg`);
      const [banner, icon] = await Promise.all([
        sharp(fs.readFileSync(bannerPath)).png().toBuffer(),
        sharp(fs.readFileSync(iconPath)).png().toBuffer()
      ]);
      const logo = await sharp(icon).resize(220, 220, { fit: "contain" }).png().toBuffer();
      const combinedBanner = await sharp(banner).composite([{ input: logo, top: 35, left: 950 }]).png().toBuffer();
      files.push({ attachment: combinedBanner, name: bannerName });
      imageNames[category.key] = { banner: bannerName, icon: bannerName };
    }
    const sections = [];
    for (const category of ROLE_CATEGORIES) {
      const byRole = new Map();
      for (const member of members) {
        const roles = [...member.roles.cache.values()]
          .filter(role => role.id !== member.guild.id && category.match(role.name));

        // Engineering roles are hierarchical: show exactly one, highest-priority role per member.
        const selectedRoles = category.key === "engineering"
          ? roles.sort((a, b) => {
              const priority = name => /head of engineers|head engineer/i.test(name) ? 3 : /server engineer/i.test(name) ? 2 : 1;
              return priority(b.name) - priority(a.name) || b.position - a.position;
            }).slice(0, 1)
          : roles;

        for (const role of selectedRoles) {
          if (!byRole.has(role.id)) byRole.set(role.id, { role, members: [] });
          byRole.get(role.id).members.push(member);
        }
      }

      let fields;
      if (category.key === "chief") {
        // Always include the Chief Operating Officer position, even when vacant.
        const cooEntries = [...byRole.values()].filter(entry =>
          /^(coo|chief operating officer)$/.test(normalizeRole(entry.role.name))
        );
        const cooMembers = [...new Map(cooEntries.flatMap(entry => entry.members).map(member => [member.id, member])).values()]
          .sort((a, b) => a.displayName.localeCompare(b.displayName));
        fields = [{
          name: `✦ Chief Operating Officer  ·  ${cooMembers.length}`,
          value: cooMembers.length ? cooMembers.map(member => `▸ <@${member.id}>`).join("\\n").slice(0, 1024) : "_Vacant — no members assigned._",
          inline: false
        }, ...[...byRole.values()]
          .filter(entry => !/^(coo|chief operating officer)$/.test(normalizeRole(entry.role.name)))
          .sort((a, b) => b.role.position - a.role.position)
          .map(({ role, members: roleMembers }) => {
            const sorted = [...new Map(roleMembers.map(member => [member.id, member])).values()]
              .sort((a, b) => a.displayName.localeCompare(b.displayName));
            return {
              name: `✦ ${clean(role.name, 70)}  ·  ${sorted.length}`,
              value: sorted.map(member => `▸ <@${member.id}>`).join("\\n").slice(0, 1024) || "_No members assigned._",
              inline: false
            };
          })];
      } else if (category.key === "presidential") {
        // Always display all four Presidential Board positions, even when vacant.
        const presidentialRanks = ["Store Chairman", "Vice Chairperson", "President", "Vice President"];
        fields = presidentialRanks.map(rankName => {
          const matchingRoles = [...byRole.values()].filter(entry =>
            normalizeRole(entry.role.name) === normalizeRole(rankName)
          );
          const roleMembers = [...new Map(matchingRoles.flatMap(entry => entry.members).map(member => [member.id, member])).values()]
            .sort((a, b) => a.displayName.localeCompare(b.displayName));
          return {
            name: `✦ ${rankName}  ·  ${roleMembers.length}`,
            value: roleMembers.length ? roleMembers.map(member => `▸ <@${member.id}>`).join("\n").slice(0, 1024) : "_Vacant — no members assigned._",
            inline: false
          };
        });
      } else {
        const orderedRoles = category.key === "chief"
          ? [...byRole.values()].sort((a, b) => {
              const order = name => {
                const roleName = normalizeRole(name);
                if (/^(ceo|chief executive officer)$/.test(roleName)) return 0;
                if (/^(coo|chief operating officer)$/.test(roleName)) return 1;
                if (/^(cao|chief administrative officer)$/.test(roleName)) return 2;
                return 3;
              };
              return order(a.role.name) - order(b.role.name) || b.role.position - a.role.position;
            })
          : [...byRole.values()].sort((a, b) => b.role.position - a.role.position);
        fields = orderedRoles
          .map(({ role, members: roleMembers }) => {
            const sorted = [...new Map(roleMembers.map(member => [member.id, member])).values()]
              .sort((a, b) => a.displayName.localeCompare(b.displayName));
            return {
              name: `✦ ${clean(role.name, 70)}  ·  ${sorted.length}`,
              value: sorted.map(member => `▸ <@${member.id}>`).join("\n").slice(0, 1024) || "_No members assigned._",
              inline: false
            };
          });
      }

      if (fields.length) {
        const embed = {
          color: category.color,
          title: category.title,
          description: "━━━━━━━━━━━━━━━━━━━━\n**RANDOM SUPERMARKET • STAFF DIRECTORY**\n━━━━━━━━━━━━━━━━━━━━",
          fields: fields.slice(0, 25),
          thumbnail: { url: `attachment://${imageNames[category.key].icon}` },
          image: { url: `attachment://${imageNames[category.key].banner}` },
          footer: { text: "Live Discord role directory • Updated automatically" },
          timestamp: checkedAt
        };
        sections.push(embed);
      }
    }

    if (!sections.length) {
      sections.push({
        color: 0x1685D5,
        title: "📇 Random Supermarket • Contact Directory",
        description: "No matching staff roles were found. Check that the Discord roles use the configured department/rank names.",
        timestamp: checkedAt
      });
    }

    // Keep the branded cover separate from department cards.
    const embeds = [{
      color: 0x1685D5,
      title: "🛒 RANDOM SUPERMARKET CONTACT INFORMATION",
      description: "**OFFICIAL STAFF DIRECTORY**\nWelcome to the Random Supermarket Contact Information Hub. Find our leadership and department teams below.\n\n🔄 Automatically refreshed every 5 minutes\n🏷️ Positions are determined by Discord server roles.",
      image: { url: `attachment://${imageNames.header}` },
      footer: { text: "Random Supermarket • Staff Services" },
      timestamp: checkedAt
    }, ...sections];
    return { embeds, files };
  }

  async function updateSavedMessage(channel, payload) {
    const { embeds, files } = payload;
    const { data: state, error } = await supabase.from("contact_sync_state").select("*").eq("guild_id", guildId).maybeSingle();
    if (error) throw error;
    if (state?.channel_id && state?.message_id) {
      const savedChannel = await client.channels.fetch(state.channel_id).catch(() => null);
      if (savedChannel?.isTextBased()) {
        const message = await savedChannel.messages.fetch(state.message_id).catch(() => null);
        if (message) {
          // Discord permits at most 10 embeds per message.
          try {
            await message.edit({ embeds: embeds.slice(0, 10), files });
            return { channelId: savedChannel.id, recreated: false };
          } catch (editError) {
            console.error("Could not edit saved contact message; creating a replacement:", editError);
            const replacement = await savedChannel.send({ embeds: embeds.slice(0, 10), files });
            const { error: replaceError } = await supabase.from("contact_sync_state").upsert({
              guild_id: guildId, channel_id: savedChannel.id, message_id: replacement.id,
              roblox_group_id: "188626462", last_synced_at: new Date().toISOString()
            }, { onConflict: "guild_id" });
            if (replaceError) throw replaceError;
            await message.delete().catch(() => null);
            return { channelId: savedChannel.id, recreated: true };
          }
        }
      }
      const target = savedChannel?.isTextBased() ? savedChannel : channel;
      const sent = await target.send({ embeds: embeds.slice(0, 10), files });
      const { error: saveError } = await supabase.from("contact_sync_state").upsert({
        guild_id: guildId, channel_id: target.id, message_id: sent.id,
        roblox_group_id: "188626462", last_synced_at: new Date().toISOString()
      }, { onConflict: "guild_id" });
      if (saveError) throw saveError;
      return { channelId: target.id, recreated: true };
    }
    const sent = await channel.send({ embeds: embeds.slice(0, 10), files });
    const { error: saveError } = await supabase.from("contact_sync_state").upsert({
      guild_id: guildId, channel_id: channel.id, message_id: sent.id,
      roblox_group_id: "188626462", last_synced_at: new Date().toISOString()
    }, { onConflict: "guild_id" });
    if (saveError) throw saveError;
    return { channelId: channel.id, recreated: true };
  }

  async function fetchGuildMembersWithRetry(guild) {
    // Discord can temporarily rate-limit Gateway opcode 8 (Request Guild Members).
    // Respect the retry delay instead of failing the whole contact sync immediately.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await guild.members.fetch();
        return [...guild.members.cache.values()].filter(member => !member.user.bot);
      } catch (error) {
        const message = String(error?.message || error);
        const limited = /opcode 8.*rate limited|rate limited.*opcode 8/i.test(message);
        if (!limited || attempt === 1) throw error;
        const match = message.match(/retry after\s+([0-9.]+)\s*seconds?/i);
        const waitMs = match ? Math.ceil(Number(match[1]) * 1000) + 1000 : 15000;
        console.warn(`Discord rate-limited member fetch (opcode 8); retrying in ${waitMs}ms.`);
        await new Promise(resolve => setTimeout(resolve, waitMs));
      }
    }
    throw new Error("Discord member fetch was rate limited. Please retry shortly.");
  }

  async function performSync(fallbackChannel) {
    if (busy) return null;
    busy = true;
    try {
      const guild = await client.guilds.fetch(guildId);
      const members = await fetchGuildMembersWithRetry(guild);
      const payload = await buildEmbeds(members, new Date().toISOString());
      const { data: state } = await supabase.from("contact_sync_state").select("channel_id").eq("guild_id", guildId).maybeSingle();
      let channel = fallbackChannel;
      if (state?.channel_id) channel = await client.channels.fetch(state.channel_id).catch(() => fallbackChannel);
      if (!channel?.isTextBased()) throw new Error("The configured Contact Information channel is unavailable.");
      const posted = await updateSavedMessage(channel, payload);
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
      await interaction.editReply(`✅ **Contact Directory refreshed!** Checked ${result.members} Discord members. Updated <#${result.channelId}>.${result.recreated ? " A new directory message was created." : " The existing directory was redesigned and updated."}`);
    } catch (error) {
      console.error("Contact sync failed:", error);
      await interaction.editReply(`❌ Contact sync failed: ${String(error.message || error).slice(0, 700)}. Check the bot's Server Members Intent, channel permissions, and Supabase service-role access.`);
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
