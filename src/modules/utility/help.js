import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { brandEmbed, BRAND } from '../../core/embeds.js';
import { truncate } from '../../core/utils.js';

export const CATEGORY_META = {
  moderation: { label: 'Moderation', emoji: '🛡️', color: BRAND.danger },
  automod: { label: 'AutoMod', emoji: '🤖', color: BRAND.accent },
  welcome: { label: 'Welcome & Verification', emoji: '👋', color: BRAND.success },
  roles: { label: 'Role Management', emoji: '🎭', color: BRAND.color },
  channels: { label: 'Channel Management', emoji: '📁', color: BRAND.accent },
  giveaways: { label: 'Giveaways', emoji: '🎉', color: BRAND.color },
  tickets: { label: 'Tickets', emoji: '🎫', color: BRAND.warning },
  utility: { label: 'Utility', emoji: '🧰', color: BRAND.neutral },
};

function subcommandLines(command) {
  const json = command.data.toJSON();
  const lines = [];
  const options = json.options ?? [];
  const subs = options.filter((o) => o.type === 1);
  const groups = options.filter((o) => o.type === 2);
  if (subs.length) {
    for (const s of subs) lines.push(`\`/${json.name} ${s.name}\` — ${s.description}`);
  }
  for (const g of groups) {
    for (const s of g.options ?? []) {
      if (s.type === 1) lines.push(`\`/${json.name} ${g.name} ${s.name}\` — ${s.description}`);
    }
  }
  return lines;
}

/** Build the array of help pages from the loaded command collection. */
export function buildHelpPages(commands) {
  const grouped = new Map();
  for (const command of commands.values()) {
    const category = command.category || 'utility';
    if (!grouped.has(category)) grouped.set(category, []);
    grouped.get(category).push(command);
  }

  const order = ['moderation', 'automod', 'welcome', 'roles', 'channels', 'giveaways', 'tickets', 'utility'];
  const categories = [...grouped.keys()].sort((a, b) => {
    const ai = order.indexOf(a);
    const bi = order.indexOf(b);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });

  const pages = [];
  for (const category of categories) {
    const meta = CATEGORY_META[category] ?? { label: category, emoji: '📌', color: BRAND.neutral };
    const list = grouped.get(category).sort((a, b) => a.data.name.localeCompare(b.data.name));
    const lines = [];
    for (const command of list) {
      const subs = subcommandLines(command);
      if (subs.length) {
        lines.push(`**/${command.data.name}** — ${command.data.description}`);
        for (const s of subs) lines.push(`  ${s}`);
      } else {
        lines.push(`**/${command.data.name}** — ${command.data.description}`);
      }
    }
    pages.push({
      category,
      title: `${meta.emoji} ${meta.label}`,
      color: meta.color,
      description: truncate(lines.join('\n'), 4096),
    });
  }

  if (!pages.length) {
    pages.push({
      category: 'utility',
      title: '🧰 Utility',
      color: BRAND.neutral,
      description: 'No commands are currently loaded.',
    });
  }
  return pages;
}

export function buildHelpPayload(pages, index) {
  const safeIndex = ((index % pages.length) + pages.length) % pages.length;
  const page = pages[safeIndex];

  const embed = brandEmbed({
    title: page.title,
    description: page.description,
    color: page.color,
    footer: `NEXT'S ERA • Help • Page ${safeIndex + 1}/${pages.length}`,
  });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`help:page:${safeIndex - 1}`)
      .setEmoji('◀️')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(pages.length <= 1),
    new ButtonBuilder()
      .setCustomId(`help:page:${safeIndex}`)
      .setLabel(`${safeIndex + 1} / ${pages.length}`)
      .setStyle(ButtonStyle.Primary)
      .setDisabled(true),
    new ButtonBuilder()
      .setCustomId(`help:page:${safeIndex + 1}`)
      .setEmoji('▶️')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(pages.length <= 1),
  );

  return { embeds: [embed], components: [row], ephemeral: true };
}
