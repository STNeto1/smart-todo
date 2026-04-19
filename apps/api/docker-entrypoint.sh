#!/bin/sh
set -e
cd /app/apps/api
pnpm exec drizzle-kit migrate
exec node dist/src/main.js
