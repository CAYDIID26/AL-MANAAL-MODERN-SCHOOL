-- SchoolHub / Al Manaal Modern School: core relational schema.
-- One school = one tenant; campuses belong to a school. Every row that holds
-- school data carries school_id (and campus_id where records are campus-scoped)
-- so row-level security can isolate tenants and campuses.

create extension if not exists pgcrypto;

-- ---------- enums ----------
create type perm_action    as enum ('view','create','edit','delete','approve','export','print');
create type account_status as enum ('active','disabled');
create type student_status as enum ('applicant','active','graduated','transferred','withdrawn','suspended');
create type att_status     as enum ('present','absent','late','excused','sick');
create type exam_status    as enum ('draft','submitted','approved','published');
create type doc_status     as enum ('draft','posted','cancelled');
create type pay_status     as enum ('posted','reversed');
create type pay_method     as enum ('cash','bank_transfer','evc_plus','zaad','sahal','edahab','other');
create type leave_status   as enum ('pending','approved','rejected');

-- ---------- school, campuses, calendar ----------
create table schools (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique check (code ~ '^[A-Z0-9]{3,12}$'),
  name        text not null check (length(trim(name)) > 1),
  logo_path   text,
  phone       text, email text, address text,
  currency    char(3) not null default 'USD',
  timezone    text not null default 'Africa/Mogadishu',
  locale      text not null default 'en' check (locale in ('en','so')),
  created_at  timestamptz not null default now()
);

create table campuses (
  id         uuid primary key default gen_random_uuid(),
  school_id  uuid not null references schools on delete restrict,
  code       text not null check (code ~ '^[A-Z0-9]{2,10}$'),
  name       text not null,
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  unique (school_id, code),
  unique (school_id, id)
);

create table academic_years (
  id         uuid primary key default gen_random_uuid(),
  school_id  uuid not null references schools on delete restrict,
  name       text not null,
  starts_on  date not null,
  ends_on    date not null check (ends_on > starts_on),
  is_current boolean not null default false,
  unique (school_id, name)
);
create unique index one_current_year on academic_years (school_id) where is_current;

create table terms (
  id               uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references academic_years on delete restrict,
  name             text not null,
  starts_on        date not null,
  ends_on          date not null check (ends_on > starts_on),
  unique (academic_year_id, name)
);

-- ---------- people, roles, permissions ----------
create table roles (
  id        uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools on delete cascade,
  key       text not null check (key ~ '^[a-z_]{3,30}$'),
  name      text not null,
  is_system boolean not null default false,
  unique (school_id, key)
);

create table role_permissions (
  role_id uuid not null references roles on delete cascade,
  module  text not null check (module ~ '^[a-z_]{2,20}$'),
  action  perm_action not null,
  primary key (role_id, module, action)
);

-- One profile per signed-in person (auth.users is Supabase Auth).
create table profiles (
  user_id    uuid primary key references auth.users on delete cascade,
  school_id  uuid not null references schools on delete restrict,
  full_name  text not null,
  phone      text,
  status     account_status not null default 'active',
  must_change_password boolean not null default true,
  created_at timestamptz not null default now()
);

-- campus_id null = every campus of the school.
create table user_roles (
  id        bigserial primary key,
  user_id   uuid not null references profiles on delete cascade,
  role_id   uuid not null references roles on delete cascade,
  campus_id uuid references campuses on delete cascade,
  unique (user_id, role_id, campus_id)
);
create unique index user_roles_all_campus on user_roles (user_id, role_id) where campus_id is null;

create table login_history (
  id         bigserial primary key,
  user_id    uuid not null references profiles on delete cascade,
  at         timestamptz not null default now(),
  user_agent text
);

-- ---------- staff ----------
create table departments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools on delete restrict,
  name text not null, unique (school_id, name)
);

create table staff (
  id            uuid primary key default gen_random_uuid(),
  school_id     uuid not null references schools on delete restrict,
  campus_id     uuid not null references campuses on delete restrict,
  user_id       uuid unique references profiles on delete set null,
  employee_no   text not null,
  full_name     text not null,
  gender        text check (gender in ('female','male')),
  phone         text, email text,
  department_id uuid references departments on delete set null,
  job_title     text,
  hired_on      date,
  status        text not null default 'active' check (status in ('active','on_leave','left')),
  created_at    timestamptz not null default now(),
  unique (school_id, employee_no)
);

