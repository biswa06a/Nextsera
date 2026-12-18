import { SlashCommandBuilder, PermissionFlagsBits, ChannelType } from 'discord.js';
import { getSettings, updateSettings } from '../../core/db.js';
import { brandEmbed, successEmbed, BRAND } from '../../core/embeds.js';
import { validateAutomodPatch, normalizeAutomod } from '../../modules/automod/config.js';
import { deny } from '../../modules/moderation/commandHelpers.js';
import { formatDuration } from '../../core/utils.js';

const RULE_CHOICES = [
  { name: 'Anti-spam', value: 'antiSpam' },
  { name: 'Duplicate messages', value: 'duplicateMessages' },
  { name: 'Mention limit', value: 'mentions' },
  { name: 'Invite links', value: 'invites' },
  { name: 'Bad words', value: 'badWords' },
  { name: 'Raid detection', value: 'raid' },
  { name: 'New accounts', value: 'newAccounts' },
];

const ACTION_CHOICES = [
  { name: 'Delete message', value: 'delete' },
  { name: 'Delete + warn', value: 'warn' },
  { name: 'Delete + timeout', value: 'timeout' },
];

/** Deep-merge a patch over a base object (arrays replace). */
function mergeDeep(base, patch) {
  if (Array.isArray(patch)) return patch;
  if (patch && typeof patch === 'object') {
    const out = { ...(base && typeof base === 'object' ? base : {}) };
    for (const [key, val] of Object.entries(patch)) {
      if (val === undefined) continue;
      if (val && typeof val === 'object' && !Array.isArray(val)) out[key] = mergeDeep(out[key], val);
      else out[key] = val;
    }
    return out;
  }
  return patch;
}

/** Apply a partial AutoMod config patch to the guild settings. */
async function applyPatch(guildId, patch) {
  const { errors, value } = validateAutomodPatch(patch);
  if (errors.length) return { errors };
  const current = await getSettings(guildId);
  const merged = normalizeAutomod(mergeDeep(current.automod, value));
  const updated = await updateSettings(guildId, { automod: merged });
  return { automod: updated.automod };
}

