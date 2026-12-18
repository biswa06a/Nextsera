import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Collection } from 'discord.js';
import { createLogger } from '../logger.js';

const log = createLogger('commands');

function walk(dir) {
  const files = [];
  if (!fs.existsSync(dir)) return files;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else if (entry.isFile() && entry.name.endsWith('.js')) files.push(full);
  }
  return files;
}

/**
 * Load every command module under `commandsDir`.
 * Each file must default-export:
 *   { data: SlashCommandBuilder, category, execute(interaction, ctx), ... }
 */
export async function loadCommands(commandsDir) {
  const commands = new Collection();
  const files = walk(commandsDir).sort();

  for (const file of files) {
    try {
      const mod = await import(pathToFileURL(file).href);
      const command = mod.default;
      if (!command?.data || typeof command.execute !== 'function') {
        log.warn(`Skipping ${path.basename(file)}: missing data/execute`);
        continue;
      }
      const name = command.data.name;
      if (commands.has(name)) {
        log.warn(`Duplicate command name "${name}" in ${file}`);
        continue;
      }
      command.category = command.category || path.basename(path.dirname(file));
      command.filePath = file;
      commands.set(name, command);
    } catch (err) {
      log.error(`Failed to load command ${file}`, { error: err.stack || err.message });
    }
  }

  log.info(`Loaded ${commands.size} commands`);
  return commands;
}

/** Serialize loaded commands into the payload expected by the Discord API. */
export function commandsToJSON(commands) {
  return [...commands.values()].map((c) => c.data.toJSON());
}
