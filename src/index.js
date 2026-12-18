import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client, GatewayIntentBits, Partials } from 'discord.js';
import { config, validateConfig } from './config.js';
import { createLogger } from './logger.js';
import { loadCommands } from './core/commandHandler.js';
import { loadEvents } from './core/eventHandler.js';
import { startScheduler, stopScheduler } from './core/scheduler.js';
import { disconnectDb } from './core/db.js';
import { registerWelcomeInteractions } from './modules/welcome/interactions.js';
import { registerRoleInteractions } from './modules/roles/interactions.js';
import { registerGiveawayInteractions } from './modules/giveaways/interactions.js';
import { registerTicketInteractions } from './modules/tickets/interactions.js';
import { registerUtilityInteractions } from './modules/utility/interactions.js';
import { startApiServer } from './api/server.js';

const log = createLogger('main');
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

async function main() {
  validateConfig({ requireDiscord: true });
  log.info('Configuration validated', { env: config.nodeEnv, dryRun: config.dryRun });

  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
      GatewayIntentBits.GuildModeration,
      GatewayIntentBits.GuildMessageReactions,
      GatewayIntentBits.DirectMessages,
    ],
    partials: [Partials.Message, Partials.Channel, Partials.Reaction, Partials.GuildMember, Partials.User],
  });

  // Load commands and events
  client.commands = await loadCommands(path.join(ROOT, 'src', 'commands'));
  await loadEvents(client, path.join(ROOT, 'src', 'events'));

  // Register persistent component handlers
  registerWelcomeInteractions();
  registerRoleInteractions();
  registerGiveawayInteractions();
  registerTicketInteractions();
  registerUtilityInteractions();
  log.info('Interaction handlers registered');

  // Start dashboard API server (works even before Discord is ready)
  let api = null;
  try {
    api = await startApiServer(client);
    log.info('Dashboard API listening', { port: config.api.port, url: config.api.dashboardUrl });
  } catch (err) {
    log.error('Failed to start dashboard API', { error: err.stack || err.message });
  }

  // Graceful shutdown
  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    log.info(`Received ${signal}, shutting down…`);
    try {
      stopScheduler();
    } catch { /* ignore */ }
    try {
      if (api?.close) await api.close();
    } catch { /* ignore */ }
    try {
      client.destroy();
    } catch { /* ignore */ }
    try {
      await disconnectDb();
    } catch { /* ignore */ }
    log.info('Shutdown complete');
    process.exit(0);
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => {
    log.error('Unhandled promise rejection', { error: reason?.stack || String(reason) });
  });
  process.on('uncaughtException', (err) => {
    log.error('Uncaught exception', { error: err?.stack || String(err) });
  });

  // Start scheduler (durable timers + giveaways)
  startScheduler(client);

  if (config.dryRun || !config.discord.token) {
    log.warn('DRY_RUN enabled or DISCORD_TOKEN missing — skipping Discord login. API is still running.');
    return;
  }

  try {
    await client.login(config.discord.token);
  } catch (err) {
    log.error('Discord login failed', { error: err.message });
    log.error('Check DISCORD_TOKEN and that the bot has the required intents enabled in the Developer Portal.');
    process.exitCode = 1;
    // Keep API alive for diagnostics, but if login fails hard in production, exit.
    if (config.isProduction) {
      await shutdown('login-failure');
    }
  }
}

main().catch((err) => {
  log.error('Fatal startup error', { error: err.stack || err.message });
  process.exit(1);
});
