FROM node:22-bookworm-slim AS build

WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY shared/package.json shared/
RUN npm ci --workspace @buildemics/api --include-workspace-root

COPY shared/*.d.ts shared/
COPY apps/api/tsconfig.json apps/api/
COPY apps/api/src apps/api/src
COPY apps/api/scripts/*.ts apps/api/scripts/
RUN npm run build --workspace @buildemics/api \
    && npm prune --omit=dev --workspace @buildemics/api

FROM node:22-bookworm-slim

ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/node_modules node_modules
COPY --from=build --chown=node:node /app/shared/package.json shared/
COPY --from=build --chown=node:node /app/apps/api/package.json apps/api/
COPY --from=build --chown=node:node /app/apps/api/dist apps/api/dist
COPY --chown=node:node apps/api/db/migrations apps/api/db/migrations

USER node
EXPOSE 4000
CMD ["node", "--enable-source-maps", "apps/api/dist/src/server.js"]
