#!/usr/bin/env bash
set -euo pipefail

check_dir=$(mktemp -d "${TMPDIR:-/tmp}/buildemics-generation-test.XXXXXX")
pg_bin="${PG_BIN:-$(pg_config --bindir 2>/dev/null || true)}"
container=''
cleanup() {
  if [[ -n $container ]]; then
    docker rm -fv "$container" >/dev/null 2>&1 || true
  elif [[ -x $pg_bin/pg_ctl ]]; then
    "$pg_bin/pg_ctl" -D "$check_dir/data" -m fast -w stop >/dev/null 2>&1 || true
  fi
  rm -rf -- "$check_dir"
}
trap cleanup EXIT

export PGUSER=buildemics PGDATABASE="buildemics_generation_test_$$"
unset PGPASSWORD PGOPTIONS PGSERVICE
if [[ -x $pg_bin/initdb && -f $(pg_config --sharedir)/extension/vector.control ]]; then
  "$pg_bin/initdb" -D "$check_dir/data" -U "$PGUSER" --auth=trust > "$check_dir/init.log"
  "$pg_bin/pg_ctl" -D "$check_dir/data" -l "$check_dir/postgres.log" -o "-c listen_addresses='' -k $check_dir" -w start
  export PGHOST="$check_dir" PGPORT=5432
  "$pg_bin/createdb"
else
  export PGPASSWORD=$(node -p 'require("node:crypto").randomBytes(24).toString("hex")')
  container=$(docker run --rm -d -p 127.0.0.1::5432     -e POSTGRES_USER="$PGUSER" -e POSTGRES_DB="$PGDATABASE" -e POSTGRES_PASSWORD="$PGPASSWORD"     pgvector/pgvector:0.8.7-pg16-bookworm)
  export PGHOST=127.0.0.1 PGPORT
  PGPORT=$(docker port "$container" 5432/tcp | cut -d : -f 2)
  for attempt in {1..80}; do
    if psql -Xq -c 'SELECT 1' >/dev/null 2>&1; then break; fi
    if [[ $attempt == 80 ]]; then echo 'Temporary pgvector database did not start.' >&2; exit 1; fi
    sleep 0.25
  done
fi

migration_args=()
for migration in db/migrations/*.sql; do migration_args+=(-f "$migration"); done
psql -Xq -v ON_ERROR_STOP=1 --single-transaction "${migration_args[@]}"
node test/generation.integration.mjs
