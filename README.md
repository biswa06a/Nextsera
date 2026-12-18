# NEXT'S ERA

An all-in-one Discord server management bot: moderation, AutoMod, welcome & verification, role menus, channel tools, giveaways, tickets, server logging, and a dark neon web dashboard — backed by PostgreSQL and packaged for Docker.

- **Runtime:** Node.js 20+ (ES Modules)
- **Discord:** discord.js v14, slash commands, persistent buttons/select menus/modals
- **API:** Express.js with Discord OAuth2 sessions
- **Dashboard:** React 18 + Vite + Tailwind CSS (served by the same Express process)
- **Database:** PostgreSQL 15 + Prisma ORM
- **Deployment:** Docker / Docker Compose, or bare-metal with systemd + nginx

---

## Table of contents

1. [Features](#features)
2. [Architecture](#architecture)
3. [Prerequisites](#prerequisites)
4. [Discord Developer Portal setup](#discord-developer-portal-setup)
5. [Quick start with Docker](#quick-start-with-docker)
6. [Manual installation](#manual-installation)
7. [Registering slash commands](#registering-slash-commands)
8. [Environment variables](#environment-variables)
9. [Dashboard & OAuth2](#dashboard--oauth2)
10. [Command reference](#command-reference)
11. [Production deployment on a VPS](#production-deployment-on-a-vps)
12. [Backup and restore](#backup-and-restore)
13. [Testing](#testing)
14. [Troubleshooting](#troubleshooting)
15. [Project structure](#project-structure)

---

## Features

### Moderation
`/ban` `/unban` `/kick` `/timeout` `/untimeout` `/warn` `/warnings` `/clearwarnings` `/purge` `/slowmode` `/lock` `/unlock` `/modlogs` `/lockdown`

- Case IDs for every action, stored in PostgreSQL with moderator, target, reason, and duration.
- Temporary bans and timeouts are persisted in the `TemporaryPunishment` table and auto-expire through the scheduler, so they survive restarts.
- Warning history per member with configurable escalation thresholds (notify / timeout / kick / ban).
- Hierarchy validation: moderators can only act on members below their highest role; the server owner, the bot, and members with **protected roles** are untouchable. The bot's own role must also be above the target.
- DM notifications to the target (best-effort, never blocks the action), and log entries mirrored to the configured log channel and the database.

### AutoMod
Anti-spam (sliding window), duplicate-message detection (normalized fingerprints), mention limits, Discord invite filtering with an allow-list of domains, configurable bad-word filter, raid detection, new-account restrictions, and offense escalation.

- Actions per rule: `delete`, `warn`, `timeout`. **AutoMod never permanently bans** — destructive actions stay with human moderators to avoid false positives.
- Exempt roles, exempt channels, and automatic exemption for administrators / Manage Messages holders.
- Raid detection can notify staff or trigger an emergency lockdown.
- Emergency `/lockdown` locks every text channel for `@everyone` and records the previous permission state so `/unlockdown` restores it exactly.

### Welcome & Verification
- Welcome, goodbye, and optional welcome-DM messages with custom embeds and placeholders: `{user}` `{username}` `{tag}` `{server}` `{memberCount}`.
- Autoroles on join.
- Button-based verification panel with an unverified role that restricts access until the member verifies; verified members are recorded in the database.

### Role management
`/role add|remove|create|delete|info|list|autorole|reaction|button|menu`

- Self-assignable roles via reactions, buttons, or dropdown menus.
- Temporary roles (auto-removed by the scheduler), protected roles, hierarchy validation, and privilege-escalation prevention (a member can only grant roles and permissions they already hold).

### Channel management
`/channel create|delete|rename|lock|unlock|slowmode|clone` and `/category create`

- Text, voice, and category creation with permission templates, cloning, and confirmation prompts for destructive operations.

### Giveaways
`/giveaway create|end|reroll|list|edit`

- Button entry, required/excluded roles, minimum account age, winner count, auto-ending via the scheduler, winner announcement + DM.
- Entries are stored in PostgreSQL and survive restarts. Winners are picked with a cryptographically secure Fisher–Yates shuffle (`crypto.randomInt`), duplicates are prevented by a unique constraint, and deleted giveaway messages are handled gracefully.

### Tickets
`/ticket setup|panel|close|reopen|claim|transcript`

- Private ticket channels with staff access, claim/close/reopen, transcripts saved to the database and attached on close, category and log-channel configuration.

### Server logging
Joins/leaves, message edits/deletes, bans/unbans, kicks/timeouts, role changes, channel create/delete, permission changes, and giveaway/ticket/verification/moderation/AutoMod events.

- Each event type can be routed to its own Discord channel from the dashboard; every event is also written to `LogEvent` and viewable on the Logs page.

### Utility
`/help` (interactive paginated buttons), `/ping`, `/uptime`, `/serverinfo`, `/userinfo`, `/avatar`, `/membercount`, `/poll`, `/embed`, `/botinfo`, `/setup`, `/config`, `/health`.

### Dashboard
Eleven pages with a dark futuristic neon theme (purple/blue), fully responsive:

| Page | What it does |
| --- | --- |
| Overview | Live stats, lockdown banner, recent cases and activity, module status |
| Moderation | Case browser with search/filter/pagination, case detail, warning management |
| AutoMod | Full rule editor: thresholds, actions, bad words, domains, exemptions, escalation |
| Welcome | Welcome/goodbye/DM messages with live preview, autoroles |
| Verification | Verification gate config, panel appearance and preview, verified count |
| Roles | Role menus with options and active toggle |
| Channels | Channel list, locked indicators, emergency lockdown / lift |
| Giveaways | Create, end, reroll, cancel; entry and winner stats |
| Tickets | Panel config, ticket list, transcript viewer, close/reopen/delete |
| Logs | Filterable event feed with pagination |
| Bot Settings | Module toggles, per-type log routing, warning escalation, protected/moderator roles, timezone/locale, bot diagnostics |

All dashboard data comes from the real API. Every guild route is protected by session authentication **and** a per-guild access check (the logged-in user must hold Manage Server / Administrator on that guild, or be a bot owner).

---

## Architecture

```
src/
  index.js              Entry point: config, Discord client, handlers, API, scheduler, graceful shutdown
  config.js             Environment parsing + validation
  logger.js             Structured logger
  core/
    commandHandler.js   Recursive slash-command loader
    eventHandler.js     Event loader
    interactionRouter.js  Persistent component router (customId prefixes)
    permissions.js      Hierarchy, protected roles, escalation prevention
    db.js               Prisma client, settings cache (30s TTL), defaults
    logging.js          LOG_TYPES, DB + Discord log mirroring
    scheduler.js        Durable timers (temp punishments, giveaways, temp roles)
    confirm.js          Confirmation buttons for destructive actions
    embeds.js / utils.js / errors.js
  modules/
    moderation/         Case service, lockdown service, command helpers
    automod/            Config schema + validation, pure detectors, message/join handlers
    welcome/            Welcome/verification service + interactions
    roles/              Role menu service + interactions
    giveaways/          Giveaway service + interactions
    tickets/            Ticket service + interactions
    utility/            Help menu + interactions
  commands/             36 slash command files grouped by module
  events/               18 gateway event handlers
  api/
    server.js           Express app, static dashboard serving, SPA fallback
    auth.js             Discord OAuth2 + signed session cookies
    crypto.js           AES-256-GCM token encryption
    middleware.js       requireAuth, requireGuildAccess, rate limiting, error handler
    routes/             auth, guilds, moderation, automod, welcome, roles, channels,
                        giveaways, tickets, logs
dashboard/              React + Vite + Tailwind SPA (built to dashboard/dist)
prisma/                 schema.prisma + migrations
tests/                  node:test unit tests
```

Design notes:

- **Persistence first.** Settings live in `GuildSettings` (JSON columns for modules, log channels, AutoMod), punishments in `TemporaryPunishment`, giveaways and entries in their own tables. Nothing important lives only in memory.
- **Settings cache.** `getSettings()` caches for 30 seconds; every write through `updateSettings()` invalidates the cache immediately.
- **Interaction router.** Buttons, selects, and modals are handled by prefix (`giveaway:enter`, `ticket:claim`, `role:menu:…`) so they keep working after restarts.
- **Error handling.** Every command and event is wrapped; errors are logged, never crash the process. Unhandled rejections are logged. `SIGINT`/`SIGTERM` shut down the API, scheduler, Discord client, and Prisma cleanly.

---

## Prerequisites

- Node.js **20 or newer** and npm
- PostgreSQL **14+** (15 recommended)
- A Discord application (see below)
- Docker + Docker Compose (optional, for the containerized path)

---

## Discord Developer Portal setup

1. Go to <https://discord.com/developers/applications> and click **New Application**. Name it (e.g. "NEXT'S ERA").
2. **Bot** tab → **Add Bot** → **Reset Token** → copy the token into `DISCORD_TOKEN`.
3. Still on the Bot tab, enable these **Privileged Gateway Intents**:
   - **Server Members Intent** (required for welcome, autoroles, moderation, raid detection)
   - **Message Content Intent** (required for AutoMod and message logging)
4. **OAuth2** tab → copy **Client ID** into `DISCORD_CLIENT_ID` and **Client Secret** into `DISCORD_CLIENT_SECRET`.
5. **OAuth2 → Redirects** → add:
   - `http://localhost:3000/api/auth/callback` for local development
   - `https://your-domain.com/api/auth/callback` for production
6. **OAuth2 → URL Generator** → scopes `bot` and `applications.commands`, then pick permissions:
   - Administrator (simplest), or the least-privilege set: Manage Roles, Manage Channels, Kick Members, Ban Members, Moderate Members, Manage Messages, Manage Nicknames, View Channels, Send Messages, Embed Links, Attach Files, Read Message History, Add Reactions, Manage Server (only needed if you want the dashboard to list the guild — the bot itself does not require it).
7. Open the generated URL and invite the bot to your server.
8. In Discord: **Server Settings → Roles** → drag the bot's role **above** every role it needs to moderate or assign.

---

## Quick start with Docker

```bash
git clone <your-repo-url> nexts-era
cd nexts-era
cp .env.example .env
# Edit .env: DISCORD_TOKEN, DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET,
# SESSION_SECRET, BOT_OWNER_IDS, DASHBOARD_URL
docker compose up -d --build
docker compose logs -f bot
```

The container entrypoint runs `prisma migrate deploy` before starting the bot, so the schema is created automatically. The dashboard is served at <http://localhost:3000>.

To register slash commands on first boot, set `AUTO_REGISTER_COMMANDS=true` in `.env` (or run `docker compose exec bot npm run register` once).

Stop with `docker compose down` (add `-v` to also delete the database volume — destructive).

---

## Manual installation

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env
# edit .env (see the table below)

# 3. Create the database (example with a local Postgres)
sudo -u postgres psql -c "CREATE USER nextera WITH PASSWORD 'nextera_dev_pw';"
sudo -u postgres psql -c "CREATE DATABASE nextera OWNER nextera;"

# 4. Apply migrations and generate the Prisma client
npx prisma migrate deploy
npx prisma generate

# 5. Build the dashboard
npm run dashboard:install
npm run dashboard:build

# 6. Register slash commands (once, and again whenever commands change)
npm run register

# 7. Start
npm start
```

`npm run dev` uses `node --watch` for auto-restart during development. `npm run dashboard:dev` runs the Vite dev server on port 5173 with `/api` proxied to port 3000.

---

## Registering slash commands

```bash
npm run register
```

- If `DEV_GUILD_ID` is set, commands are registered **instantly** to that guild — ideal while developing.
- If `DEV_GUILD_ID` is empty, commands are registered **globally** (can take up to an hour to propagate).
- Re-run the command whenever you add or change slash commands. Registration is idempotent.

---

## Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `DISCORD_TOKEN` | yes | Bot token from the Developer Portal |
| `DISCORD_CLIENT_ID` | yes | Application ID |
| `DISCORD_CLIENT_SECRET` | yes (for dashboard login) | OAuth2 client secret |
| `DEV_GUILD_ID` | no | Register commands to one guild instantly |
| `BOT_OWNER_IDS` | no | Comma-separated user IDs with owner-level access to the bot and dashboard |
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `API_PORT` | no | Port for the API + dashboard (default `3000`) |
| `DASHBOARD_URL` | yes | Public base URL of the dashboard, no trailing slash (used to build the OAuth redirect) |
| `SESSION_SECRET` | yes | Random string, **32+ characters**. Signs session cookies and derives the AES-256-GCM key that encrypts stored OAuth tokens |
| `NODE_ENV` | no | `production` enables secure cookies (requires HTTPS) |
| `LOG_LEVEL` | no | `debug` \| `info` \| `warn` \| `error` |
| `DRY_RUN` | no | `true` starts the API without connecting to Discord (tests/CI only) |

Generate a strong secret with `openssl rand -hex 32`.

**Never commit `.env`.** `.gitignore` already excludes it. Tokens are never logged or returned by the API.

---

## Dashboard & OAuth2

1. Open `DASHBOARD_URL` (e.g. `http://localhost:3000`) and click **Continue with Discord**.
2. Authorize with the `identify` and `guilds` scopes.
3. Pick a server where you have **Manage Server** and the bot is present.

Security model:

- OAuth access tokens are encrypted at rest in the session store with AES-256-GCM (key derived from `SESSION_SECRET`); the session cookie is `httpOnly`, `sameSite=lax`, signed, and `secure` in production.
- `/api/guilds/*` requires a valid session **and** verifies the user's permission on that specific guild on every request (`requireGuildAccess`). Cross-guild access returns 403.
- Rate limiting: 300 requests/minute per IP on `/api`, 60/minute on `/api/auth`.
- Request bodies are validated with Zod schemas; invalid payloads return 400 with details.
- The dashboard is read/write only through the API — it never talks to Discord directly.

---

## Command reference

| Module | Commands |
| --- | --- |
| Moderation | `/ban` `/unban` `/kick` `/timeout` `/untimeout` `/warn` `/warnings` `/clearwarnings` `/purge` `/slowmode` `/lock` `/unlock` `/modlogs` `/lockdown` |
| AutoMod | `/automod` (status / configure / exemptions / lockdown) |
| Welcome | `/welcome setup\|preview\|enable\|disable` `/autorole add\|remove` `/verify setup` |
| Roles | `/role add\|remove\|create\|delete\|info\|list\|autorole\|reaction\|button\|menu` |
| Channels | `/channel create\|delete\|rename\|lock\|unlock\|slowmode\|clone` `/category create` |
| Giveaways | `/giveaway create\|end\|reroll\|list\|edit` |
| Tickets | `/ticket setup\|panel\|close\|reopen\|claim\|transcript` |
| Utility | `/help` `/ping` `/uptime` `/serverinfo` `/userinfo` `/avatar` `/membercount` `/poll` `/embed` `/botinfo` `/setup` `/config` `/health` |

Use `/help` in Discord for the interactive, paginated command browser.

---

## Production deployment on a VPS

### Option A — Docker Compose (recommended)

```bash
# On the server
sudo apt update && sudo apt install -y docker.io docker-compose-plugin
git clone <your-repo-url> /opt/nexts-era
cd /opt/nexts-era
cp .env.example .env && nano .env     # set NODE_ENV=production, DASHBOARD_URL=https://bot.example.com
docker compose up -d --build
```

Put nginx or Caddy in front for TLS:

```nginx
server {
    listen 443 ssl http2;
    server_name bot.example.com;

    ssl_certificate     /etc/letsencrypt/live/bot.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/bot.example.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Set `DASHBOARD_URL=https://bot.example.com` and add `https://bot.example.com/api/auth/callback` to the Discord OAuth redirects.

### Option B — bare metal with systemd

```ini
# /etc/systemd/system/nexts-era.service
[Unit]
Description=NEXT'S ERA Discord bot
After=network.target postgresql.service
Wants=postgresql.service

[Service]
Type=simple
User=nextera
WorkingDirectory=/opt/nexts-era
EnvironmentFile=/opt/nexts-era/.env
ExecStart=/usr/bin/node src/index.js
Restart=always
RestartSec=5
# Hardening
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now nexts-era
sudo journalctl -u nexts-era -f
```

`Restart=always` gives automatic recovery; the bot also handles `SIGTERM` gracefully so restarts don't interrupt in-flight database writes.

---

## Backup and restore

### Database

```bash
# Backup (custom format, compressed)
docker compose exec postgres pg_dump -U nextera -Fc nextera > backup-$(date +%F).dump

# Restore into a fresh database
docker compose exec -T postgres pg_restore -U nextera -d nextera --clean --if-exists < backup-2025-01-01.dump
```

For bare metal, use `pg_dump -U nextera -Fc nextera > backup.dump` and `pg_restore -U nextera -d nextera --clean --if-exists backup.dump`.

Automate daily backups with cron:

```cron
0 3 * * * cd /opt/nexts-era && docker compose exec -T postgres pg_dump -U nextera -Fc nextera | gzip > /var/backups/nextera-$(date +\%F).dump.gz
```

### Configuration

Back up `.env` (securely — it contains secrets) and, if you customized it, `prisma/schema.prisma`. The dashboard build (`dashboard/dist`) and `node_modules` can always be regenerated.

### Restore checklist

1. Restore the database dump.
2. Restore `.env`.
3. `npm ci && npx prisma migrate deploy && npm run dashboard:build` (or `docker compose up -d --build`).
4. Start the bot and confirm `/health` in Discord and `/api/health` on the dashboard.

---

## Testing

```bash
npm test
```

Runs the `node:test` suite in `tests/`:

- `utils.test.js` — duration parsing/formatting, placeholders, secure winner selection, snowflakes, timestamps
- `automod.test.js` — content normalization, fingerprints, mentions, invite/domain filtering, bad words, spam windows, duplicate detection, config validation, exemptions
- `permissions.test.js` — hierarchy checks, protected roles, bot-role ceiling, role management, privilege escalation
- `giveaways.test.js` — eligibility rules (status, expiry, bots, required/excluded roles, account age)

API smoke check without Discord credentials:

```bash
DRY_RUN=true SESSION_SECRET=$(openssl rand -hex 32) npm start
curl http://localhost:3000/api/health      # {"ok":true,...}
curl http://localhost:3000/api/guilds      # 401 without a session
```

---

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Bot online but slash commands missing | Run `npm run register`. With global commands, wait up to an hour or set `DEV_GUILD_ID` for instant registration. |
| "My role is not high enough" | Move the bot's role above the target's highest role in Server Settings → Roles. |
| Dashboard login redirects to an error | The redirect URI in the Developer Portal must exactly match `${DASHBOARD_URL}/api/auth/callback`. |
| Dashboard shows no servers | The bot must be in the server and you need Manage Server there. |
| `SESSION_SECRET` validation error | Use a value of at least 32 characters. |
| AutoMod not reacting | Enable the **Message Content Intent** in the Developer Portal and ensure the AutoMod module and rule are enabled in the dashboard. |
| Welcome messages not sending | Enable **Server Members Intent**; check the welcome channel still exists and the bot can send there. |
| Prisma "table does not exist" | Run `npx prisma migrate deploy`. |
| Port already in use | Change `API_PORT` in `.env` and update `DASHBOARD_URL`. |

Logs are written to stdout with a `[scope]` prefix; use `LOG_LEVEL=debug` for verbose output.

---

## Project structure

```
.
├── Dockerfile
├── docker-compose.yml
├── docker-entrypoint.sh
├── .env.example
├── package.json
├── prisma/
│   ├── schema.prisma
│   └── migrations/
├── src/
│   ├── index.js
│   ├── config.js
│   ├── logger.js
│   ├── core/
│   ├── modules/
│   ├── commands/
│   ├── events/
│   ├── api/
│   └── scripts/registerCommands.js
├── dashboard/
│   ├── src/
│   │   ├── pages/         (11 pages)
│   │   ├── components/
│   │   ├── context/
│   │   ├── hooks/
│   │   └── lib/
│   └── dist/              (built output, served by Express)
└── tests/
```

---

Built for communities that want serious moderation without a pile of bots. **NEXT'S ERA** — one bot, one dashboard, one database.
