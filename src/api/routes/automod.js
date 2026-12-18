import { Router } from 'express';
import { getSettings, updateSettings } from '../../core/db.js';
import { validateAutomodPatch, normalizeAutomod } from '../../modules/automod/config.js';
import { asyncHandler, requireAuth, requireGuildAccess } from '../middleware.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/:guildId/automod',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const settings = await getSettings(req.guildId);
    res.json({ automod: settings.automod });
  }),
);

router.patch(
  '/:guildId/automod',
  requireGuildAccess,
  asyncHandler(async (req, res) => {
    const { errors, value } = validateAutomodPatch(req.body ?? {});
    if (errors.length) return res.status(400).json({ error: 'Invalid AutoMod configuration', details: errors });

    const current = await getSettings(req.guildId);
    const merged = normalizeAutomod(mergeDeep(current.automod, value));
    const updated = await updateSettings(req.guildId, { automod: merged });
    return res.json({ automod: updated.automod });
  }),
);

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

export default router;
