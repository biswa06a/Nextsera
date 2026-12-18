import { Router } from 'express';
import { prisma } from '../../core/db.js';
import { invalidateRoleConfigCache } from '../../modules/roles/service.js';
import { asyncHandler, requireAuth, requireGuildAccess } from '../middleware.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/:guildId/roles',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const configs = await prisma.roleConfiguration.findMany({
      where: { guildId: req.guildId },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ roleMenus: configs });
  }),
);

router.patch(
  '/:guildId/roles/:id',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const config = await prisma.roleConfiguration.findFirst({ where: { id: req.params.id, guildId: req.guildId } });
    if (!config) return res.status(404).json({ error: 'Role menu not found' });

    const data = {};
    if (typeof req.body?.active === 'boolean') data.active = req.body.active;
    if (typeof req.body?.name === 'string') data.name = req.body.name.slice(0, 100);
    if (typeof req.body?.maxRoles === 'number') data.maxRoles = Math.max(0, Math.floor(req.body.maxRoles));
    if (!Object.keys(data).length) return res.status(400).json({ error: 'No fields to update' });

    const updated = await prisma.roleConfiguration.update({ where: { id: config.id }, data });
    invalidateRoleConfigCache(config.messageId);
    res.json({ roleMenu: updated });
  }),
);

router.delete(
  '/:guildId/roles/:id',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const config = await prisma.roleConfiguration.findFirst({ where: { id: req.params.id, guildId: req.guildId } });
    if (!config) return res.status(404).json({ error: 'Role menu not found' });
    await prisma.roleConfiguration.delete({ where: { id: config.id } });
    invalidateRoleConfigCache(config.messageId);
    res.json({ ok: true });
  }),
);

export default router;
