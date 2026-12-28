#!/usr/bin/env bash
set -euo pipefail
# Explicit operator-provided environment only. No secret-file scraping or global kills.
cd "$(dirname "$0")/.."
: "${POSTGRES_URL:?Set pooled disposable test database URL}"
: "${AUTH_SECRET:?Set dedicated test AUTH_SECRET}"
: "${TEST_DB_NAME:?Set disposable database name}"
[[ "$TEST_DB_NAME" =~ ^citable_ops_test_[a-z0-9_]+$ ]] || { echo 'Disposable test name required' >&2; exit 1; }
[[ "$POSTGRES_URL" == *"-pooler."*"/$TEST_DB_NAME?"* || "$POSTGRES_URL" == *"-pooler."*"/$TEST_DB_NAME" ]] || { echo 'Pooled URL must name the explicit test database' >&2; exit 1; }
export DATABASE_URL="$POSTGRES_URL"
log=$(mktemp)
# Own process group only; never terminate unrelated development workers.
setsid ./node_modules/.bin/next dev --hostname 127.0.0.1 -p 3999 >"$log" 2>&1 &
pid=$!
cleanup() { kill -- "-$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; rm -f "$log"; }
trap cleanup EXIT
ready=0
for ((i=0;i<30;i++)); do
  kill -0 "$pid" 2>/dev/null || { echo 'Dedicated app failed to start (log withheld)' >&2; exit 1; }
  if curl -fsS --max-time 3 http://127.0.0.1:3999/api/health | node -e 'let s="";process.stdin.on("data",c=>s+=c);process.stdin.on("end",()=>{try{const d=JSON.parse(s);process.exit(d.status==="alive"&&d.database==="reachable"&&d.schema==="present"?0:1)}catch{process.exit(1)}})' >/dev/null 2>&1; then ready=1; break; fi
  sleep 2
done
[[ "$ready" == 1 ]] || { echo 'Dedicated app readiness failed' >&2; exit 1; }
TEST_BASE_URL=http://127.0.0.1:3999 TEST_AUTH_SECRET="$AUTH_SECRET" ./node_modules/.bin/tsx --test tests/two-tenant-acceptance.test.ts
