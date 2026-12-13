require("dotenv").config();
const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, Client, EmbedBuilder,
  Events, GatewayIntentBits, PermissionsBitField, REST, Routes, SlashCommandBuilder
} = require("discord.js");
const { createClient } = require("@supabase/supabase-js");
const WebSocket = require("ws");
const { createContactSync } = require("./contacts");
const fs = require("node:fs");
const path = require("node:path");

const required = ["DISCORD_BOT_TOKEN", "DISCORD_CLIENT_ID", "DISCORD_GUILD_ID", "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"];
for (const key of required) if (!process.env[key]) throw new Error(`Missing required environment variable: ${key}`);
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false }, realtime: { transport: WebSocket } });
const csv = value => (value || "").split(",").map(x => x.trim()).filter(Boolean);
const PRESIDENTIAL_ROLE_IDS = csv(process.env.PRESIDENTIAL_ROLE_IDS);
const CLAIM_ROLE_IDS = [...new Set([...PRESIDENTIAL_ROLE_IDS, ...csv(process.env.CLAIM_ROLE_IDS)])];
const LOG_CHANNEL_ID = process.env.SUPPORT_LOG_CHANNEL_ID || "";
const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent] });
const contacts = createContactSync({ client, supabase, isPresidential, groupId: process.env.ROBLOX_GROUP_ID || "188626462" });

const commands = [
  new SlashCommandBuilder().setName("publish-ticket-panel").setDescription("Publish a configured Random Supermarket ticket panel")
    .addStringOption(o => o.setName("panel_id").setDescription("Panel ID from the support dashboard").setRequired(true)),
  new SlashCommandBuilder().setName("support-bot-status").setDescription("Check the support bot connection"),
  new SlashCommandBuilder().setName("synccontacts").setDescription("Create or refresh the live Roblox Contact Information Hub"),
  new SlashCommandBuilder().setName("link-roblox").setDescription("Start linking your Roblox account for rank-change DMs")
    .addStringOption(o => o.setName("username").setDescription("Your exact Roblox username").setRequired(true)),
  new SlashCommandBuilder().setName("verify-roblox-link").setDescription("Verify your Roblox account link using the code from /link-roblox")
].map(x => x.toJSON());

