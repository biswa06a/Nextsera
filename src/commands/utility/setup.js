import { SlashCommandBuilder, PermissionFlagsBits } from 'discord.js';
import { prisma, getSettings } from '../../core/db.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { deny } from '../../modules/moderation/commandHelpers.js';

function check(ok) {
  return ok ? '✅' : '⬜';
}

export default {
  data: new SlashCommandBuilder().setName('setup').setDescription('Show a setup checklist for this server').setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild).setDMPermission(false),
  category: 'utility',

  async execute(interaction) {
    if (!interaction.member.permissions.has(PermissionFlagsBits.ManageGuild)) {
      return deny(interaction, 'Permission denied', 'You need the **Manage Server** permission to view the setup checklist.');
    }

    const { guild } = interaction;
    const settings = await getSettings(guild.id);
    const [welcome, ticketConfig, roleConfigs, giveawayCount] = await Promise.all([
      prisma.welcomeConfiguration.findUnique({ where: { guildId: guild.id } }),
      prisma.ticketConfiguration.findUnique({ where: { guildId: guild.id } }),
      prisma.roleConfiguration.count({ where: { guildId: guild.id, active: true } }),
      prisma.giveaway.count({ where: { guildId: guild.id } }),
    ]);

    const logChannels = Object.keys(settings.logChannels ?? {});
    const automod = settings.automod ?? {};
    const automodOn = Boolean(automod.enabled);

    const lines = [
      `${check(welcome?.welcomeEnabled)} **Welcome messages** — ${welcome?.welcomeChannelId ? `<#${welcome.welcomeChannelId}>` : 'run `/welcome setup`'}`,
      `${check(settings.verifyEnabled)} **Verification** — ${settings.verifyEnabled ? `<#${settings.verifyChannelId ?? 'unknown'}>` : 'run `/verify setup`'}`,
      `${check((welcome?.autoroleIds?.length ?? 0) > 0)} **Auto roles** — ${welcome?.autoroleIds?.length ? `${welcome.autoroleIds.length} configured` : 'run `/autorole add`'}`,
      `${check(roleConfigs > 0)} **Role menus** — ${roleConfigs ? `${roleConfigs} active` : 'run `/role button` or `/role menu`'}`,
      `${check(Boolean(ticketConfig?.panelMessageId))} **Ticket panel** — ${ticketConfig?.panelMessageId ? `<#${ticketConfig.panelChannelId}>` : 'run `/ticket panel`'}`,
      `${check(automodOn)} **AutoMod** — ${automodOn ? 'enabled' : 'run `/automod` or the dashboard to configure'}`,
      `${check(logChannels.length > 0)} **Logging** — ${logChannels.length ? `${logChannels.length} channel(s) configured` : 'run `/config logchannel`'}`,
      `${check(giveawayCount > 0)} **Giveaways** — ${giveawayCount ? `${giveawayCount} total` : 'run `/giveaway create`'}`,
    ];

    return interaction.reply({
      embeds: [
        brandEmbed({
          title: `🧭 Setup Checklist — ${guild.name}`,
          description: lines.join('\n'),
          color: BRAND.color,
          footer: "NEXT'S ERA • Setup",
        }),
      ],
      ephemeral: true,
    });
  },
};
