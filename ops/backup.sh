#!/bin/sh
# Daily logical backup of the production database (in addition to Supabase's
# own daily backups on the Pro plan). Needs the database connection string in
# SUPABASE_DB_URL, kept outside the repository (e.g. a GitHub Actions secret).
#   SUPABASE_DB_URL=postgresql://... sh ops/backup.sh
set -e
: "${SUPABASE_DB_URL:?set SUPABASE_DB_URL}"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
pg_dump "$SUPABASE_DB_URL" --schema=public --no-owner --format=custom --file="backup-$stamp.dump"
echo "wrote backup-$stamp.dump"
# Restore into an EMPTY database (never over production):
#   pg_restore --no-owner --dbname "$RESTORE_DB_URL" backup-<stamp>.dump
