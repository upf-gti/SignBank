#!/bin/sh
set -e

echo "Running database migrations..."
npx prisma migrate deploy

if [ "$SEED_DB" = "true" ]; then
  echo "Seeding database..."
  # Built images ship the compiled seed and no TypeScript tooling.
  if [ -f dist/prisma/seed.js ]; then
    node dist/prisma/seed.js
  else
    npx prisma db seed
  fi
fi

exec "$@"
