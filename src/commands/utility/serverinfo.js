import { SlashCommandBuilder, ChannelType } from 'discord.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';

export default {
  data: new SlashCommandBuilder().setName('serverinfo').setDescription('Show information about this server').setDMPermission(false),
  category: 'utility',

  async execute(interaction) {
    const { guild } = interaction;
    const owner = await guild.fetchOwner().catch(() => null);
    const channels = guild.channels.cache;
    const text = channels.filter((c) => c.type === ChannelType.GuildText).size;
    const voice = channels.filter((c) => c.type === ChannelType.GuildVoice).size;
    const categories = channels.filter((c) => c.type === ChannelType.GuildCategory).size;
    const roles = guild.roles.cache.size - 1;

    const embed = brandEmbed({
      title: guild.name,
      color: BRAND.color,
      thumbnail: guild.iconURL({ size: 256 }),
      fields: [
        { name: 'Owner', value: owner ? `<@${owner.id}>` : 'Unknown', inline: true },
        { name: 'Members', value: `${guild.memberCount}`, inline: true },
        { name: 'Created', value: `<t:${Math.floor(guild.createdTimestamp / 1000)}:R>`, inline: true },
        { name: 'Channels', value: `💬 ${text} text • 🔊 ${voice} voice • 📁 ${categories} categories`, inline: false },
        { name: 'Roles', value: `${roles}`, inline: true },
        { name: 'Boost level', value: `Tier ${guild.premiumTier} (${guild.premiumSubscriptionCount ?? 0} boosts)`, inline: true },
        { name: 'Verification level', value: String(guild.verificationLevel), inline: true },
        { name: 'Server ID', value: `\`${guild.id}\``, inline: false },
      ],
      footer: "NEXT'S ERA • Server Info",
    });

    if (guild.bannerURL()) embed.setImage(guild.bannerURL({ size: 1024 }));
    return interaction.reply({ embeds: [embed] });
  },
};
