#!/usr/bin/env sh
# Runtime entrypoint for the e2e container (Dockerfile.e2e).
# Waits for Postgres, applies migrations, seeds an admin + cards, starts the
# server, then runs the Playwright three-context acceptance test.
set -e

export DATABASE_URL="${DATABASE_URL:-postgres://cardgame:cardgame@db:5432/cardgame}"
export PORT=3000

echo "Waiting for Postgres…"
while ! pg_isready -h db -p 5432 -U cardgame >/dev/null 2>&1; do sleep 1; done
echo "Postgres reachable"

echo "Migrating…"
pnpm --filter @cardgame/server db:migrate

echo "Seeding admin + cards…"
# admin:create fails with a duplicate-key error when the DB volume already has
# the admin (persisted anonymous volume across re-runs). Treat that as "already
# seeded" and keep going; fail loudly on any other error.
if ! pnpm --filter @cardgame/server admin:create admin admin-haslo >/tmp/admin-seed.log 2>&1; then
  if grep -q "admins_username_key" /tmp/admin-seed.log; then
    echo "Admin already exists — skipping."
  else
    cat /tmp/admin-seed.log
    exit 1
  fi
fi
pnpm --filter @cardgame/server cards:import

echo "Starting server…"
node apps/server/dist/main.js &
SERVER_PID=$!
trap 'kill $SERVER_PID 2>/dev/null || true' EXIT

# Wait for the server to accept HTTP.
for i in $(seq 1 30); do
  if curl -sf http://127.0.0.1:3000/api/health >/dev/null 2>&1; then break; fi
  sleep 1
done

echo "Running Playwright e2e…"
cd apps/web
MY_API_URL="http://127.0.0.1:3000/api" \
MY_WEB_URL="http://127.0.0.1:3000" \
pnpm exec playwright test --reporter=line

echo "E2E done."