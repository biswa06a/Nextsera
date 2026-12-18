import { Router } from 'express';
import { z } from 'zod';
import { prisma, getSettings, updateSettings } from '../../core/db.js';
import { asyncHandler, requireAuth, requireGuildAccess } from '../middleware.js';

const router = Router();
router.use(requireAuth);

const welcomeSchema = z.object({
  welcomeEnabled: z.boolean().optional(),
  welcomeChannelId: z.string().nullable().optional(),
  welcomeMessage: z.string().max(2000).nullable().optional(),
  welcomeEmbed: z.any().optional(),
  mentionMember: z.boolean().optional(),
  showMemberCount: z.boolean().optional(),
  dmEnabled: z.boolean().optional(),
  dmMessage: z.string().max(2000).nullable().optional(),
  goodbyeEnabled: z.boolean().optional(),
  goodbyeChannelId: z.string().nullable().optional(),
  goodbyeMessage: z.string().max(2000).nullable().optional(),
  goodbyeEmbed: z.any().optional(),
  autoroleIds: z.array(z.string()).optional(),
});

const verificationSchema = z.object({
  verifyEnabled: z.boolean().optional(),
  verifyChannelId: z.string().nullable().optional(),
  verifyRoleId: z.string().nullable().optional(),
  unverifiedRoleId: z.string().nullable().optional(),
  verifyTitle: z.string().max(256).nullable().optional(),
  verifyDescription: z.string().max(2000).nullable().optional(),
  verifyButtonLabel: z.string().max(80).nullable().optional(),
  verifyRulesText: z.string().max(2000).nullable().optional(),
});

router.get(
  '/:guildId/welcome',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const config = await prisma.welcomeConfiguration.upsert({
      where: { guildId: req.guildId },
      update: {},
      create: { guildId: req.guildId },
    });
    res.json({ welcome: config });
  }),
);

router.patch(
  '/:guildId/welcome',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const parsed = welcomeSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: 'Invalid welcome payload', details: parsed.error.flatten() });
    const data = parsed.data;
    if (!Object.keys(data).length) return res.status(400).json({ error: 'No fields to update' });

    const updated = await prisma.welcomeConfiguration.upsert({
      where: { guildId: req.guildId },
      update: data,
      create: { guildId: req.guildId, ...data },
    });
    res.json({ welcome: updated });
  }),
);

router.get(
  '/:guildId/verification',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const settings = await getSettings(req.guildId);
    const verifiedCount = await prisma.verification.count({ where: { guildId: req.guildId } });
    res.json({
      verification: {
        verifyEnabled: settings.verifyEnabled,
        verifyChannelId: settings.verifyChannelId,
        verifyMessageId: settings.verifyMessageId,
        verifyRoleId: settings.verifyRoleId,
        unverifiedRoleId: settings.unverifiedRoleId,
        verifyTitle: settings.verifyTitle,
        verifyDescription: settings.verifyDescription,
        verifyButtonLabel: settings.verifyButtonLabel,
        verifyRulesText: settings.verifyRulesText,
      },
      verifiedCount,
    });
  }),
);

router.patch(
  '/:guildId/verification',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const parsed = verificationSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: 'Invalid verification payload', details: parsed.error.flatten() });
    const data = parsed.data;
    if (!Object.keys(data).length) return res.status(400).json({ error: 'No fields to update' });

    const updated = await updateSettings(req.guildId, data);
    res.json({
      verification: {
        verifyEnabled: updated.verifyEnabled,
        verifyChannelId: updated.verifyChannelId,
        verifyMessageId: updated.verifyMessageId,
        verifyRoleId: updated.verifyRoleId,
        unverifiedRoleId: updated.unverifiedRoleId,
        verifyTitle: updated.verifyTitle,
        verifyDescription: updated.verifyDescription,
        verifyButtonLabel: updated.verifyButtonLabel,
        verifyRulesText: updated.verifyRulesText,
      },
    });
  }),
);

export default router;
