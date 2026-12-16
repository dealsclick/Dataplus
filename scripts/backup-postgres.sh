#!/usr/bin/env bash
set -euo pipefail
umask 077

APP_DIR="${DATAPLUS_APP_DIR:-/root/dataplus}"
BACKUP_DIR="${DATAPLUS_BACKUP_DIR:-$APP_DIR/backups}"
# These custom dumps are large on the production catalog. Keep a small, complete
# recovery set by default instead of retaining a month of daily copies on-disk.
RETENTION_COUNT="${DATAPLUS_BACKUP_RETENTION_COUNT:-3}"
RESERVE_MIB="${DATAPLUS_BACKUP_RESERVE_MIB:-20480}"
CONTAINER="${DATAPLUS_POSTGRES_CONTAINER:-dataplus-postgres}"
DATABASE="${DATAPLUS_POSTGRES_DATABASE:-dataplus}"
USER="${DATAPLUS_POSTGRES_USER:-postgres}"
MAINTENANCE_LOCK_FILE="${DATAPLUS_MAINTENANCE_LOCK_FILE:-/var/lock/dataplus-maintenance.lock}"
MAINTENANCE_LOCK_TIMEOUT_SECONDS="${DATAPLUS_BACKUP_LOCK_TIMEOUT_SECONDS:-1800}"

if [[ ! "$RETENTION_COUNT" =~ ^[1-9][0-9]{0,2}$ || ! "$RESERVE_MIB" =~ ^[1-9][0-9]{0,6}$ ]]; then
  echo "Invalid DataPlus backup retention or disk reserve." >&2
  exit 1
fi

alert() {
  printf '%s %s\n' "$(date -u +%FT%TZ)" "$1" >&2
  logger -p daemon.err -t dataplus-postgres-backup -- "$1" || true
}

completed_dumps() {
  find "$BACKUP_DIR" -regextype posix-extended -maxdepth 1 -type f \
    -regex '.*/dataplus-postgres-[0-9]{8}-[0-9]{6}\.dump' "$@"
}

available_kib() {
  df -Pk -- "$BACKUP_DIR" | awk 'END {print $4}'
}

# Only this metadata directory is mounted read-only by the web service. Keep
# log text, paths, checksums and archive contents out of the event stream.
record_run() {
  if ! (mkdir -p -- "$BACKUP_DIR/history" &&
    printf '%s\t%s\t%s\t%s\t%s\n' "$1" "$2" "$3" "$(date -u +%FT%TZ)" "${4:-0}" >> "$BACKUP_DIR/history/runs.tsv"); then
    alert "Could not record DataPlus backup history for $1."
  fi
}

# Only private files made by mktemp below. The lock excludes both a live
# dump and its validation pass, including when the host was just restarted.
clean_abandoned_partials() {
  find "$BACKUP_DIR" -regextype posix-extended -maxdepth 1 -type f -links 1 \
    -regex '.*/\.dataplus-postgres-[0-9]{8}-[0-9]{6}\.partial\.[a-zA-Z0-9]{6}(\.sha256)?' \
    -delete -printf '%f %s\n' |
    while read -r name bytes; do
      printf 'Removed abandoned backup fragment %s (%s bytes)\n' "$name" "$bytes"
      if [[ "$name" =~ ^\.dataplus-postgres-([0-9]{8}-[0-9]{6})\.partial\.[a-zA-Z0-9]{6}$ ]]; then
        record_run "${BASH_REMATCH[1]}" interrupted cleanup
      fi
    done
}

exec 9>>"$MAINTENANCE_LOCK_FILE"
if [[ "${1:-}" == --check ]]; then
  if flock -n 9; then
    if [[ -d "$BACKUP_DIR" ]]; then clean_abandoned_partials; fi
    flock -u 9
  fi
  failed=0
  free_kib="$(available_kib)"
  if (( free_kib < 2 * RESERVE_MIB * 1024 )); then
    alert "DataPlus backup disk has less than $((2 * RESERVE_MIB)) MiB free."
    failed=1
  fi
  recent="$(completed_dumps -mmin -1440 -print)"
  while IFS= read -r dump; do
    if [[ -n "$dump" && -s "$dump" && -s "$dump.sha256" ]]; then
      exit "$failed"
    fi
  done <<< "$recent"
  alert "No completed DataPlus PostgreSQL backup in the last 24 hours."
  exit 1
