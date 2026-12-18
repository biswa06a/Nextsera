import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createLogger } from '../logger.js';

const log = createLogger('events');

/**
 * Load event modules from `eventsDir`. Each file default-exports
 * { name, once?, execute(...args) }.
 */
export async function loadEvents(client, eventsDir) {
  if (!fs.existsSync(eventsDir)) return 0;
  let count = 0;

  for (const file of fs.readdirSync(eventsDir).filter((f) => f.endsWith('.js')).sort()) {
    try {
      const mod = await import(pathToFileURL(path.join(eventsDir, file)).href);
      const event = mod.default;
      if (!event?.name || typeof event.execute !== 'function') {
        log.warn(`Skipping event ${file}: missing name/execute`);
        continue;
      }
      const handler = (...args) => {
        Promise.resolve(event.execute(...args)).catch((err) => {
          log.error(`Unhandled error in event "${event.name}"`, { error: err.stack || err.message });
        });
      };
      if (event.once) client.once(event.name, handler);
      else client.on(event.name, handler);
      count += 1;
    } catch (err) {
      log.error(`Failed to load event ${file}`, { error: err.stack || err.message });
    }
  }

  log.info(`Loaded ${count} events`);
  return count;
}
