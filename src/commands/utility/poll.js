import { SlashCommandBuilder, PermissionFlagsBits } from 'discord.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { deny } from '../../modules/moderation/commandHelpers.js';

const NUMBER_EMOJIS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];

export default {
  data: new SlashCommandBuilder()
    .setName('poll')
    .setDescription('Create a quick reaction poll')
    .addStringOption((o) => o.setName('question').setDescription('The poll question').setRequired(true).setMaxLength(256))
    .addStringOption((o) => o.setName('options').setDescription('Options separated by "|" (leave empty for yes/no)').setMaxLength(1000))
    .addBooleanOption((o) => o.setName('multiple').setDescription('Allow multiple votes (default false)'))
    .setDefaultMemberPermissions(PermissionFlagsBits.SendMessages)
    .setDMPermission(false),
  category: 'utility',

  async execute(interaction) {
    const question = interaction.options.getString('question');
    const rawOptions = interaction.options.getString('options');
    const multiple = interaction.options.getBoolean('multiple') ?? false;

    let options;
    if (rawOptions) {
      options = rawOptions
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);
      if (options.length < 2) {
        return deny(interaction, 'Not enough options', 'Provide at least two options separated by `|`.');
      }
      if (options.length > 10) {
        return deny(interaction, 'Too many options', 'Polls support at most 10 options.');
      }
    } else {
      options = ['Yes', 'No'];
    }

    const lines = options.map((opt, i) => `${NUMBER_EMOJIS[i]} ${opt}`);
    const embed = brandEmbed({
      title: `📊 ${question}`,
      description: lines.join('\n\n'),
      color: BRAND.color,
      footer: `Poll by ${interaction.user.tag}${multiple ? ' • Multiple votes allowed' : ''}`,
    });

    await interaction.reply({ embeds: [embed] });
    const message = await interaction.fetchReply();
    for (let i = 0; i < options.length; i += 1) {
      await message.react(NUMBER_EMOJIS[i]).catch(() => {});
    }
  },
};
