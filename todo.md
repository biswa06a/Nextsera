# NEXT'S ERA — Build Plan

## Phase 1 — Foundation
- [x] Scaffold project (package.json, env, gitignore, folder structure)
- [x] Prisma schema + migration + seed defaults
- [x] Config, logger, db layer, settings cache
- [x] Command handler, event handler, interaction router, error handler
- [x] Permission system (hierarchy, protected roles, bot owner)
- [x] Logging service (DB + Discord channel routing)
- [x] Scheduler for expiring punishments / giveaways / temp roles

## Phase 2 — Core modules
- [x] Moderation commands (13) + case IDs + temp punishments + thresholds
- [x] AutoMod (spam, dupes, mentions, invites, bad words, raid, new accounts, lockdown)
- [x] Welcome / goodbye / autoroles / verification
- [x] Role management (add/remove/create/delete/info/list/autorole/reaction/button/menu)
- [x] Channel management (create/delete/rename/lock/unlock/slowmode/clone/category)

## Phase 3 — Engagement & utility
- [x] Giveaway system (create/end/reroll/list/edit, buttons, recovery, secure winners)
- [x] Ticket system (panel, create, claim, close, reopen, transcript, delete, logs)
- [x] Utility commands (13) incl. interactive /help

## Phase 4 — Dashboard
- [x] Express API + Discord OAuth2 + session cookies + rate limiting + validation
- [x] API routes for all modules with guild-scoped authorization
- [x] React + Vite + Tailwind dashboard (11 pages, dark neon theme)
- [x] Build dashboard and serve from Express

## Phase 5 — Verification & delivery
- [x] Unit tests (automod, permissions, giveaways, tokens, placeholders, API)
- [x] Dockerfile, docker-compose.yml, README, deployment & backup docs
- [x] Smoke test: boot bot in dry-run mode, migrate DB, build dashboard
