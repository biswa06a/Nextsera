import { createLogger } from '../logger.js';

const log = createLogger('interactions');

/** Map of customId prefix -> handler(interaction). */
const handlers = new Map();

/**
 * Register an interaction handler.
 * `key` is matched against the first two colon-separated segments of the
 * customId ("role:select") and then against the first segment ("role").
 */
export function registerInteraction(key, handler) {
  if (handlers.has(key)) log.warn(`Interaction handler for "${key}" was overwritten`);
  handlers.set(key, handler);
}

export function getInteractionHandler(customId) {
  if (!customId) return null;
  const tokens = String(customId).split(':');
  const two = tokens.slice(0, 2).join(':');
  return handlers.get(two) ?? handlers.get(tokens[0]) ?? null;
}

/** Dispatch a component/modal interaction. Returns true when handled. */
export async function dispatchInteraction(interaction) {
  const handler = getInteractionHandler(interaction.customId);
  if (!handler) return false;
  await handler(interaction);
  return true;
}

export function clearInteractionHandlers() {
  handlers.clear();
}
