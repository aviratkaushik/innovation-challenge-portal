#!/bin/sh
# Starts the whole portal for local use: checks the database, then runs the API (port 4000) and the
# website (port 5173) together. Press Ctrl+C once to stop both.
cd "$(dirname "$0")/.." || exit 1

PG_BIN=/opt/homebrew/opt/postgresql@16/bin
if [ -x "$PG_BIN/pg_isready" ] && ! "$PG_BIN/pg_isready" -q; then
  echo "Starting PostgreSQL..."
  brew services start postgresql@16 >/dev/null
  sleep 2
fi

echo "API:     http://localhost:4000"
echo "Website: http://localhost:5173   (open this one)"
echo "Press Ctrl+C to stop."

trap 'kill 0' INT TERM
npm run dev:server &
npm run dev:client &
wait
