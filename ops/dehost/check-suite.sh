#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
sha=$(git rev-parse HEAD)
test -z "$(git status --porcelain --untracked-files=no)"
test "$(awk '/MemAvailable:/ {print $2}' /proc/meminfo)" -ge 3145728
test "$(df -Pk /var/lib/docker | awk 'NR==2{print $4}')" -ge 8388608
test "$(docker info --format '{{.MemoryLimit}}')" = true
test "$(docker info --format '{{.SwapLimit}}')" = true
git archive "$sha" | docker run --name sprint-check-${sha:0:10} -i --user node -w /home/node \
 --memory=2048m --memory-swap=2560m --cpus=1 --pids-limit=180 \
 --cap-drop=ALL --security-opt=no-new-privileges --restart=no \
 -e NEXT_TELEMETRY_DISABLED=1 -e NODE_OPTIONS=--max-old-space-size=1450 \
 node:22-bookworm-slim sh -ec '
 tar -xf -
 npm ci --no-audit --no-fund --ignore-scripts >install.log 2>&1 || { grep -E "^npm error code" install.log; exit 1; }
 echo INSTALL_OK
 rc=0
 node --test --test-force-exit --test-concurrency=2 --test-timeout=60000 tests/*.test.cjs >tests.log 2>&1 || rc=$?
 grep -E "^# (tests|pass|fail|skipped|cancelled)|^not ok " tests.log | cut -c 1-86
 exit "$rc"
'
