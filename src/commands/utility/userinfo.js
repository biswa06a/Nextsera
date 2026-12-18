import { SlashCommandBuilder } from 'discord.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';

export default {
  data: new SlashCommandBuilder()
    .setName('userinfo')
    .setDescription('Show information about a member')
    .addUserOption((o) => o.setName('user').setDescription('Member to inspect (default: you)'))
    .setDMPermission(false),
  category: 'utility',

  async execute(interaction) {
    const user = interaction.options.getUser('user') ?? interaction.user;
    const member = await interaction.guild.members.fetch(user.id).catch(() => null);

    const roles = member
      ? [...member.roles.cache.values()]
          .filter((r) => r.id !== interaction.guild.id)
          .sort((a, b) => b.position - a.position)
          .map((r) => `<@&${r.id}>`)
      : [];

    const fields = [
      { name: 'Username', value: `${user.username}`, inline: true },
      { name: 'Display name', value: member?.displayName ?? user.globalName ?? user.username, inline: true },
      { name: 'ID', value: `\`${user.id}\``, inline: true },
      { name: 'Account created', value: `<t:${Math.floor(user.createdTimestamp / 1000)}:R>`, inline: true },
    ];
    if (member?.joinedTimestamp) {
      fields.push({ name: 'Joined server', value: `<t:${Math.floor(member.joinedTimestamp / 1000)}:R>`, inline: true });
    }
    if (member?.premiumSinceTimestamp) {
      fields.push({ name: 'Boosting since', value: `<t:${Math.floor(member.premiumSinceTimestamp / 1000)}:R>`, inline: true });
    }
    fields.push({
      name: `Roles (${roles.length})`,
      value: roles.length ? roles.slice(0, 30).join(' ').slice(0, 1024) : 'None',
      inline: false,
    });

    return interaction.reply({
      embeds: [
        brandEmbed({
          title: `👤 ${user.tag}`,
          color: member?.displayHexColor && member.displayHexColor !== '#000000' ? member.displayHexColor : BRAND.color,
          thumbnail: user.displayAvatarURL({ size: 256 }),
          fields,
          footer: "NEXT'S ERA • User Info",
        }),
      ],
    });
  },
};
