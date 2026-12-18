import { SlashCommandBuilder } from 'discord.js';
import { prisma } from '../../core/db.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { formatDuration } from '../../core/utils.js';

export default {
  data: new SlashCommandBuilder().setName('health').setDescription('Run a health check on the bot').setDMPermission(false),
  category: 'utility',

  async execute(interaction) {
    await interaction.deferReply({ ephemeral: true });

    const dbStart = Date.now();
    let dbOk = true;
    let dbError = null;
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch (err) {
      dbOk = false;
      dbError = err.message;
    }
    const dbMs = Date.now() - dbStart;

    const mem = process.memoryUsage();
    const rssMb = (mem.rss / 1024 / 1024).toFixed(1);
    const heapMb = (mem.heapUsed / 1024 / 1024).toFixed(1);
    const ws = interaction.client.ws.ping;

    const scheduler = interaction.client.schedulerStatus?.() ?? { running: false, lastTickAt: null };

    const fields = [
      { name: 'Discord gateway', value: ws < 400 ? `🟢 ${ws} ms` : `🟡 ${ws} ms`, inline: true },
      { name: 'Database', value: dbOk ? `🟢 ${dbMs} ms` : `🔴 Unreachable`, inline: true },
      { name: 'Scheduler', value: scheduler.running ? `🟢 Running` : `🔴 Stopped`, inline: true },
      { name: 'Uptime', value: formatDuration(Math.floor(process.uptime())), inline: true },
      { name: 'Memory', value: `${rssMb} MB RSS`, inline: true },
      { name: 'Heap', value: `${heapMb} MB`, inline: true },
    ];
    if (scheduler.lastTickAt) {
      fields.push({ name: 'Last scheduler tick', value: `<t:${Math.floor(scheduler.lastTickAt / 1000)}:R>`, inline: true });
    }
    if (dbError) fields.push({ name: 'Database error', value: dbError.slice(0, 1024), inline: false });

    return interaction.editReply({
      embeds: [
        brandEmbed({
          title: '🩺 Health Check',
          color: dbOk ? BRAND.success : BRAND.danger,
          fields,
          footer: "NEXT'S ERA • Health",
        }),
      ],
    });
  },
};