-- Salary is in its own table so only HR can read it (RLS on this table alone).
create table staff_salaries (
  staff_id     uuid primary key references staff on delete cascade,
  school_id    uuid not null references schools on delete restrict,
  base_salary  numeric(12,2) not null check (base_salary >= 0),
  allowances   numeric(12,2) not null default 0 check (allowances >= 0),
  deductions   numeric(12,2) not null default 0 check (deductions >= 0),
  updated_at   timestamptz not null default now()
);

create table payroll_runs (
  id         uuid primary key default gen_random_uuid(),
  school_id  uuid not null references schools on delete restrict,
  campus_id  uuid not null references campuses on delete restrict,
  period     date not null check (extract(day from period) = 1),
  status     doc_status not null default 'draft',
  created_at timestamptz not null default now(),
  unique (campus_id, period)
);

create table payslips (
  id          uuid primary key default gen_random_uuid(),
  run_id      uuid not null references payroll_runs on delete cascade,
  staff_id    uuid not null references staff on delete restrict,
  gross       numeric(12,2) not null check (gross >= 0),
  deductions  numeric(12,2) not null default 0 check (deductions >= 0),
  net         numeric(12,2) generated always as (gross - deductions) stored,
  unique (run_id, staff_id)
);

create table leave_requests (
  id         uuid primary key default gen_random_uuid(),
  school_id  uuid not null references schools on delete restrict,
  staff_id   uuid not null references staff on delete cascade,
  from_on    date not null,
  to_on      date not null check (to_on >= from_on),
  reason     text,
  status     leave_status not null default 'pending',
  decided_by uuid references profiles,
  decided_at timestamptz
);

-- ---------- students and guardians ----------
create table students (
  id            uuid primary key default gen_random_uuid(),
  school_id     uuid not null references schools on delete restrict,
  campus_id     uuid not null references campuses on delete restrict,
  user_id       uuid unique references profiles on delete set null,
  admission_no  text not null,
  first_name    text not null check (length(trim(first_name)) > 0),
  middle_name   text,
  last_name     text not null check (length(trim(last_name)) > 0),
  gender        text not null check (gender in ('female','male')),
  date_of_birth date check (date_of_birth > date '1990-01-01'),
  status        student_status not null default 'active',
  admitted_on   date not null default current_date,
  previous_school text,
  photo_path    text,
  emergency_contact text,
  created_at    timestamptz not null default now(),
  unique (school_id, admission_no)
);
-- Duplicate guard: same name and birth date in one school.
create unique index students_no_duplicates on students
  (school_id, lower(first_name), lower(last_name), date_of_birth) where date_of_birth is not null;

-- Health notes are separate so general staff never see them.
create table student_health (
  student_id uuid primary key references students on delete cascade,
  school_id  uuid not null references schools on delete restrict,
  notes      text,
  updated_at timestamptz not null default now()
);

create table guardians (
  id         uuid primary key default gen_random_uuid(),
  school_id  uuid not null references schools on delete restrict,
  user_id    uuid unique references profiles on delete set null,
  full_name  text not null,
  phone      text not null,
  email      text,
  occupation text,
  created_at timestamptz not null default now(),
  unique (school_id, phone)
);

create table student_guardians (
  student_id   uuid not null references students on delete cascade,
  guardian_id  uuid not null references guardians on delete cascade,
  relationship text not null,
  is_primary   boolean not null default false,
  primary key (student_id, guardian_id)
);

-- ---------- academics ----------
create table subjects (
  id        uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools on delete restrict,
  code      text not null,
  name      text not null,
  unique (school_id, code)
);

create table classes (
  id               uuid primary key default gen_random_uuid(),
  school_id        uuid not null references schools on delete restrict,
  campus_id        uuid not null references campuses on delete restrict,
  academic_year_id uuid not null references academic_years on delete restrict,
  name             text not null,
  section          text not null default 'A',
  class_teacher_id uuid references staff on delete set null,
  capacity         int check (capacity is null or capacity > 0),
  unique (campus_id, academic_year_id, name, section)
);

