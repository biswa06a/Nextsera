import { Router } from 'express';
import { prisma } from '../../core/db.js';
import { endGiveaway, rerollGiveaway } from '../../modules/giveaways/service.js';
import { asyncHandler, requireAuth, requireGuildAccess } from '../middleware.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/:guildId/giveaways',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const status = req.query.status;
    const where = { guildId: req.guildId };
    if (status && ['active', 'ended', 'cancelled'].includes(String(status))) where.status = String(status);

    const giveaways = await prisma.giveaway.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { _count: { select: { entries: true } } },
    });
    res.json({
      giveaways: giveaways.map((g) => ({
        id: g.id,
        channelId: g.channelId,
        messageId: g.messageId,
        prize: g.prize,
        description: g.description,
        winnerCount: g.winnerCount,
        requiredRoleIds: g.requiredRoleIds,
        excludedRoleIds: g.excludedRoleIds,
        hostedBy: g.hostedBy,
        endsAt: g.endsAt,
        endedAt: g.endedAt,
        status: g.status,
        winners: g.winners,
        entryCount: g._count.entries,
        createdAt: g.createdAt,
      })),
    });
  }),
);

router.post(
  '/:guildId/giveaways',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const { prize, channelId, durationSeconds, winnerCount = 1, description = null, requiredRoleIds = [], excludedRoleIds = [] } = req.body ?? {};
    if (typeof prize !== 'string' || !prize.trim()) return res.status(400).json({ error: 'Prize is required' });
    if (!channelId) return res.status(400).json({ error: 'Channel is required' });
    if (!Number.isFinite(durationSeconds) || durationSeconds < 30) return res.status(400).json({ error: 'Duration must be at least 30 seconds' });

    const client = req.app.locals.client;
    const guild = client?.guilds?.cache?.get(req.guildId);
    if (!guild) return res.status(400).json({ error: 'The bot is not connected to that server right now.' });

    const channel = guild.channels.cache.get(String(channelId));
    if (!channel) return res.status(400).json({ error: 'Channel not found' });

    const endsAt = new Date(Date.now() + durationSeconds * 1000);
    const giveaway = await prisma.giveaway.create({
      data: {
        guildId: req.guildId,
        channelId: channel.id,
        prize: prize.trim().slice(0, 200),
        description: description ? String(description).slice(0, 500) : null,
        winnerCount: Math.max(1, Math.min(50, Math.floor(winnerCount) || 1)),
        requiredRoleIds: Array.isArray(requiredRoleIds) ? requiredRoleIds.map(String) : [],
        excludedRoleIds: Array.isArray(excludedRoleIds) ? excludedRoleIds.map(String) : [],
        hostedBy: req.dashboardUser.discordId,
        endsAt,
      },
    });

    // Post the giveaway message using the shared service payload builder.
    try {
      const { buildGiveawayPayload } = await import('../../modules/giveaways/service.js');
      const payload = buildGiveawayPayload(giveaway);
      const message = await channel.send(payload);
      await prisma.giveaway.update({ where: { id: giveaway.id }, data: { messageId: message.id } });
      res.status(201).json({ giveaway: { ...giveaway, messageId: message.id } });
    } catch (err) {
      await prisma.giveaway.delete({ where: { id: giveaway.id } }).catch(() => {});
      res.status(500).json({ error: `Could not post giveaway: ${err.message}` });
    }
  }),
);

router.post(
  '/:guildId/giveaways/:id/end',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const giveaway = await prisma.giveaway.findFirst({ where: { id: req.params.id, guildId: req.guildId } });
    if (!giveaway) return res.status(404).json({ error: 'Giveaway not found' });
    if (giveaway.status !== 'active') return res.status(400).json({ error: 'Giveaway is not active' });

    const client = req.app.locals.client;
    const result = await endGiveaway(client, giveaway);
    res.json({ ok: true, winners: result?.winners ?? [] });
  }),
);

router.post(
  '/:guildId/giveaways/:id/reroll',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const giveaway = await prisma.giveaway.findFirst({ where: { id: req.params.id, guildId: req.guildId } });
    if (!giveaway) return res.status(404).json({ error: 'Giveaway not found' });
    if (giveaway.status === 'active') return res.status(400).json({ error: 'Giveaway has not ended yet' });

    const client = req.app.locals.client;
    const count = Number.isFinite(req.body?.count) ? Math.floor(req.body.count) : null;
    const result = await rerollGiveaway(client, giveaway, { count });
    res.json({ ok: true, winners: result?.winners ?? [] });
  }),
);

router.delete(
  '/:guildId/giveaways/:id',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const giveaway = await prisma.giveaway.findFirst({ where: { id: req.params.id, guildId: req.guildId } });
    if (!giveaway) return res.status(404).json({ error: 'Giveaway not found' });
    await prisma.giveaway.update({ where: { id: giveaway.id }, data: { status: 'cancelled', endedAt: new Date() } });
    res.json({ ok: true });
  }),
);

export default router;
