# Production image: the NestJS server, which also serves the built web client.
FROM node:20-slim

RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile && pnpm build && chown -R node:node /repo

ENV NODE_ENV=production
USER node
CMD ["sh", "-c", "node apps/server/dist/cli/migrate.js && exec node apps/server/dist/main.js"]
