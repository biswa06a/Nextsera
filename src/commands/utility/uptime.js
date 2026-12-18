import { SlashCommandBuilder } from 'discord.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { formatDuration } from '../../core/utils.js';

export default {
  data: new SlashCommandBuilder().setName('uptime').setDescription('Show how long the bot has been online').setDMPermission(false),
  category: 'utility',

  async execute(interaction) {
    const processSeconds = Math.floor(process.uptime());
    const readyAt = interaction.client.readyAt ?? new Date();
    const onlineSeconds = Math.floor((Date.now() - readyAt.getTime()) / 1000);

    return interaction.reply({
      embeds: [
        brandEmbed({
          title: '⏱️ Uptime',
          color: BRAND.color,
          fields: [
            { name: 'Online since ready', value: formatDuration(onlineSeconds), inline: true },
            { name: 'Process uptime', value: formatDuration(processSeconds), inline: true },
            { name: 'Ready at', value: `<t:${Math.floor(readyAt.getTime() / 1000)}:f>`, inline: true },
          ],
          footer: "NEXT'S ERA • Status",
        }),
      ],
    });
  },
};