create table teaching_assignments (
  staff_id   uuid not null references staff on delete cascade,
  class_id   uuid not null references classes on delete cascade,
  subject_id uuid not null references subjects on delete cascade,
  primary key (staff_id, class_id, subject_id)
);

-- Class history: a student is never moved by editing a field; a new
-- enrollment row is added and the old one closed, so history stays.
create table enrollments (
  id         uuid primary key default gen_random_uuid(),
  school_id  uuid not null references schools on delete restrict,
  student_id uuid not null references students on delete restrict,
  class_id   uuid not null references classes on delete restrict,
  started_on date not null default current_date,
  ended_on   date check (ended_on is null or ended_on >= started_on),
  end_reason text check (end_reason in ('promoted','transferred','class_change','graduated','withdrawn')),
  created_at timestamptz not null default now()
);
create unique index one_open_enrollment on enrollments (student_id) where ended_on is null;

-- ---------- attendance ----------
create table student_attendance (
  id         uuid primary key default gen_random_uuid(),
  school_id  uuid not null references schools on delete restrict,
  campus_id  uuid not null references campuses on delete restrict,
  class_id   uuid not null references classes on delete restrict,
  student_id uuid not null references students on delete restrict,
  on_date    date not null,
  period     smallint not null default 0 check (period between 0 and 12), -- 0 = whole day
  status     att_status not null,
  note       text,
  marked_by  uuid references profiles,
  marked_at  timestamptz not null default now(),
  unique (student_id, on_date, period)
);

create table staff_attendance (
  id        uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools on delete restrict,
  campus_id uuid not null references campuses on delete restrict,
  staff_id  uuid not null references staff on delete restrict,
  on_date   date not null,
  status    att_status not null,
  marked_by uuid references profiles,
  unique (staff_id, on_date)
);

-- ---------- examinations ----------
create table grade_scales (
  id        uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools on delete restrict,
  grade     text not null,
  min_pct   numeric(5,2) not null check (min_pct between 0 and 100),
  points    numeric(3,2),
  is_pass   boolean not null default true,
  unique (school_id, grade)
);

create table exams (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references schools on delete restrict,
  campus_id   uuid not null references campuses on delete restrict,
  class_id    uuid not null references classes on delete restrict,
  term_id     uuid references terms on delete restrict,
  name        text not null,
  kind        text not null default 'midterm' check (kind in ('midterm','final','reexam','quiz','assignment','other')),
  max_marks   numeric(6,2) not null default 100 check (max_marks > 0),
  weight_pct  numeric(5,2) not null default 100 check (weight_pct > 0 and weight_pct <= 100),
  status      exam_status not null default 'draft',
  approved_by uuid references profiles,
  approved_at timestamptz,
  published_at timestamptz
);

create table marks (
  id         uuid primary key default gen_random_uuid(),
  school_id  uuid not null references schools on delete restrict,
  exam_id    uuid not null references exams on delete restrict,
  student_id uuid not null references students on delete restrict,
  subject_id uuid not null references subjects on delete restrict,
  score      numeric(6,2) not null check (score >= 0),
  absent     boolean not null default false,
  entered_by uuid references profiles,
  entered_at timestamptz not null default now(),
  unique (exam_id, student_id, subject_id)
);

-- ---------- finance ----------
create table fee_heads (
  id        uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools on delete restrict,
  name      text not null,
  kind      text not null default 'tuition' check (kind in ('tuition','admission','exam','transport','library','activity','other')),
  unique (school_id, name)
);

create table invoices (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references schools on delete restrict,
  campus_id   uuid not null references campuses on delete restrict,
  student_id  uuid not null references students on delete restrict,
  term_id     uuid references terms on delete restrict,
  invoice_no  text,
  issued_on   date not null default current_date,
  due_on      date,
  status      doc_status not null default 'draft',
  discount    numeric(12,2) not null default 0 check (discount >= 0),
  discount_reason text,
  posted_by   uuid references profiles,
  posted_at   timestamptz,
  cancel_reason text,
  unique (school_id, invoice_no),
  check (status = 'draft' or invoice_no is not null),
  check (discount = 0 or discount_reason is not null)
);