fi

if ! flock -w "$MAINTENANCE_LOCK_TIMEOUT_SECONDS" 9; then
  record_run "$(date -u +%Y%m%d-%H%M%S)" skipped lock
  echo "A DataPlus deployment or another database backup still owns $MAINTENANCE_LOCK_FILE." >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
BACKUP_DIR="$(cd "$BACKUP_DIR" && pwd -P)"
cd "$APP_DIR"

clean_abandoned_partials

free_kib="$(available_kib)"
reserve_kib=$((RESERVE_MIB * 1024))
STAMP="$(date -u +%Y%m%d-%H%M%S)"
if (( free_kib < 2 * reserve_kib )); then
  record_run "$STAMP" skipped disk
  alert "DataPlus PostgreSQL backup skipped. Free $((free_kib / 1024)) MiB, required $((2 * RESERVE_MIB)) MiB."
  exit 1
fi

OUT="$BACKUP_DIR/dataplus-postgres-$STAMP.dump"
if [[ -e "$OUT" || -e "$OUT.sha256" ]]; then
  alert "A DataPlus backup already exists for $STAMP."
  exit 1
fi
PARTIAL="$(mktemp "$BACKUP_DIR/.dataplus-postgres-$STAMP.partial.XXXXXX")"
phase=dump

cleanup() {
  local status=$?
  rm -f -- "$PARTIAL" "$PARTIAL.sha256"
  if [[ ! -e "$OUT" ]]; then
    rm -f -- "$OUT.sha256"
  fi
  if (( status != 0 )); then
    record_run "$STAMP" failed "$phase"
    alert "DataPlus PostgreSQL backup failed for $STAMP during $phase (exit $status). See the backup log."
  fi
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

# Bash's file size limit caps a runaway dump without touching existing backups.
echo "Starting DataPlus PostgreSQL backup $STAMP."
record_run "$STAMP" running dump
(
  ulimit -f "$((free_kib - reserve_kib))"
  exec nice -n 10 docker exec "$CONTAINER" nice -n 10 pg_dump \
    -U "$USER" -d "$DATABASE" --format=custom --compress=9 --no-owner --no-acl
) > "$PARTIAL"
phase=validation
test -s "$PARTIAL"
# --list alone succeeds for an archive whose table data was cut short.
# Decode every block without connecting to or changing a database.
echo "$(date -u +%FT%TZ) Checking all archive data for $STAMP."
record_run "$STAMP" running validation
nice -n 10 docker exec -i "$CONTAINER" nice -n 10 pg_restore --exit-on-error --file=/dev/null < "$PARTIAL"
phase=checksum
record_run "$STAMP" running checksum
checksum="$(nice -n 10 sha256sum -- "$PARTIAL")"
printf '%s  %s\n' "${checksum%% *}" "$OUT" > "$PARTIAL.sha256"
phase=publishing
mv -- "$PARTIAL.sha256" "$OUT.sha256"
mv -- "$PARTIAL" "$OUT"

# Only completed dump/checksum pairs count toward retention.
phase=retention
completed_dumps -printf '%T@ %p\n' \
  | sort -nr \
  | cut -d' ' -f2- \
  | { kept=0; while IFS= read -r old_dump; do
      [[ -s "$old_dump" && -s "$old_dump.sha256" ]] || continue
      kept=$((kept + 1))
      if (( kept > RETENTION_COUNT )); then
        rm -f -- "$old_dump.sha256" "$old_dump"
        old_stamp="${old_dump##*/dataplus-postgres-}"
        record_run "${old_stamp%.dump}" removed retention
      fi
    done
  }

bytes="$(stat -c %s "$OUT")"
record_run "$STAMP" completed verified "$bytes"
echo "$(date -u +%FT%TZ) Completed DataPlus PostgreSQL backup $STAMP ($bytes bytes)."
