import { SlashCommandBuilder } from 'discord.js';
import { prisma } from '../../core/db.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';

export default {
  data: new SlashCommandBuilder().setName('ping').setDescription('Check the bot and database latency').setDMPermission(false),
  category: 'utility',

  async execute(interaction) {
    const sentAt = Date.now();
    await interaction.deferReply();
    const roundTrip = Date.now() - sentAt;

    const dbStart = Date.now();
    let dbOk = true;
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      dbOk = false;
    }
    const dbMs = Date.now() - dbStart;

    const wsPing = interaction.client.ws.ping;
    const status = wsPing < 150 && dbOk ? '🟢 Excellent' : wsPing < 400 && dbOk ? '🟡 Good' : '🔴 Degraded';

    return interaction.editReply({
      embeds: [
        brandEmbed({
          title: '🏓 Pong!',
          color: wsPing < 400 && dbOk ? BRAND.success : BRAND.warning,
          fields: [
            { name: 'WebSocket', value: `${wsPing} ms`, inline: true },
            { name: 'Round trip', value: `${roundTrip} ms`, inline: true },
            { name: 'Database', value: dbOk ? `${dbMs} ms` : 'Unreachable', inline: true },
            { name: 'Status', value: status, inline: true },
          ],
          footer: "NEXT'S ERA • Diagnostics",
        }),
      ],
    });
  },
};
