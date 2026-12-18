import { SlashCommandBuilder } from 'discord.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';

export default {
  data: new SlashCommandBuilder().setName('membercount').setDescription('Show the server member count').setDMPermission(false),
  category: 'utility',

  async execute(interaction) {
    const { guild } = interaction;
    const members = guild.members.cache;
    const bots = members.filter((m) => m.user.bot).size;
    const total = guild.memberCount;
    const humans = Math.max(total - bots, 0);

    return interaction.reply({
      embeds: [
        brandEmbed({
          title: `👥 ${guild.name}`,
          color: BRAND.color,
          fields: [
            { name: 'Total members', value: `${total}`, inline: true },
            { name: 'Humans', value: `${humans}`, inline: true },
            { name: 'Bots', value: `${bots}`, inline: true },
          ],
          footer: "NEXT'S ERA • Member Count",
        }),
      ],
    });
  },
};
