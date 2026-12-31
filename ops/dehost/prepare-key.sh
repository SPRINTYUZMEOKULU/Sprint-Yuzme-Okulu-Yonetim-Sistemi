#!/bin/bash
set -euo pipefail
umask 077
test "$(id -u)" = 0
key=/etc/sprintos/github-read
mkdir -p /etc/sprintos
if [[ ! -e "$key" && ! -e "$key.pub" ]]; then
  ssh-keygen -q -t ed25519 -N '' -C sprintos-dehost-read -f "$key"
fi
test -s "$key" && test -s "$key.pub"
cat "$key.pub"
