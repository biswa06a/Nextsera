import { Router } from 'express';
import { prisma } from '../../core/db.js';
import { closeTicket, reopenTicket, deleteTicket, getTicketConfig } from '../../modules/tickets/service.js';
import { asyncHandler, requireAuth, requireGuildAccess } from '../middleware.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/:guildId/tickets',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const status = req.query.status;
    const where = { guildId: req.guildId };
    if (status && ['open', 'claimed', 'closed'].includes(String(status))) where.status = String(status);

    const [tickets, config] = await Promise.all([
      prisma.ticket.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: {
          id: true,
          channelId: true,
          userId: true,
          username: true,
          ticketNumber: true,
          categoryKey: true,
          categoryLabel: true,
          subject: true,
          status: true,
          claimedBy: true,
          closedBy: true,
          closedAt: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      getTicketConfig(req.guildId),
    ]);

    res.json({
      tickets,
      config: {
        categoryId: config.categoryId,
        logChannelId: config.logChannelId,
        staffRoleIds: config.staffRoleIds,
        panelChannelId: config.panelChannelId,
        panelMessageId: config.panelMessageId,
        panelTitle: config.panelTitle,
        panelDescription: config.panelDescription,
        categories: config.categories,
      },
    });
  }),
);

router.get(
  '/:guildId/tickets/:id',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const ticket = await prisma.ticket.findFirst({ where: { id: req.params.id, guildId: req.guildId } });
    if (!ticket) return res.status(404).json({ error: 'Ticket not found' });
    res.json({ ticket });
  }),
);

router.post(
  '/:guildId/tickets/:id/close',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const ticket = await prisma.ticket.findFirst({ where: { id: req.params.id, guildId: req.guildId } });
    if (!ticket) return res.status(404).json({ error: 'Ticket not found' });
    if (ticket.status === 'closed') return res.status(400).json({ error: 'Ticket is already closed' });

    const client = req.app.locals.client;
    const guild = client?.guilds?.cache?.get(req.guildId);
    if (!guild) return res.status(400).json({ error: 'The bot is not connected to that server right now.' });

    const result = await closeTicket({
      ticket,
      guild,
      closedBy: { id: req.dashboardUser.discordId, tag: req.dashboardUser.username },
      reason: req.body?.reason ?? 'Closed from dashboard',
    });
    res.json({ ok: true, ticket: result?.ticket ?? null });
  }),
);

router.post(
  '/:guildId/tickets/:id/reopen',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const ticket = await prisma.ticket.findFirst({ where: { id: req.params.id, guildId: req.guildId } });
    if (!ticket) return res.status(404).json({ error: 'Ticket not found' });
    if (ticket.status !== 'closed') return res.status(400).json({ error: 'Ticket is not closed' });

    const client = req.app.locals.client;
    const guild = client?.guilds?.cache?.get(req.guildId);
    if (!guild) return res.status(400).json({ error: 'The bot is not connected to that server right now.' });

    const result = await reopenTicket(ticket, { reopenedBy: { id: req.dashboardUser.discordId, tag: req.dashboardUser.username }, guild });
    res.json({ ok: true, ticket: result?.ticket ?? null });
  }),
);

router.delete(
  '/:guildId/tickets/:id',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const ticket = await prisma.ticket.findFirst({ where: { id: req.params.id, guildId: req.guildId } });
    if (!ticket) return res.status(404).json({ error: 'Ticket not found' });

    const client = req.app.locals.client;
    const guild = client?.guilds?.cache?.get(req.guildId);
    if (guild) {
      await deleteTicket({ ticket, guild, deletedBy: { id: req.dashboardUser.discordId, tag: req.dashboardUser.username } });
    } else {
      await prisma.ticket.delete({ where: { id: ticket.id } });
    }
    res.json({ ok: true });
  }),
);

export default router;
