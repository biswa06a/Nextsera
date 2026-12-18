import { SlashCommandBuilder } from 'discord.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';

export default {
  data: new SlashCommandBuilder()
    .setName('avatar')
    .setDescription('Show a member\'s avatar')
    .addUserOption((o) => o.setName('user').setDescription('Member whose avatar to show (default: you)'))
    .addBooleanOption((o) => o.setName('server').setDescription('Show the server-specific avatar if set'))
    .setDMPermission(false),
  category: 'utility',

  async execute(interaction) {
    const user = interaction.options.getUser('user') ?? interaction.user;
    const wantServer = interaction.options.getBoolean('server') ?? false;

    let member = null;
    if (wantServer) member = await interaction.guild.members.fetch(user.id).catch(() => null);

    const serverAvatar = member?.avatarURL({ size: 1024 });
    const url = serverAvatar ?? user.displayAvatarURL({ size: 1024 });

    return interaction.reply({
      embeds: [
        brandEmbed({
          title: `${user.username}'s avatar`,
          color: BRAND.color,
          image: url,
          description: `[Download](${url})${serverAvatar ? ' • Server avatar' : ''}`,
          footer: "NEXT'S ERA • Avatar",
        }),
      ],
    });
  },
};
