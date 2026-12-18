import { SlashCommandBuilder } from 'discord.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { buildHelpPages, buildHelpPayload, CATEGORY_META } from '../../modules/utility/help.js';

export default {
  data: new SlashCommandBuilder()
    .setName('help')
    .setDescription('Browse every command or get details on a specific one')
    .addStringOption((o) => o.setName('command').setDescription('Show details for a specific command').setAutocomplete(true))
    .setDMPermission(false),
  category: 'utility',

  async autocomplete(interaction) {
    const focused = interaction.options.getFocused().toLowerCase();
    const matches = [...interaction.client.commands.values()]
      .filter((c) => c.data.name.includes(focused))
      .slice(0, 25)
      .map((c) => ({ name: `/${c.data.name} — ${c.data.description}`.slice(0, 100), value: c.data.name }));
    return interaction.respond(matches);
  },

  async execute(interaction) {
    const name = interaction.options.getString('command');
    if (name) {
      const command = interaction.client.commands.get(name.toLowerCase());
      if (!command) {
        return interaction.reply({ embeds: [brandEmbed({ title: 'Command not found', description: `No command named \`${name}\`.`, color: BRAND.danger })], ephemeral: true });
      }
      const json = command.data.toJSON();
      const meta = CATEGORY_META[command.category] ?? { label: command.category, emoji: '📌', color: BRAND.neutral };
      const fields = [];

      const subs = (json.options ?? []).filter((o) => o.type === 1);
      const groups = (json.options ?? []).filter((o) => o.type === 2);
      const subLines = [];
      for (const s of subs) subLines.push(`\`/${json.name} ${s.name}\` — ${s.description}`);
      for (const g of groups) {
        for (const s of g.options ?? []) {
          if (s.type === 1) subLines.push(`\`/${json.name} ${g.name} ${s.name}\` — ${s.description}`);
        }
      }
      if (subLines.length) fields.push({ name: 'Subcommands', value: subLines.join('\n').slice(0, 1024) });

      const plainOptions = (json.options ?? []).filter((o) => o.type !== 1 && o.type !== 2);
      if (plainOptions.length) {
        fields.push({
          name: 'Options',
          value: plainOptions.map((o) => `\`${o.name}\` — ${o.description}${o.required ? ' *(required)*' : ''}`).join('\n').slice(0, 1024),
        });
      }

      return interaction.reply({
        embeds: [
          brandEmbed({
            title: `/${json.name}`,
            description: json.description,
            color: meta.color,
            fields,
            footer: `Category: ${meta.label}`,
          }),
        ],
        ephemeral: true,
      });
    }

    const pages = buildHelpPages(interaction.client.commands);
    return interaction.reply(buildHelpPayload(pages, 0));
  },
};
