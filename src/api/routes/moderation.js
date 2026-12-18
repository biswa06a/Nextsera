import { Router } from 'express';
import { prisma } from '../../core/db.js';
import { asyncHandler, requireAuth, requireGuildAccess } from '../middleware.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/:guildId/moderation/cases',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
    const type = typeof req.query.type === 'string' && req.query.type ? req.query.type : undefined;
    const search = typeof req.query.search === 'string' && req.query.search ? req.query.search : undefined;

    const where = { guildId: req.guildId };
    if (type && type !== 'all') where.type = type;
    if (search) {
      where.OR = [
        { targetTag: { contains: search, mode: 'insensitive' } },
        { targetId: { contains: search } },
        { moderatorTag: { contains: search, mode: 'insensitive' } },
        { reason: { contains: search, mode: 'insensitive' } },
      ];
      const asNumber = Number.parseInt(search, 10);
      if (Number.isFinite(asNumber)) where.OR.push({ caseNumber: asNumber });
    }

    const [total, cases] = await Promise.all([
      prisma.moderationCase.count({ where }),
      prisma.moderationCase.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    res.json({ cases, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) });
  }),
);

router.get(
  '/:guildId/moderation/cases/:caseId',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const modCase = await prisma.moderationCase.findFirst({
      where: { id: req.params.caseId, guildId: req.guildId },
    });
    if (!modCase) return res.status(404).json({ error: 'Case not found' });
    res.json({ case: modCase });
  }),
);

router.get(
  '/:guildId/moderation/warnings',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const activeOnly = req.query.active !== 'false';
    const where = { guildId: req.guildId };
    if (activeOnly) where.active = true;
    const warnings = await prisma.warning.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    res.json({ warnings });
  }),
);

router.delete(
  '/:guildId/moderation/warnings/:warningId',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const warning = await prisma.warning.findFirst({
      where: { id: req.params.warningId, guildId: req.guildId },
    });
    if (!warning) return res.status(404).json({ error: 'Warning not found' });
    await prisma.warning.update({
      where: { id: warning.id },
      data: { active: false, clearedAt: new Date(), clearedBy: req.dashboardUser.discordId },
    });
    res.json({ ok: true });
  }),
);

router.get(
  '/:guildId/moderation/stats',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const guildId = req.guildId;
    const [byType, activeWarnings, totalCases, recent] = await Promise.all([
      prisma.moderationCase.groupBy({ by: ['type'], where: { guildId }, _count: { _all: true } }),
      prisma.warning.count({ where: { guildId, active: true } }),
      prisma.moderationCase.count({ where: { guildId } }),
      prisma.moderationCase.count({
        where: { guildId, createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
      }),
    ]);
    res.json({
      totalCases,
      activeWarnings,
      casesLast7Days: recent,
      byType: Object.fromEntries(byType.map((row) => [row.type, row._count._all])),
    });
  }),
);

export default router;
