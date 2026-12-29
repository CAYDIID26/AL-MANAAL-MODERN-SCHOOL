# SchoolHub database (PostgreSQL / Supabase)

Backend for the Al Manaal Modern School system: a relational schema with
row-level security, audited business functions and reporting views. The
browser app keeps its interface; only its data layer talks to this database.

## Contents
- `supabase/migrations/` — apply in order (Supabase CLI `supabase db push`, or paste each into the SQL editor):
  1. `…0100_core_schema.sql` — 40 tables: schools, campuses, years, terms, roles, people, students, guardians, classes, enrollments, attendance, exams, marks, fees, invoices, payments, ledger, HR, payroll, announcements, audit log.
  2. `…0200_security.sql` — permission helpers, row-level security on every table, audit triggers, guards on posted money and approved marks.
  3. `…0300_functions_views.sql` — admit, transfer, status change, post/cancel invoice, record/reverse payment, exam submit/approve/publish, mark correction, leave decisions, account status, dashboard; views for balances, finance summary, report cards.
  4. `…0400_roles_seed.sql` — 13 standard roles with their rights; `create_school()` for the platform owner.
- `tests/` — `run_all.sh` applies everything to a local PostgreSQL 16 and runs 66 workflow and permission checks plus a 20-cashier concurrency test. Latest results: `tests/RESULTS-*.txt`.
- `ops/backup.sh` — `pg_dump` backup and restore commands.

## Rules the database enforces
- Every row belongs to one school; users see only their school, and campus-scoped roles only their campus.
- Teachers (class-scoped roles) reach only the classes they teach or lead.
- Parents see only their linked children; students only themselves; both see results only after publication.
- Salaries only for payroll rights (and each person's own); health notes only for the health right.
- Receipt, invoice and admission numbers come from locked counters: no duplicates.
- Posted invoices, payments and ledger entries cannot be edited or deleted; they are cancelled or reversed with a reason.
- Marks lock when an exam is submitted; approval and publishing need the approve right; corrections need a reason.
- Students are never deleted; transfers add an enrollment row so history stays.
- Every change is written to `audit_log`, which no client can change.

## Secrets
The browser gets only the project URL and the anon key. The service-role key
and database URL stay in Supabase Edge Function secrets or CI secrets, never in
this repository.
