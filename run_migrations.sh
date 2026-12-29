#!/bin/sh
# Apply the shim and every migration to a fresh local database.
set -e
DB=${1:-schoolhub_test}
su postgres -c "dropdb --if-exists $DB" && su postgres -c "createdb $DB"
for f in tests/local_supabase_shim.sql supabase/migrations/*.sql; do
  su postgres -c "psql -q -v ON_ERROR_STOP=1 -d $DB -f $f" || { echo "FAILED: $f"; exit 1; }
done
echo "migrations applied to $DB"
