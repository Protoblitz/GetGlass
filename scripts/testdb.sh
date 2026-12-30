#!/bin/sh
# Throwaway local Postgres for tests: prints its DATABASE_URL.
set -e
B=/usr/lib/postgresql/16/bin; D=${1:-/tmp/study-pg}; P=${2:-54329}
if [ ! -d "$D" ]; then mkdir -p "$D"; chown postgres "$D"; su postgres -c "$B/initdb -D $D -A trust -U postgres" >/dev/null; fi
su postgres -c "$B/pg_ctl -D $D -o '-p $P -k /tmp' -l $D/log -w start" >/dev/null 2>&1 || true
echo "postgres://postgres@127.0.0.1:$P/postgres"
