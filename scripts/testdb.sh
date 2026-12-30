#!/bin/sh
# Run one command with a fresh local Postgres, e.g. sh scripts/testdb.sh npm test
set -eu
if [ "$#" -eq 0 ]; then
  echo 'Usage: sh scripts/testdb.sh npm test' >&2
  exit 1
fi
unset DATABASE_URL
token=$(node -p "require('node:crypto').randomBytes(16).toString('hex')")
id=$(docker run --rm -d -p 127.0.0.1::5432 \
  -e POSTGRES_USER="gb_$token" -e POSTGRES_PASSWORD="$token" \
  -e POSTGRES_DB=glassbound_test postgres:16)
trap 'docker rm -f "$id" >/dev/null' EXIT
trap 'exit 1' INT TERM HUP
port=$(docker port "$id" 5432/tcp)
export GLASSBOUND_TEST_PORT=${port##*:} GLASSBOUND_TEST_TOKEN="$token"
for attempt in $(seq 1 60); do
  if docker exec "$id" pg_isready -h 127.0.0.1 -U "gb_$token" -d glassbound_test >/dev/null; then
    "$@"
    exit 0
  fi
  sleep 1
done
echo 'Test Postgres did not start' >&2
exit 1
