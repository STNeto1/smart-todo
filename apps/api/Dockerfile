FROM node:20-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

RUN corepack enable && corepack prepare pnpm@10.33.0 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/api/package.json ./apps/api/

RUN pnpm install --frozen-lockfile --filter api...

COPY apps/api ./apps/api

RUN chmod +x ./apps/api/docker-entrypoint.sh

RUN pnpm --filter api build

ENV NODE_ENV=production
EXPOSE 4000

ENTRYPOINT ["/app/apps/api/docker-entrypoint.sh"]
