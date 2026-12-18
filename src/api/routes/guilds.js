import { Router } from 'express';
import { z } from 'zod';
import { prisma, getSettings, updateSettings } from '../../core/db.js';
import { asyncHandler, requireAuth, requireGuildAccess } from '../middleware.js';
import { formatDuration } from '../../core/utils.js';

const router = Router();
router.use(requireAuth);

const settingsPatchSchema = z.object({
  modules: z.record(z.boolean()).optional(),
  logChannels: z.record(z.string().nullable()).optional(),
  warningThresholds: z
    .array(
      z.object({
        count: z.number().int().min(1).max(100),
        action: z.enum(['timeout', 'kick', 'ban', 'notify']),
        durationSeconds: z.number().int().min(0).max(60 * 24 * 3600).optional(),
      }),
    )
    .optional(),
  protectedRoleIds: z.array(z.string()).optional(),
  moderatorRoleIds: z.array(z.string()).optional(),
  timezone: z.string().max(64).optional(),
  locale: z.string().max(16).optional(),
});

function botGuild(client, guildId) {
  return client?.guilds?.cache?.get(guildId) ?? null;
}

/** List guilds the user can manage where the bot is present. */
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const client = req.app.locals.client;
    const botGuildIds = new Set((client?.guilds?.cache ?? new Map()).keys());
    const rows = await prisma.guild.findMany({
      where: botGuildIds.size ? { id: { in: [...botGuildIds] } } : {},
      select: { id: true, name: true, icon: true, memberCount: true, botJoinedAt: true },
      orderBy: { name: 'asc' },
    });
    res.json({ guilds: rows });
  }),
);

/** Overview stats for a guild. */
router.get(
  '/:guildId/overview',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const guildId = req.guildId;
    const client = req.app.locals.client;
    const guild = botGuild(client, guildId);

    const [settings, caseCount, activeWarnings, activeGiveaways, totalGiveaways, openTickets, totalTickets, recentLogs, roleMenus] = await Promise.all([
      getSettings(guildId),
      prisma.moderationCase.count({ where: { guildId } }),
      prisma.warning.count({ where: { guildId, active: true } }),
      prisma.giveaway.count({ where: { guildId, status: 'active' } }),
      prisma.giveaway.count({ where: { guildId } }),
      prisma.ticket.count({ where: { guildId, status: { in: ['open', 'claimed'] } } }),
      prisma.ticket.count({ where: { guildId } }),
      prisma.logEvent.findMany({ where: { guildId }, orderBy: { createdAt: 'desc' }, take: 10 }),
      prisma.roleConfiguration.count({ where: { guildId, active: true } }),
    ]);

    const recentCases = await prisma.moderationCase.findMany({
      where: { guildId },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });

    res.json({
      guild: {
        id: guildId,
        name: guild?.name ?? req.guildRow?.name ?? 'Unknown Server',
        icon: guild?.iconURL?.({ size: 128 }) ?? null,
        memberCount: guild?.memberCount ?? req.guildRow?.memberCount ?? 0,
        ownerId: guild?.ownerId ?? req.guildRow?.ownerId ?? null,
      },
      bot: {
        online: Boolean(guild),
        ping: client?.ws?.ping ?? null,
        uptimeSeconds: Math.floor(process.uptime()),
        uptime: formatDuration(Math.floor(process.uptime())),
        guildCount: client?.guilds?.cache?.size ?? 0,
      },
      stats: {
        moderationCases: caseCount,
        activeWarnings,
        activeGiveaways,
        totalGiveaways,
        openTickets,
        totalTickets,
        roleMenus,
        lockdown: Boolean(settings.lockdown),
      },
      modules: settings.modules,
      recentCases,
      recentLogs,
    });
  }),
);

/** Full settings for the settings page. */
router.get(
  '/:guildId/settings',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const settings = await getSettings(req.guildId);
    res.json({ settings });
  }),
);

/** Patch settings (modules, log channels, thresholds, protected roles…). */
router.patch(
  '/:guildId/settings',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const parsed = settingsPatchSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid settings payload', details: parsed.error.flatten() });
    }
    const patch = parsed.data;
    const current = await getSettings(req.guildId);

    const data = {};
    if (patch.modules) data.modules = { ...current.modules, ...patch.modules };
    if (patch.logChannels) {
      const merged = { ...(current.logChannels ?? {}) };
      for (const [key, value] of Object.entries(patch.logChannels)) {
        if (value === null || value === '') delete merged[key];
        else merged[key] = value;
      }
      data.logChannels = merged;
    }
    if (patch.warningThresholds) data.warningThresholds = patch.warningThresholds;
    if (patch.protectedRoleIds) data.protectedRoleIds = patch.protectedRoleIds;
    if (patch.moderatorRoleIds) data.moderatorRoleIds = patch.moderatorRoleIds;
    if (patch.timezone !== undefined) data.timezone = patch.timezone;
    if (patch.locale !== undefined) data.locale = patch.locale;

    if (!Object.keys(data).length) {
      return res.status(400).json({ error: 'No valid fields to update' });
    }

    const updated = await updateSettings(req.guildId, data);
    return res.json({ settings: updated });
  }),
);

/** Roles + channels for dropdowns across the dashboard. */
router.get(
  '/:guildId/meta',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const client = req.app.locals.client;
    const guild = botGuild(client, req.guildId);
    const roles = guild
      ? [...guild.roles.cache.values()]
          .filter((r) => r.id !== guild.id)
          .sort((a, b) => b.position - a.position)
          .map((r) => ({ id: r.id, name: r.name, color: r.hexColor, position: r.position, managed: r.managed }))
      : [];
    const channels = guild
      ? [...guild.channels.cache.values()]
          .filter((c) => c.isTextBased?.() || c.type === 4)
          .sort((a, b) => (a.rawPosition ?? 0) - (b.rawPosition ?? 0))
          .map((c) => ({ id: c.id, name: c.name, type: c.type, parentId: c.parentId ?? null }))
      : [];
    const categories = channels.filter((c) => c.type === 4);
    res.json({ roles, channels: channels.filter((c) => c.type !== 4), categories });
  }),
);

/** Bot-level diagnostics for the Bot Settings page. */
router.get(
  '/:guildId/bot',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const client = req.app.locals.client;
    const guild = botGuild(client, req.guildId);
    const me = guild?.members?.me;
    res.json({
      bot: {
        id: client?.user?.id ?? null,
        username: client?.user?.username ?? null,
        avatar: client?.user?.displayAvatarURL?.({ size: 128 }) ?? null,
        ping: client?.ws?.ping ?? null,
        uptimeSeconds: Math.floor(process.uptime()),
        guildCount: client?.guilds?.cache?.size ?? 0,
        commandCount: client?.commands?.size ?? 0,
        nodeVersion: process.version,
        memoryMb: Number((process.memoryUsage().rss / 1024 / 1024).toFixed(1)),
        scheduler: client?.schedulerStatus?.() ?? { running: false },
      },
      guild: guild
        ? {
            id: guild.id,
            name: guild.name,
            memberCount: guild.memberCount,
            botPermissions: me?.permissions?.toArray?.() ?? [],
            botHighestRole: me?.roles?.highest?.name ?? null,
          }
        : null,
    });
  }),
);

export default router;
