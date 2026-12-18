import { Router } from 'express';
import { prisma, getSettings } from '../../core/db.js';
import { lockdownGuild, liftLockdown } from '../../modules/moderation/lockdownService.js';
import { asyncHandler, requireAuth, requireGuildAccess } from '../middleware.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/:guildId/channels',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const client = req.app.locals.client;
    const guild = client?.guilds?.cache?.get(req.guildId) ?? null;
    const settings = await getSettings(req.guildId);

    const channels = guild
      ? [...guild.channels.cache.values()]
          .sort((a, b) => (a.rawPosition ?? 0) - (b.rawPosition ?? 0))
          .map((c) => ({
            id: c.id,
            name: c.name,
            type: c.type,
            parentId: c.parentId ?? null,
            position: c.rawPosition ?? 0,
            locked: settings.lockdownChannels?.includes?.(c.id) ?? false,
          }))
      : [];

    res.json({
      channels,
      lockdown: Boolean(settings.lockdown),
      lockdownStartedAt: settings.lockdownStartedAt,
      lockdownChannels: settings.lockdownChannels ?? [],
    });
  }),
);

router.post(
  '/:guildId/channels/lockdown',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const client = req.app.locals.client;
    const guild = client?.guilds?.cache?.get(req.guildId);
    if (!guild) return res.status(400).json({ error: 'The bot is not connected to that server right now.' });

    const settings = await getSettings(req.guildId);
    if (settings.lockdown) return res.status(400).json({ error: 'Server is already in lockdown.' });

    const result = await lockdownGuild(guild, { reason: 'Lockdown triggered from dashboard', actor: req.dashboardUser.discordId });
    res.json({ ok: true, lockedChannels: result?.changed?.length ?? 0 });
  }),
);

router.post(
  '/:guildId/channels/unlockdown',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const client = req.app.locals.client;
    const guild = client?.guilds?.cache?.get(req.guildId);
    if (!guild) return res.status(400).json({ error: 'The bot is not connected to that server right now.' });

    const settings = await getSettings(req.guildId);
    if (!settings.lockdown) return res.status(400).json({ error: 'Server is not in lockdown.' });

    const result = await liftLockdown(guild, { reason: 'Lockdown lifted from dashboard', actor: req.dashboardUser.discordId });
    res.json({ ok: true, unlockedChannels: result?.restored ?? 0 });
  }),
);

export default router;
