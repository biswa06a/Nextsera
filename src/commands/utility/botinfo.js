import { SlashCommandBuilder, version as djsVersion } from 'discord.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { formatDuration } from '../../core/utils.js';

export default {
  data: new SlashCommandBuilder().setName('botinfo').setDescription('Show information about the bot').setDMPermission(false),
  category: 'utility',

  async execute(interaction) {
    const client = interaction.client;
    const mem = process.memoryUsage();
    const rssMb = (mem.rss / 1024 / 1024).toFixed(1);
    const heapMb = (mem.heapUsed / 1024 / 1024).toFixed(1);

    return interaction.reply({
      embeds: [
        brandEmbed({
          title: "🤖 NEXT'S ERA",
          description: 'All-in-one Discord server management bot.',
          color: BRAND.color,
          thumbnail: client.user.displayAvatarURL({ size: 256 }),
          fields: [
            { name: 'Servers', value: `${client.guilds.cache.size}`, inline: true },
            { name: 'Users', value: `${client.users.cache.size}`, inline: true },
            { name: 'Commands', value: `${client.commands?.size ?? 0}`, inline: true },
            { name: 'Uptime', value: formatDuration(Math.floor(process.uptime())), inline: true },
            { name: 'WebSocket', value: `${client.ws.ping} ms`, inline: true },
            { name: 'Memory', value: `${rssMb} MB RSS • ${heapMb} MB heap`, inline: true },
            { name: 'Runtime', value: `Node ${process.version} • discord.js v${djsVersion}`, inline: false },
          ],
          footer: "NEXT'S ERA • Bot Info",
        }),
      ],
    });
  },
};
