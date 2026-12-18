import { SlashCommandBuilder, PermissionFlagsBits, ChannelType } from 'discord.js';
import { getSettings, updateSettings } from '../../core/db.js';
import { brandEmbed, successEmbed, BRAND } from '../../core/embeds.js';
import { LOG_TYPES } from '../../core/logging.js';
import { deny } from '../../modules/moderation/commandHelpers.js';

const MODULE_NAMES = ['moderation', 'automod', 'welcome', 'verification', 'roles', 'channels', 'giveaways', 'tickets', 'logging', 'utility'];

export default {
  data: new SlashCommandBuilder()
    .setName('config')
    .setDescription('View and change server configuration')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false)
    .addSubcommand((sub) => sub.setName('view').setDescription('Show the current server configuration'))
    .addSubcommand((sub) =>
      sub
        .setName('module')
        .setDescription('Enable or disable a module')
        .addStringOption((o) => o.setName('name').setDescription('Module').setRequired(true).addChoices(...MODULE_NAMES.map((m) => ({ name: m, value: m }))))
        .addBooleanOption((o) => o.setName('enabled').setDescription('Enable or disable').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('logchannel')
        .setDescription('Set the log channel for an event type (or the default)')
        .addStringOption((o) =>
          o
            .setName('type')
            .setDescription('Event type')
            .setRequired(true)
            .addChoices({ name: 'default', value: 'default' }, ...LOG_TYPES.map((t) => ({ name: t, value: t }))),
        )
        .addChannelOption((o) => o.setName('channel').setDescription('Channel to log to (omit to clear)').addChannelTypes(ChannelType.GuildText)),
    ),
  category: 'utility',

  async execute(interaction) {
    if (!interaction.member.permissions.has(PermissionFlagsBits.ManageGuild)) {
      return deny(interaction, 'Permission denied', 'You need the **Manage Server** permission to change configuration.');
    }

    const sub = interaction.options.getSubcommand();
    const { guild } = interaction;

    if (sub === 'view') {
      const settings = await getSettings(guild.id);
      const enabled = Object.entries(settings.modules).filter(([, v]) => v).map(([k]) => k);
      const disabled = Object.entries(settings.modules).filter(([, v]) => !v).map(([k]) => k);
      const logChannels = Object.entries(settings.logChannels ?? {});
      const logText = logChannels.length
        ? logChannels.map(([type, id]) => `• **${type}** → <#${id}>`).join('\n')
        : 'No log channels configured.';

      return interaction.reply({
        embeds: [
          brandEmbed({
            title: '⚙️ Server Configuration',
            color: BRAND.color,
            fields: [
              { name: 'Enabled modules', value: enabled.join(', ') || 'None', inline: false },
              { name: 'Disabled modules', value: disabled.join(', ') || 'None', inline: false },
              { name: 'Log channels', value: logText.slice(0, 1024), inline: false },
              { name: 'Protected roles', value: settings.protectedRoleIds?.length ? settings.protectedRoleIds.map((id) => `<@&${id}>`).join(', ') : 'None', inline: false },
              { name: 'Lockdown', value: settings.lockdown ? '🔒 Active' : '🔓 Inactive', inline: true },
              { name: 'Warning thresholds', value: settings.warningThresholds?.length ? `${settings.warningThresholds.length} configured` : 'None', inline: true },
            ],
            footer: "NEXT'S ERA • Configuration",
          }),
        ],
        ephemeral: true,
      });
    }

    if (sub === 'module') {
      const name = interaction.options.getString('name');
      const enabled = interaction.options.getBoolean('enabled');
      const settings = await getSettings(guild.id);
      const modules = { ...settings.modules, [name]: enabled };
      await updateSettings(guild.id, { modules });
      return interaction.reply({
        embeds: [successEmbed('Module updated', `**${name}** is now ${enabled ? '✅ enabled' : '⛔ disabled'}.`)],
        ephemeral: true,
      });
    }

    if (sub === 'logchannel') {
      const type = interaction.options.getString('type');
      const channel = interaction.options.getChannel('channel');
      const settings = await getSettings(guild.id);
      const logChannels = { ...(settings.logChannels ?? {}) };
      if (channel) logChannels[type] = channel.id;
      else delete logChannels[type];
      await updateSettings(guild.id, { logChannels });
      return interaction.reply({
        embeds: [
          successEmbed(
            'Log channel updated',
            channel ? `**${type}** events will now be logged to <#${channel.id}>.` : `Cleared the **${type}** log channel.`,
          ),
        ],
        ephemeral: true,
      });
    }

    return deny(interaction, 'Unknown action', 'That configuration action is not supported.');
  },
};