export default {
  data: new SlashCommandBuilder()
    .setName('automod')
    .setDescription('Configure AutoMod: rules, bad words, allowed domains, exemptions and escalation')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false)
    .addSubcommand((sub) => sub.setName('status').setDescription('Show the current AutoMod configuration'))
    .addSubcommand((sub) =>
      sub
        .setName('toggle')
        .setDescription('Enable or disable AutoMod for this server')
        .addBooleanOption((o) => o.setName('enabled').setDescription('Enable AutoMod').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('rule')
        .setDescription('Enable/disable a rule or change its action')
        .addStringOption((o) => o.setName('name').setDescription('Rule').setRequired(true).addChoices(...RULE_CHOICES))
        .addBooleanOption((o) => o.setName('enabled').setDescription('Enable or disable this rule'))
        .addStringOption((o) => o.setName('action').setDescription('Action when triggered').addChoices(...ACTION_CHOICES))
        .addIntegerOption((o) => o.setName('threshold').setDescription('Rule-specific limit (messages, mentions, joins, days, duplicates)')),
    )
    .addSubcommandGroup((group) =>
      group
        .setName('badwords')
        .setDescription('Manage the bad-word filter')
        .addSubcommand((sub) =>
          sub
            .setName('add')
            .setDescription('Add a word to the filter')
            .addStringOption((o) => o.setName('word').setDescription('Word or phrase').setRequired(true).setMaxLength(64)),
        )
        .addSubcommand((sub) =>
          sub
            .setName('remove')
            .setDescription('Remove a word from the filter')
            .addStringOption((o) => o.setName('word').setDescription('Word or phrase').setRequired(true).setMaxLength(64)),
        )
        .addSubcommand((sub) => sub.setName('list').setDescription('List filtered words')),
    )
    .addSubcommandGroup((group) =>
      group
        .setName('domains')
        .setDescription('Manage domains allowed through the invite filter')
        .addSubcommand((sub) =>
          sub
            .setName('add')
            .setDescription('Allow invites from a domain')
            .addStringOption((o) => o.setName('domain').setDescription('e.g. discord.gg').setRequired(true).setMaxLength(128)),
        )
        .addSubcommand((sub) =>
          sub
            .setName('remove')
            .setDescription('Remove an allowed domain')
            .addStringOption((o) => o.setName('domain').setDescription('Domain to remove').setRequired(true).setMaxLength(128)),
        )
        .addSubcommand((sub) => sub.setName('list').setDescription('List allowed domains')),
    )
    .addSubcommandGroup((group) =>
      group
        .setName('exempt')
        .setDescription('Exempt roles or channels from AutoMod')
        .addSubcommand((sub) =>
          sub
            .setName('add')
            .setDescription('Exempt a role or channel')
            .addRoleOption((o) => o.setName('role').setDescription('Role to exempt'))
            .addChannelOption((o) => o.setName('channel').setDescription('Channel to exempt').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)),
        )
        .addSubcommand((sub) =>
          sub
            .setName('remove')
            .setDescription('Remove an exemption')
            .addRoleOption((o) => o.setName('role').setDescription('Role to un-exempt'))
            .addChannelOption((o) => o.setName('channel').setDescription('Channel to un-exempt').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('escalation')
        .setDescription('Configure offense escalation (warn then timeout)')
        .addIntegerOption((o) => o.setName('warn_after').setDescription('Offenses before a warning (1-20)').setMinValue(1).setMaxValue(20))
        .addIntegerOption((o) => o.setName('timeout_after').setDescription('Offenses before a timeout (2-50)').setMinValue(2).setMaxValue(50))
        .addIntegerOption((o) => o.setName('timeout_seconds').setDescription('Timeout length in seconds').setMinValue(30).setMaxValue(2419200))
        .addIntegerOption((o) => o.setName('window_minutes').setDescription('Window for counting offenses in minutes').setMinValue(1).setMaxValue(1440)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('logchannel')
        .setDescription('Set the channel AutoMod events are logged to')
        .addChannelOption((o) => o.setName('channel').setDescription('Log channel (omit to clear)').addChannelTypes(ChannelType.GuildText)),
    ),
  category: 'automod',

  async execute(interaction) {
    if (!interaction.member.permissions.has(PermissionFlagsBits.ManageGuild)) {
      return deny(interaction, 'Permission denied', 'You need the **Manage Server** permission to configure AutoMod.');
    }

    const guildId = interaction.guild.id;
    const group = interaction.options.getSubcommandGroup(false);
    const sub = interaction.options.getSubcommand();
    const settings = await getSettings(guildId);

    // ── status ────────────────────────────────────────────────────────────────
    if (!group && sub === 'status') {
      const a = settings.automod;
      const on = (v) => (v ? '✅' : '⬜');
      const lines = [
        `${on(a.enabled)} **AutoMod** — ${a.enabled ? 'enabled' : 'disabled'}`,
        `${on(a.antiSpam.enabled)} **Anti-spam** — ${a.antiSpam.maxMessages} msgs / ${a.antiSpam.windowSeconds}s → ${a.antiSpam.action}`,
        `${on(a.duplicateMessages.enabled)} **Duplicates** — ${a.duplicateMessages.threshold}× in ${a.duplicateMessages.windowSeconds}s → ${a.duplicateMessages.action}`,
        `${on(a.mentions.enabled)} **Mentions** — max ${a.mentions.maxMentions} → ${a.mentions.action}`,
        `${on(a.invites.enabled)} **Invites** — ${a.invites.action}`,
        `${on(a.badWords.enabled)} **Bad words** — ${a.badWords.words.length} word(s) → ${a.badWords.action}`,
        `${on(a.raid.enabled)} **Raid detection** — ${a.raid.joinsPerMinute} joins/min → ${a.raid.action}`,
        `${on(a.newAccounts.enabled)} **New accounts** — min ${a.newAccounts.minAgeDays}d → ${a.newAccounts.action}`,
        `\n**Escalation** — warn after ${a.escalation.warnAfter}, timeout after ${a.escalation.timeoutAfter} (${formatDuration(a.escalation.timeoutSeconds)}) within ${a.escalation.windowMinutes}m`,
        `**Exempt roles** — ${a.exemptRoleIds.length ? a.exemptRoleIds.map((id) => `<@&${id}>`).join(', ') : 'none'}`,
        `**Exempt channels** — ${a.exemptChannelIds.length ? a.exemptChannelIds.map((id) => `<#${id}>`).join(', ') : 'none'}`,
        `**Allowed domains** — ${a.allowedDomains.length ? a.allowedDomains.join(', ') : 'none'}`,
      ];
      return interaction.reply({
        embeds: [brandEmbed({ title: '🤖 AutoMod Configuration', description: lines.join('\n'), color: BRAND.accent, footer: "NEXT'S ERA • AutoMod" })],
        ephemeral: true,
      });
    }

    // ── toggle ────────────────────────────────────────────────────────────────
    if (!group && sub === 'toggle') {
      const enabled = interaction.options.getBoolean('enabled');
      const res = await applyPatch(guildId, { enabled });
      if (res.errors) return deny(interaction, 'Invalid configuration', res.errors.join('\n'));
      return interaction.reply({
        embeds: [successEmbed('AutoMod updated', `AutoMod is now **${res.automod.enabled ? 'enabled' : 'disabled'}**.`)],
        ephemeral: true,
      });
    }

    // ── rule ──────────────────────────────────────────────────────────────────
    if (!group && sub === 'rule') {
      const name = interaction.options.getString('name');
      const enabled = interaction.options.getBoolean('enabled');
      const action = interaction.options.getString('action');
      const threshold = interaction.options.getInteger('threshold');

      const section = { ...(settings.automod[name] ?? {}) };
      if (enabled !== null) section.enabled = enabled;
      if (action) section.action = action;

      if (threshold !== null) {
        const field = {
          antiSpam: 'maxMessages',
          duplicateMessages: 'threshold',
          mentions: 'maxMentions',
          raid: 'joinsPerMinute',
          newAccounts: 'minAgeDays',
        }[name];
        if (!field) {
          return deny(interaction, 'No threshold for this rule', 'The **invites** and **bad words** rules do not have a numeric threshold.');
        }
        section[field] = threshold;
      }

      if (enabled === null && !action && threshold === null) {
        return deny(interaction, 'Nothing to change', 'Provide at least one of `enabled`, `action`, or `threshold`.');
      }

      const res = await applyPatch(guildId, { [name]: section });
      if (res.errors) return deny(interaction, 'Invalid configuration', res.errors.join('\n'));
      return interaction.reply({
        embeds: [successEmbed('Rule updated', `The **${RULE_CHOICES.find((r) => r.value === name)?.name ?? name}** rule was updated.`)],
        ephemeral: true,
      });
    }

    // ── badwords ──────────────────────────────────────────────────────────────
    if (group === 'badwords') {
      const words = [...settings.automod.badWords.words];
      if (sub === 'list') {
        return interaction.reply({
          embeds: [
            brandEmbed({
              title: '🚫 Filtered Words',
              description: words.length ? words.map((w) => `\`${w}\``).join(', ') : 'No words configured.',
              color: BRAND.accent,
              footer: "NEXT'S ERA • AutoMod",
            }),
          ],
          ephemeral: true,
        });
      }
      const word = interaction.options.getString('word').trim().toLowerCase();
      let next;
      if (sub === 'add') {
        if (words.includes(word)) return deny(interaction, 'Already present', `\`${word}\` is already filtered.`);
        next = [...words, word];
      } else {
        if (!words.includes(word)) return deny(interaction, 'Not found', `\`${word}\` is not in the filter.`);
        next = words.filter((w) => w !== word);
      }
      const res = await applyPatch(guildId, { badWords: { words: next } });
      if (res.errors) return deny(interaction, 'Invalid configuration', res.errors.join('\n'));
      return interaction.reply({
        embeds: [successEmbed('Filter updated', `\`${word}\` was ${sub === 'add' ? 'added to' : 'removed from'} the bad-word filter.`)],
        ephemeral: true,
      });
    }

    // ── domains ───────────────────────────────────────────────────────────────
    if (group === 'domains') {
      const domains = [...settings.automod.allowedDomains];
      if (sub === 'list') {
        return interaction.reply({
          embeds: [
            brandEmbed({
              title: '🌐 Allowed Domains',
              description: domains.length ? domains.join(', ') : 'No domains allow-listed.',
              color: BRAND.accent,
              footer: "NEXT'S ERA • AutoMod",
            }),
          ],
          ephemeral: true,
        });
      }
      const domain = interaction.options.getString('domain').trim().toLowerCase().replace(/^www\./, '');
      let next;
      if (sub === 'add') {
        if (domains.includes(domain)) return deny(interaction, 'Already allowed', `\`${domain}\` is already allowed.`);
        next = [...domains, domain];
      } else {
        if (!domains.includes(domain)) return deny(interaction, 'Not found', `\`${domain}\` is not in the allow-list.`);
        next = domains.filter((d) => d !== domain);
      }
      const res = await applyPatch(guildId, { allowedDomains: next });
      if (res.errors) return deny(interaction, 'Invalid configuration', res.errors.join('\n'));
      return interaction.reply({
        embeds: [successEmbed('Domains updated', `\`${domain}\` was ${sub === 'add' ? 'allowed' : 'removed from the allow-list'}.`)],
        ephemeral: true,
      });
    }

    // ── exempt ────────────────────────────────────────────────────────────────
    if (group === 'exempt') {
      const role = interaction.options.getRole('role');
      const channel = interaction.options.getChannel('channel');
      if (!role && !channel) {
        return deny(interaction, 'Nothing selected', 'Provide either a `role` or a `channel` to exempt.');
      }
      const patch = {};
      if (role) {
        const set = new Set(settings.automod.exemptRoleIds);
        if (sub === 'add') set.add(role.id);
        else set.delete(role.id);
        patch.exemptRoleIds = [...set];
      }
      if (channel) {
        const set = new Set(settings.automod.exemptChannelIds);
        if (sub === 'add') set.add(channel.id);
        else set.delete(channel.id);
        patch.exemptChannelIds = [...set];
      }
      const res = await applyPatch(guildId, patch);
      if (res.errors) return deny(interaction, 'Invalid configuration', res.errors.join('\n'));
      const target = role ? `<@&${role.id}>` : `<#${channel.id}>`;
      return interaction.reply({
        embeds: [successEmbed('Exemptions updated', `${target} is ${sub === 'add' ? 'now exempt from' : 'no longer exempt from'} AutoMod.`)],
        ephemeral: true,
      });
    }

    // ── escalation ────────────────────────────────────────────────────────────
    if (!group && sub === 'escalation') {
      const patch = {};
      const map = {
        warn_after: 'warnAfter',
        timeout_after: 'timeoutAfter',
        timeout_seconds: 'timeoutSeconds',
        window_minutes: 'windowMinutes',
      };
      for (const [option, field] of Object.entries(map)) {
        const value = interaction.options.getInteger(option);
        if (value !== null) patch[field] = value;
      }
      if (!Object.keys(patch).length) {
        return deny(interaction, 'Nothing to change', 'Provide at least one escalation value.');
      }
      const res = await applyPatch(guildId, { escalation: patch });
      if (res.errors) return deny(interaction, 'Invalid configuration', res.errors.join('\n'));
      const e = res.automod.escalation;
      return interaction.reply({
        embeds: [
          successEmbed(
            'Escalation updated',
            `Warn after **${e.warnAfter}** offense(s), timeout after **${e.timeoutAfter}** offense(s) for **${formatDuration(e.timeoutSeconds)}**, within a **${e.windowMinutes}** minute window.`,
          ),
        ],
        ephemeral: true,
      });
    }

    // ── logchannel ────────────────────────────────────────────────────────────
    if (!group && sub === 'logchannel') {
      const channel = interaction.options.getChannel('channel');
      const res = await applyPatch(guildId, { logChannelId: channel?.id ?? null });
      if (res.errors) return deny(interaction, 'Invalid configuration', res.errors.join('\n'));
      return interaction.reply({
        embeds: [
          successEmbed('Log channel updated', channel ? `AutoMod events will be logged to <#${channel.id}>.` : 'AutoMod log channel cleared.'),
        ],
        ephemeral: true,
      });
    }

    return deny(interaction, 'Unknown subcommand', 'That AutoMod subcommand is not recognised.');
  },
};
