#!/usr/bin/env bash
# Rebuilds the GO IRL schema in an empty local PostgreSQL database and checks it.
# Connection comes from the standard PG* variables. The target database must be new and empty.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
baseline_version=20261230170000

case "${PGHOST:-}" in
  localhost|127.0.0.1|/*) ;;
  *) echo "BLOCKED: rebuild runs only against a local PostgreSQL server" >&2; exit 1 ;;
esac

run() { PGOPTIONS='-c search_path=public,extensions -c client_min_messages=warning' psql -qX -v ON_ERROR_STOP=1 "$@"; }

run -f "$root/scripts/supabase-rebuild/platform-stub.sql"
run -f "$root/supabase/baseline/production_schema.sql"

applied=0
for file in "$root"/supabase/migrations/*.sql; do
  version="$(basename "$file" | grep -oE '^[0-9]+')"
  if [ "${#version}" -eq 14 ] && [ "$version" -gt "$baseline_version" ]; then
    echo "applying $(basename "$file")"
    # pg_cron and pg_net are replaced by the platform stand-in.
    sed -E '/create extension if not exists "?(pg_cron|pg_net)/Id' "$file" | run
    applied=$((applied + 1))
  fi
done

run -c begin -f "$root/scripts/supabase-rebuild/smoke.sql" -c rollback
echo "Supabase rebuild PASS (baseline $baseline_version, $applied newer migrations)."