create table invoice_lines (
  id          uuid primary key default gen_random_uuid(),
  invoice_id  uuid not null references invoices on delete cascade,
  fee_head_id uuid not null references fee_heads on delete restrict,
  description text,
  amount      numeric(12,2) not null check (amount > 0)
);

create table payments (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references schools on delete restrict,
  campus_id   uuid not null references campuses on delete restrict,
  student_id  uuid not null references students on delete restrict,
  receipt_no  text not null,
  amount      numeric(12,2) not null check (amount > 0),
  method      pay_method not null,
  reference   text,
  paid_on     date not null default current_date,
  status      pay_status not null default 'posted',
  received_by uuid references profiles,
  reversed_by uuid references profiles,
  reversed_at timestamptz,
  reverse_reason text,
  created_at  timestamptz not null default now(),
  unique (school_id, receipt_no),
  check (status = 'posted' or reverse_reason is not null)
);

create table payment_allocations (
  payment_id uuid not null references payments on delete restrict,
  invoice_id uuid not null references invoices on delete restrict,
  amount     numeric(12,2) not null check (amount > 0),
  primary key (payment_id, invoice_id)
);

create table ledger_categories (
  id        uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools on delete restrict,
  kind      text not null check (kind in ('income','expense')),
  name      text not null,
  unique (school_id, kind, name)
);

create table ledger_entries (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references schools on delete restrict,
  campus_id   uuid not null references campuses on delete restrict,
  category_id uuid not null references ledger_categories on delete restrict,
  amount      numeric(12,2) not null check (amount > 0),
  on_date     date not null default current_date,
  payee       text,
  note        text,
  status      pay_status not null default 'posted',
  reverse_reason text,
  entered_by  uuid references profiles,
  created_at  timestamptz not null default now(),
  check (status = 'posted' or reverse_reason is not null)
);

-- ---------- front office and communication ----------
create table enquiries (
  id         uuid primary key default gen_random_uuid(),
  school_id  uuid not null references schools on delete restrict,
  campus_id  uuid not null references campuses on delete restrict,
  name       text not null, phone text, note text,
  status     text not null default 'open' check (status in ('open','follow_up','admitted','closed')),
  follow_up_on date,
  created_at timestamptz not null default now()
);

create table announcements (
  id         uuid primary key default gen_random_uuid(),
  school_id  uuid not null references schools on delete restrict,
  campus_id  uuid references campuses on delete cascade,   -- null = whole school
  class_id   uuid references classes on delete cascade,    -- null = every class
  audience   text not null default 'all' check (audience in ('all','staff','parents','students')),
  title      text not null,
  body       text not null,
  published_at timestamptz not null default now(),
  created_by uuid references profiles
);

-- ---------- numbering ----------
create table counters (
  school_id uuid not null references schools on delete cascade,
  kind      text not null check (kind in ('admission','receipt','invoice','employee')),
  next_no   bigint not null default 1 check (next_no > 0),
  primary key (school_id, kind)
);

-- ---------- audit ----------
create table audit_log (
  id         bigserial primary key,
  school_id  uuid,
  table_name text not null,
  row_id     text,
  action     text not null check (action in ('INSERT','UPDATE','DELETE')),
  actor      uuid,
  at         timestamptz not null default now(),
  old_row    jsonb,
  new_row    jsonb
);
create index audit_log_school_at on audit_log (school_id, at desc);

-- ---------- indexes for the common lookups ----------
create index on students (school_id, campus_id, status);
create index on enrollments (class_id) where ended_on is null;
create index on student_attendance (class_id, on_date);
create index on marks (exam_id);
create index on invoices (student_id) where status = 'posted';
create index on payments (student_id) where status = 'posted';
create index on ledger_entries (school_id, on_date);
create index on user_roles (user_id);
create index on student_guardians (guardian_id);
create index on teaching_assignments (class_id);
