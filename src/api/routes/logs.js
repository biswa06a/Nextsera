import { Router } from 'express';
import { prisma } from '../../core/db.js';
import { LOG_TYPES } from '../../core/logging.js';
import { asyncHandler, requireAuth, requireGuildAccess } from '../middleware.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/:guildId/logs',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const type = req.query.type ? String(req.query.type) : null;
    const limit = Math.min(200, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const before = req.query.before ? new Date(String(req.query.before)) : null;

    const where = { guildId: req.guildId };
    if (type && type !== 'all') {
      if (!LOG_TYPES.includes(type)) return res.status(400).json({ error: 'Unknown log type' });
      where.type = type;
    }
    if (before && !Number.isNaN(before.getTime())) where.createdAt = { lt: before };

    const events = await prisma.logEvent.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    res.json({ events, types: LOG_TYPES });
  }),
);

export default router;
