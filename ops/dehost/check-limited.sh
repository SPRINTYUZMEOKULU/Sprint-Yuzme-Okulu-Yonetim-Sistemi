#!/bin/bash
# Disposable manual build. No production credentials, network listeners or proxy changes.
set -euo pipefail
cd "$(dirname "$0")/../.."
sha=$(git rev-parse HEAD)
test -z "$(git status --porcelain --untracked-files=no)"
name=sprint-qa-${sha:0:10}
awk '/MemAvailable:/ {exit !($2 >= 3145728)}' /proc/meminfo
test "$(df -Pk /var/lib/docker | awk 'NR==2{print $4}')" -ge 8388608
test "$(docker info --format '{{.MemoryLimit}}')" = true
test "$(docker info --format '{{.SwapLimit}}')" = true
git archive "$sha" | docker run --name "$name" -i --user node -w /home/node \
 --memory=2048m --memory-swap=2560m --cpus=1 --pids-limit=180 \
 --cap-drop=ALL --security-opt=no-new-privileges --restart=no \
 -e NEXT_TELEMETRY_DISABLED=1 -e NODE_OPTIONS=--max-old-space-size=1450 \
 node:22-bookworm-slim sh -ec '
 tar -xf -
 npm ci --no-audit --no-fund --ignore-scripts >install.log 2>&1 || { grep -E "^npm error code" install.log; exit 1; }
 echo INSTALL_OK
 npm run typecheck >types.log 2>&1 && echo TYPES_OK || { tail -10 types.log; echo TYPES_FAILED; }
 node --test --test-concurrency=1 tests/*.test.cjs >tests.log 2>&1 && echo TESTS_OK || echo TESTS_FAILED
 grep -E "^# (tests|pass|fail|skipped|cancelled)" tests.log || true
 NEXT_PUBLIC_SUPABASE_URL=https://example.invalid NEXT_PUBLIC_SUPABASE_ANON_KEY=mock-only npm run build >build.log 2>&1 && echo BUILD_OK || { tail -20 build.log; exit 1; }
 grep -q "^# fail 0$" tests.log && ! grep -q "error TS" types.log
'
