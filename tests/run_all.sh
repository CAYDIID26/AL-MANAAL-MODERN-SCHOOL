#!/bin/sh
# Run from the repository root on a machine with PostgreSQL 16:
#   sudo sh tests/run_all.sh
set -e
./run_migrations.sh schoolhub_test
su postgres -c "psql -q -d schoolhub_test -f tests/sql/workflows.sql"
./tests/concurrency.sh
