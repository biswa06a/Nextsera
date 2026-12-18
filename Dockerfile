# syntax=docker/dockerfile:1

# ── Stage 1: build the React dashboard ────────────────────────────────────────
FROM node:20-bookworm-slim AS dashboard-builder

WORKDIR /app/dashboard

COPY dashboard/package.json dashboard/package-lock.json* ./
RUN npm ci --no-audit --no-fund

COPY dashboard/ ./
RUN npm run build

# ── Stage 2: runtime ──────────────────────────────────────────────────────────
FROM node:20-bookworm-slim AS runtime

ENV NODE_ENV=production
WORKDIR /app

# Prisma's query engine needs OpenSSL; curl is used by the container healthcheck.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl curl \
  && rm -rf /var/lib/apt/lists/*

# Install production dependencies first (postinstall runs `prisma generate`,
# so the Prisma schema must be present before `npm ci`).
COPY package.json package-lock.json* ./
COPY prisma ./prisma
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

# Application source
COPY src ./src

# Built dashboard, served by Express from dashboard/dist
COPY --from=dashboard-builder /app/dashboard/dist ./dashboard/dist

COPY docker-entrypoint.sh ./docker-entrypoint.sh
RUN chmod +x ./docker-entrypoint.sh

# Run as the unprivileged user shipped with the base image
RUN chown -R node:node /app
USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS http://127.0.0.1:${API_PORT:-3000}/api/health || exit 1

ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["node", "src/index.js"]