async function isPresidential(member, discordUserId) {
  // Explicit role IDs remain an optional fallback, but the primary check uses
  // the linked Roblox account's current rank in the configured Roblox group.
  if (member?.roles?.cache?.some(role => PRESIDENTIAL_ROLE_IDS.includes(role.id))) return true;
  return contacts.hasPresidentialAccess(discordUserId);
}
function canClaim(member) {
  return member?.roles?.cache?.some(role => CLAIM_ROLE_IDS.includes(role.id)) || false;
}
async function logEvent(ticketId, action, actorId, details = {}) {
  const { error } = await supabase.from("support_ticket_events").insert({ ticket_id: ticketId, action, actor_discord_id: actorId, details });
  if (error) console.error("Ticket event insert failed:", error.message);
}
async function getPanel(panelId) {
  const { data, error } = await supabase.from("support_panels").select("*").eq("id", panelId).eq("is_published", true).maybeSingle();
  if (error) throw error;
  return data;
}
function panelEmbed(panel) {
  const rawColor = String(panel.color || "#1678d3").replace(/^#/, "");
  const embedColor = /^[0-9a-fA-F]{6}$/.test(rawColor) ? parseInt(rawColor, 16) : 0x1678d3;
  return new EmbedBuilder().setColor(embedColor).setTitle(panel.title || panel.name || "Random Supermarket Support")
    .setDescription(panel.description || "Choose a ticket type below and our team will assist you.")
    .setFooter({ text: "Random Supermarket · Official Support System" });
}
function panelRows(panel) {
  const types = Array.isArray(panel.types) ? panel.types : [];
  const rows = [];
  for (let i = 0; i < types.length; i += 5) {
    rows.push(new ActionRowBuilder().addComponents(types.slice(i, i + 5).map(type =>
      new ButtonBuilder().setCustomId(`rs:open:${panel.id}:${type.id}`)
        .setLabel(String(type.button || type.name || "Open ticket").slice(0, 80))
        .setEmoji(type.emoji || "🎫")
        .setStyle(type.color === "green" ? ButtonStyle.Success : type.color === "gray" ? ButtonStyle.Secondary : ButtonStyle.Primary)
    )));
  }
  return rows;
}
async function publishPanel(interaction, panelId) {
  const panel = await getPanel(panelId);
  if (!panel) return interaction.reply({ content: "That panel was not found or is not published in the dashboard yet.", ephemeral: true });
  await interaction.channel.send({ embeds: [panelEmbed(panel)], components: panelRows(panel) });
  await interaction.reply({ content: `Published **${panel.name}** in this channel.`, ephemeral: true });
}
async function openTicket(interaction, panelId, typeId) {
  await interaction.deferReply({ ephemeral: true });
  const panel = await getPanel(panelId);
  const type = panel?.types?.find(t => String(t.id) === typeId);
  if (!panel || !type) return interaction.editReply("This ticket option is unavailable. Please contact support.");
  const { data: existing } = await supabase.from("support_tickets").select("id, channel_id, status")
    .eq("opener_discord_id", interaction.user.id).eq("status", "open");
  const openTickets = existing || [];
  const maxOpen = Math.max(1, Math.min(5, Number(type.maxOpenTickets) || 1));
  if (openTickets.length >= maxOpen) return interaction.editReply(`You already have ${openTickets.length} open ticket(s). The limit for this ticket type is ${maxOpen}.`);

  const guild = interaction.guild;
  const roleIds = Array.isArray(type.roles) ? type.roles.filter(id => /^\d{17,20}$/.test(String(id))) : [];
  const overwrites = [
    { id: guild.roles.everyone.id, deny: [PermissionsBitField.Flags.ViewChannel] },
    { id: interaction.user.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory, ...(type.allowAttachments === false ? [] : [PermissionsBitField.Flags.AttachFiles])] },
    { id: client.user.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory, PermissionsBitField.Flags.ManageChannels] },
    ...roleIds.map(id => ({ id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] }))
  ];
  const categoryId = type.category || panel.default_category_id || null;
  const safeName = `ticket-${interaction.user.username}`.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 80);
  const channel = await guild.channels.create({ name: safeName || `ticket-${interaction.user.id.slice(-5)}`, type: ChannelType.GuildText,
    parent: categoryId || undefined, permissionOverwrites: overwrites, topic: `RS ticket | opener:${interaction.user.id} | type:${type.name}` });
  const { data: ticket, error } = await supabase.from("support_tickets").insert({
    guild_id: guild.id, channel_id: channel.id, panel_id: panel.id, type_id: String(type.id),
    type_name: type.name || "Support", opener_discord_id: interaction.user.id, status: "open"
  }).select().single();
  if (error) {
    await channel.delete("Ticket database insert failed");
    console.error(error);
    return interaction.editReply("I couldn't save this ticket. Please try again later.");
  }
  await logEvent(ticket.id, "opened", interaction.user.id, { channel_id: channel.id, type: type.name });
  const claim = new ButtonBuilder().setCustomId(`rs:claim:${ticket.id}`).setLabel("Claim ticket").setEmoji("🙋").setStyle(ButtonStyle.Success);
  const close = new ButtonBuilder().setCustomId(`rs:close:${ticket.id}`).setLabel("Close ticket").setEmoji("🔒").setStyle(ButtonStyle.Danger);
  const rawTicketColor = String(type.ticketColor || panel.color || "#1678d3").replace(/^#/, "");
  const ticketEmbedColor = /^[0-9a-fA-F]{6}$/.test(rawTicketColor) ? parseInt(rawTicketColor, 16) : 0x1678d3;
  const welcome = new EmbedBuilder().setColor(ticketEmbedColor).setTitle(type.ticketTitle || type.name || "Support ticket")
    .setDescription(type.welcome || "Welcome! A team member will assist you shortly.")
    .setFooter({ text: type.ticketFooter || "Random Supermarket · Support" })
    .addFields({ name: "Opened by", value: `<@${interaction.user.id}>`, inline: true }, { name: "Status", value: "🟢 Open", inline: true });
  if (type.questions) welcome.addFields({ name: "Please provide these details", value: String(type.questions).slice(0, 1024) });
  const pingText = roleIds.length ? roleIds.map(id => `<@&${id}>`).join(" ") : "";
  await channel.send({ content: [pingText, `<@${interaction.user.id}>`, type.pingMessage || ""].filter(Boolean).join(" "),
    embeds: [welcome], components: [new ActionRowBuilder().addComponents(claim, close)],
    allowedMentions: { users: [interaction.user.id], roles: roleIds } });
  await interaction.editReply(`Your ticket has been created: <#${channel.id}>`);
}
async function claimTicket(interaction, ticketId) {
  if (!canClaim(interaction.member)) return interaction.reply({ content: "You don't have permission to claim tickets.", ephemeral: true });
  const { data: ticket, error } = await supabase.from("support_tickets").select("*").eq("id", ticketId).maybeSingle();
  if (error || !ticket || ticket.status !== "open") return interaction.reply({ content: "This ticket is no longer open.", ephemeral: true });
  if (ticket.claimed_by_discord_id) return interaction.reply({ content: `This ticket has already been claimed by <@${ticket.claimed_by_discord_id}>.`, ephemeral: true });
  const { error: updateError } = await supabase.from("support_tickets").update({ claimed_by_discord_id: interaction.user.id, claimed_at: new Date().toISOString() }).eq("id", ticketId).eq("status", "open").is("claimed_by_discord_id", null);
  if (updateError) return interaction.reply({ content: "Unable to claim this ticket. Try again.", ephemeral: true });
  await logEvent(ticketId, "claimed", interaction.user.id);
  await interaction.reply({ content: `🙋 Ticket claimed by <@${interaction.user.id}>.` });
}
async function closeTicket(interaction, ticketId) {
  const openerId = interaction.channel.topic?.match(/opener:(\d+)/)?.[1];
  const ticketRecord = await supabase.from("support_tickets").select("type_id,panel_id").eq("id", ticketId).maybeSingle();
  const panelRecord = ticketRecord.data ? await supabase.from("support_panels").select("types").eq("id", ticketRecord.data.panel_id).maybeSingle() : null;
  const ticketType = panelRecord?.data?.types?.find(t => String(t.id) === String(ticketRecord.data.type_id));
  if (!canClaim(interaction.member) && !(ticketType?.openerCanClose !== false && interaction.user.id === openerId)) {
    return interaction.reply({ content: "Only the ticket opener or an authorized staff member can close this ticket.", ephemeral: true });
  }
  await interaction.deferReply();
  const { data: ticket } = await supabase.from("support_tickets").select("*").eq("id", ticketId).maybeSingle();
  if (!ticket || ticket.status !== "open") return interaction.editReply("This ticket is already closed.");
  await supabase.from("support_tickets").update({ status: "closed", closed_by_discord_id: interaction.user.id, closed_at: new Date().toISOString() }).eq("id", ticketId);
  await logEvent(ticketId, "closed", interaction.user.id);
  const messages = await interaction.channel.messages.fetch({ limit: 100 });
  const transcript = [...messages.values()].sort((a,b)=>a.createdTimestamp-b.createdTimestamp)
    .map(m => `[${new Date(m.createdTimestamp).toISOString()}] ${m.author.tag}: ${m.content}`).join("\n").slice(0, 180000);
  if (LOG_CHANNEL_ID) {
    const logChannel = await client.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
    if (logChannel?.isTextBased()) await logChannel.send({ content: `🔒 Ticket closed · ${interaction.channel.name}\nOpened by: <@${ticket.opener_discord_id}>\nClosed by: <@${interaction.user.id}>`,
      files: [{ attachment: Buffer.from(transcript || "No text messages.", "utf8"), name: `ticket-${ticketId}-transcript.txt` }] }).catch(console.error);
  }
  await interaction.channel.permissionOverwrites.edit(ticket.opener_discord_id, { ViewChannel: false, SendMessages: false }).catch(console.error);
  await interaction.editReply("🔒 This ticket has been closed. The channel will remain available to authorized staff.");
}
client.once(Events.ClientReady, async ready => {
  console.log(`Support bot online as ${ready.user.tag}`);
  try {
    const rest = new REST({ version: "10" }).setToken(process.env.DISCORD_BOT_TOKEN);
    await rest.put(Routes.applicationGuildCommands(process.env.DISCORD_CLIENT_ID, process.env.DISCORD_GUILD_ID), { body: commands });
    console.log("Guild slash commands registered.");
  } catch (error) { console.error("Slash command registration failed:", error); }
  contacts.startPolling();
});
client.on(Events.InteractionCreate, async interaction => {
  try {
    if (interaction.isChatInputCommand()) {
      if (interaction.commandName === "support-bot-status") return interaction.reply({ content: "🟢 Random Supermarket Support bot is online.", ephemeral: true });
      if (interaction.commandName === "synccontacts") {
        if (!(await isPresidential(interaction.member, interaction.user.id))) return interaction.reply({ content: "Presidential access is based on your linked Roblox group rank. Use /link-roblox and /verify-roblox-link first, then try again.", ephemeral: true });
        return contacts.syncInChannel(interaction);
      }
      if (interaction.commandName === "link-roblox") return contacts.beginLink(interaction, interaction.options.getString("username", true));
      if (interaction.commandName === "verify-roblox-link") return contacts.verifyLink(interaction);
      if (interaction.commandName === "publish-ticket-panel") {
        if (!(await isPresidential(interaction.member, interaction.user.id))) return interaction.reply({ content: "Presidential access is based on your linked Roblox group rank. Use /link-roblox and /verify-roblox-link first, then try again.", ephemeral: true });
        return publishPanel(interaction, interaction.options.getString("panel_id", true));
      }
    }
    if (interaction.isButton()) {
      const [prefix, action, first, second] = interaction.customId.split(":");
      if (prefix !== "rs") return;
      if (action === "open") return openTicket(interaction, first, second);
      if (action === "claim") return claimTicket(interaction, first);
      if (action === "close") return closeTicket(interaction, first);
    }
  } catch (error) {
    console.error("Interaction failed:", error);
    const message = "Something went wrong while processing that action.";
    if (interaction.deferred || interaction.replied) await interaction.followUp({ content: message, ephemeral: true }).catch(() => {});
    else await interaction.reply({ content: message, ephemeral: true }).catch(() => {});
  }
});
client.login(process.env.DISCORD_BOT_TOKEN);
