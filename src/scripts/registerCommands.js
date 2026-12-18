import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REST, Routes } from 'discord.js';
import { config } from '../config.js';
import { loadCommands, commandsToJSON } from '../core/commandHandler.js';
import { createLogger } from '../logger.js';

const log = createLogger('register-commands');
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..', '..');

async function main() {
  if (!config.discord.token || !config.discord.clientId) {
    throw new Error('DISCORD_TOKEN and DISCORD_CLIENT_ID are required to register commands.');
  }

  const commands = await loadCommands(path.join(ROOT, 'src', 'commands'));
  const body = commandsToJSON(commands);
  log.info(`Registering ${body.length} commands…`);

  const rest = new REST({ version: '10' }).setToken(config.discord.token);

  if (config.discord.devGuildId) {
    const data = await rest.put(Routes.applicationGuildCommands(config.discord.clientId, config.discord.devGuildId), { body });
    log.info(`Registered ${data.length} guild commands to ${config.discord.devGuildId}`);
  } else {
    const data = await rest.put(Routes.applicationCommands(config.discord.clientId), { body });
    log.info(`Registered ${data.length} global commands`);
  }
}

main().catch((err) => {
  log.error('Command registration failed', { error: err.stack || err.message });
  process.exit(1);
});
