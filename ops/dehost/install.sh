#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
test "$(id -u)" = 0
for bin in git docker python3 curl flock systemctl; do command -v "$bin" >/dev/null; done
d=/opt/sprintos-release
install -d -m 700 "$d" /var/lib/sprintos-release
install -m 700 run "$d/run"
install -m 600 Dockerfile "$d/Dockerfile"
install -m 644 sprintos-release.{service,timer} /etc/systemd/system/
systemctl daemon-reload
"$d/run" check
docker buildx version >/dev/null
if ! docker buildx inspect sprintos-limited >/dev/null 2>&1; then
 docker buildx create --driver docker-container --name sprintos-limited --driver-opt memory=5g,cpu-period=100000,cpu-quota=200000
fi
systemctl start sprintos-release.service
systemctl enable --now sprintos-release.timer
