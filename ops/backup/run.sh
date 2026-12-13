#!/usr/bin/env bash
set -euo pipefail
umask 077

: "${PGDATABASE:?Set the SprintOS database name}"
: "${PGHOST:?Set the SprintOS database host}"
: "${BACKUP_STORAGE_SOURCE:?Set the rclone source for SprintOS Storage}"
: "${RESTIC_REPOSITORY:?Set the encrypted backup destination}"
: "${RESTIC_PASSWORD_FILE:?Set the repository password file}"

# PrivateTmp isolates each service run. Only publish a snapshot once all reads succeed.
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT
cd "$stage"
pg_dump --no-password --format=custom --file=database.dump
pg_restore --list database.dump > /dev/null
mkdir objects
rclone copy "$BACKUP_STORAGE_SOURCE" objects
restic backup --tag sprintos database.dump objects
