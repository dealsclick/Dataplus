#!/usr/bin/env bash
# Run inside a disposable PostgreSQL 18 instance with local socket access.
set -euo pipefail

repo_dir="$(cd "$(dirname "$0")/.." && pwd)"
test_dir="$(mktemp -d)"
trap 'rm -rf -- "$test_dir"' EXIT
export DATAPLUS_APP_DIR="$test_dir" DATAPLUS_BACKUP_DIR="$test_dir/backups"
export DATAPLUS_POSTGRES_DATABASE=backup_fixture DATAPLUS_POSTGRES_CONTAINER=backup_fixture
export DATAPLUS_MAINTENANCE_LOCK_FILE="$test_dir/maintenance.lock"
export DATAPLUS_BACKUP_RESERVE_MIB=1 DATAPLUS_BACKUP_RETENTION_COUNT=1
export PATH="$test_dir:$PATH"
mkdir "$DATAPLUS_BACKUP_DIR"

# Use the real PostgreSQL programs via the isolated instance's Unix socket.
fixture_docker() {
  [[ "$1" == exec ]]
  shift
  if [[ "$1" == -i ]]; then shift; fi
  [[ "$1" == backup_fixture ]]
  shift
  if [[ "$1" == nice ]]; then shift 3; fi
  if [[ "$1" == pg_dump && "${BACKUP_TEST_FAIL:-}" == 1 ]]; then
    printf 'incomplete dump'
    exit 17
  fi
  if [[ "$1" == pg_dump && "${BACKUP_TEST_FAIL:-}" == truncated ]]; then
    # Match docker exec's non-seekable stdout, without a trailing rewritten TOC.
    "$@" | cat > "$DATAPLUS_APP_DIR/test.dump"
    # A readable table of contents, but an incomplete data block.
    head -c -12 "$DATAPLUS_APP_DIR/test.dump"
    exit 0
  fi
  if [[ "$1" == pg_dump ]]; then
    "$@" | cat
    return
  fi
  exec "$@"
}
{
  printf '#!/usr/bin/env bash\nset -euo pipefail\n'
  declare -f fixture_docker
  printf 'fixture_docker "$@"\n'
} > "$test_dir/docker"
chmod +x "$test_dir/docker"

createdb -U postgres backup_fixture
createdb -U postgres restore_fixture
psql -X -v ON_ERROR_STOP=1 -U postgres -d backup_fixture -qc \
  "CREATE TABLE shipment (id integer PRIMARY KEY); INSERT INTO shipment SELECT generate_series(1,5000);"

backup="$repo_dir/scripts/backup-postgres.sh"
older="$DATAPLUS_BACKUP_DIR/dataplus-postgres-20200101-000000.dump"
printf 'prior dump\n' > "$older"
sha256sum "$older" > "$older.sha256"
touch -d '3 days ago' "$older" "$older.sha256"

partial="$DATAPLUS_BACKUP_DIR/.dataplus-postgres-20200101-000000.partial.aB3456"
touch "$partial" "$partial.sha256"
(
  flock -x 8
  if bash "$backup" --check; then exit 1; fi
  [[ -e "$partial" && -e "$partial.sha256" ]]
) 8>>"$DATAPLUS_MAINTENANCE_LOCK_FILE"
if bash "$backup" --check; then exit 1; fi
[[ ! -e "$partial" && ! -e "$partial.sha256" ]]
touch "$partial"
if BACKUP_TEST_FAIL=1 bash "$backup"; then exit 1; fi
if BACKUP_TEST_FAIL=truncated bash "$backup"; then exit 1; fi
history="$DATAPLUS_BACKUP_DIR/history/runs.tsv"
grep -q $'\tinterrupted\tcleanup\t' "$history"
grep -q $'\tfailed\tdump\t' "$history"
grep -q $'\tfailed\tvalidation\t' "$history"
[[ -s "$older" && -s "$older.sha256" ]]
test "$(find "$DATAPLUS_BACKUP_DIR" -maxdepth 1 -type f | wc -l)" -eq 2

if DATAPLUS_BACKUP_RESERVE_MIB=9999999 bash "$backup"; then exit 1; fi
grep -q $'\tskipped\tdisk\t' "$history"
[[ -s "$older" && -s "$older.sha256" ]]
test "$(find "$DATAPLUS_BACKUP_DIR" -maxdepth 1 -type f | wc -l)" -eq 2

bash "$backup"
bash "$backup" --check
grep -q $'\trunning\tvalidation\t' "$history"
grep -q $'\trunning\tchecksum\t' "$history"
grep -q $'^20200101-000000\tremoved\tretention\t' "$history"
grep -q $'\tcompleted\tverified\t' "$history"
test "$(tail -1 "$history" | cut -f5)" = "$(stat -c %s "$DATAPLUS_BACKUP_DIR"/*.dump)"
if grep -q '/' "$history"; then exit 1; fi
[[ ! -e "$older" && ! -e "$older.sha256" ]]
test "$(find "$DATAPLUS_BACKUP_DIR" -maxdepth 1 -type f | wc -l)" -eq 2
sha256sum --check "$DATAPLUS_BACKUP_DIR"/*.sha256
pg_restore -U postgres --exit-on-error -d restore_fixture "$DATAPLUS_BACKUP_DIR"/*.dump
test "$(psql -X -U postgres -d restore_fixture -Atqc 'SELECT count(*) FROM shipment')" = 5000
echo 'Verified backup, restore, failure cleanup, retention, and disk guard.'
