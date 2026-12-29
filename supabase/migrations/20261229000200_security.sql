-- Access control: helper functions, row-level security on every table,
-- audit triggers, and guards that stop posted financial records and approved
-- marks from being changed except through the audited functions.

alter table roles add column class_scoped boolean not null default false;
comment on column roles.class_scoped is
  'true = holders reach only the classes they teach or lead (teachers), even where the module is granted';

-- ===================== helpers =====================
-- All helpers are SECURITY DEFINER with a fixed search_path so policies can
-- call them without recursion and without granting raw table access.

create or replace function me() returns uuid language sql stable as $$ select auth.uid() $$;

create or replace function my_school() returns uuid
language sql stable security definer set search_path = public as $$
  select p.school_id from profiles p join schools s on s.id = p.school_id
  where p.user_id = auth.uid() and p.status = 'active'
$$;

create or replace function is_super() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from user_roles ur join roles r on r.id = ur.role_id
                 join profiles p on p.user_id = ur.user_id
                 where ur.user_id = auth.uid() and p.status = 'active' and r.key = 'super_admin')
$$;

create or replace function teaches_class(p_class uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from staff st
     where st.user_id = auth.uid() and st.status <> 'left'
       and (exists (select 1 from teaching_assignments ta where ta.staff_id = st.id and ta.class_id = p_class)
            or exists (select 1 from classes c where c.id = p_class and c.class_teacher_id = st.id)))
$$;

-- Current class of a student (open enrollment).
create or replace function student_class(p_student uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select class_id from enrollments where student_id = p_student and ended_on is null
$$;

-- The core check. p_campus null = a school-level record: writing it needs a
-- role that covers every campus; reading it needs any campus.
-- p_class given = the record belongs to a class; class-scoped roles (teachers)
-- pass only for classes they teach.
create or replace function can(p_module text, p_action perm_action,
                               p_campus uuid default null, p_class uuid default null)
returns boolean language sql stable security definer set search_path = public as $$
  select is_super() or exists (
    select 1 from user_roles ur
      join roles r on r.id = ur.role_id
      join role_permissions rp on rp.role_id = r.id
      join profiles p on p.user_id = ur.user_id and p.status = 'active'
    where ur.user_id = auth.uid()
      and rp.module = p_module and rp.action = p_action
      and (ur.campus_id is null
           or (p_campus is not null and ur.campus_id = p_campus)
           or (p_campus is null and p_action = 'view'))
      and (not r.class_scoped or (p_class is not null and teaches_class(p_class))))
$$;

create or replace function is_guardian_of(p_student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from student_guardians sg join guardians g on g.id = sg.guardian_id
                 join profiles p on p.user_id = g.user_id and p.status = 'active'
                 where sg.student_id = p_student and g.user_id = auth.uid())
$$;

create or replace function is_student_self(p_student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from students s join profiles p on p.user_id = s.user_id and p.status = 'active'
                 where s.id = p_student and s.user_id = auth.uid())
$$;

create or replace function family_of(p_student uuid) returns boolean
language sql stable as $$ select is_guardian_of(p_student) or is_student_self(p_student) $$;

-- Class the signed-in parent or student is linked to.
create or replace function family_in_class(p_class uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from enrollments e where e.class_id = p_class
                   and (is_guardian_of(e.student_id) or is_student_self(e.student_id)))
$$;

-- Trusted-write flag: set only inside the functions below, for one transaction.
create or replace function trusted() returns boolean language sql stable as
$$ select coalesce(current_setting('app.trusted', true), '') = 'on' $$;
create or replace function trust() returns void language sql as
$$ select set_config('app.trusted', 'on', true) $$;

create or replace function deny(msg text) returns void language plpgsql as
$$ begin raise exception using errcode = '42501', message = msg; end $$;

-- ===================== audit =====================
create or replace function audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_school uuid; v_id text;
begin
  v_school := coalesce((to_jsonb(coalesce(new, old)) ->> 'school_id')::uuid, my_school());
  v_id := coalesce(to_jsonb(coalesce(new, old)) ->> 'id', to_jsonb(coalesce(new, old)) ->> 'user_id',
                   to_jsonb(coalesce(new, old)) ->> 'student_id', to_jsonb(coalesce(new, old)) ->> 'staff_id');
  insert into audit_log (school_id, table_name, row_id, action, actor, old_row, new_row)
  values (v_school, tg_table_name, v_id, tg_op, auth.uid(),
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

do $$ declare t text; begin
  foreach t in array array['schools','campuses','academic_years','terms','roles','role_permissions','profiles',
    'user_roles','departments','staff','staff_salaries','payroll_runs','payslips','leave_requests','students',
    'student_health','guardians','student_guardians','subjects','classes','teaching_assignments','enrollments',
    'student_attendance','staff_attendance','grade_scales','exams','marks','fee_heads','invoices','invoice_lines',
    'payments','payment_allocations','ledger_categories','ledger_entries','enquiries','announcements']
  loop
    execute format('create trigger %I after insert or update or delete on %I for each row execute function audit_row()',
                   'audit_' || t, t);
  end loop;
end $$;

-- ===================== guards =====================
create or replace function guard_posted() returns trigger language plpgsql as $$
begin
  if trusted() then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then
    if tg_table_name in ('payments','payment_allocations','ledger_entries','payslips') then
      perform deny(tg_table_name || ' cannot be deleted; reverse it instead');
    end if;
    if tg_table_name = 'invoices' and old.status <> 'draft' then perform deny('a posted invoice cannot be deleted'); end if;
    return old;
  end if;
  if tg_table_name = 'invoices' and old.status <> 'draft' then
    perform deny('a posted invoice cannot be changed; cancel it with a reason');
  end if;
  if tg_table_name in ('payments','ledger_entries') then
    perform deny(tg_table_name || ' cannot be changed; reverse it with a reason');
  end if;
  return new;
end $$;
create trigger guard_invoices before update or delete on invoices for each row execute function guard_posted();
create trigger guard_payments before update or delete on payments for each row execute function guard_posted();
create trigger guard_alloc    before update or delete on payment_allocations for each row execute function guard_posted();
create trigger guard_ledger   before update or delete on ledger_entries for each row execute function guard_posted();

create or replace function guard_invoice_lines() returns trigger language plpgsql as $$
declare st doc_status;
begin
  select status into st from invoices where id = coalesce(new.invoice_id, old.invoice_id);
  if st <> 'draft' and not trusted() then perform deny('lines of a posted invoice cannot be changed'); end if;
  return coalesce(new, old);
end $$;
create trigger guard_lines before insert or update or delete on invoice_lines for each row execute function guard_invoice_lines();

-- Marks: free while the exam is a draft; afterwards only through correct_mark().
create or replace function guard_marks() returns trigger language plpgsql as $$
declare st exam_status; mx numeric;
begin
  select status, max_marks into st, mx from exams where id = coalesce(new.exam_id, old.exam_id);
  if st <> 'draft' and not trusted() then perform deny('marks are locked once the exam is submitted'); end if;
  if tg_op <> 'DELETE' and new.score > mx then perform deny('score is more than the exam maximum'); end if;
  return coalesce(new, old);
end $$;
create trigger guard_marks before insert or update or delete on marks for each row execute function guard_marks();

-- Exam status moves only through submit/approve/publish functions.
create or replace function guard_exams() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status and not trusted() then
    perform deny('use submit_exam, approve_exam or publish_exam to change an exam''s status');
  end if;
  if tg_op = 'DELETE' and old.status <> 'draft' then perform deny('only a draft exam can be deleted'); end if;
  return coalesce(new, old);
end $$;
create trigger guard_exams before update or delete on exams for each row execute function guard_exams();

-- Attendance corrections after the day need a reason.
create or replace function guard_attendance() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and old.on_date < current_date and coalesce(trim(new.note), '') = '' then
    perform deny('a correction to past attendance needs a reason in the note');
  end if;
  if tg_op = 'UPDATE' then new.marked_by := auth.uid(); new.marked_at := now(); end if;
  return new;
end $$;
create trigger guard_attendance before update on student_attendance for each row execute function guard_attendance();

-- People cannot change their own status, school or roles.
create or replace function guard_profiles() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if trusted() then return new; end if;
  if new.school_id <> old.school_id then perform deny('school cannot be changed'); end if;
  if new.user_id = auth.uid() and new.status <> old.status then perform deny('you cannot change your own status'); end if;
  if new.user_id = auth.uid() and not can('users','edit')
     and new.must_change_password and not old.must_change_password then
    perform deny('not allowed');
  end if;
  return new;
end $$;
create trigger guard_profiles before update on profiles for each row execute function guard_profiles();

create or replace function guard_user_roles() returns trigger language plpgsql security definer set search_path = public as $$
declare k text;
begin
  select key into k from roles where id = coalesce(new.role_id, old.role_id);
  if k = 'super_admin' and not is_super() and not trusted() then perform deny('only a Super Admin can grant or remove Super Admin'); end if;
  if coalesce(new.user_id, old.user_id) = auth.uid() and not trusted() then perform deny('you cannot change your own roles'); end if;
  return coalesce(new, old);
end $$;
create trigger guard_user_roles before insert or update or delete on user_roles for each row execute function guard_user_roles();

create or replace function guard_super_role() returns trigger language plpgsql as $$
begin
  if old.key = 'super_admin' and not trusted() then perform deny('the Super Admin role cannot be changed'); end if;
  return coalesce(new, old);
end $$;
create trigger guard_roles before update or delete on roles for each row execute function guard_super_role();
create or replace function guard_super_perms() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from roles where id = coalesce(new.role_id, old.role_id) and key = 'super_admin') and not trusted() then
    perform deny('the Super Admin role cannot be changed');
  end if;
  return coalesce(new, old);
end $$;
create trigger guard_role_perms before insert or update or delete on role_permissions for each row execute function guard_super_perms();

-- ===================== row-level security =====================
do $$ declare t text; begin
  foreach t in array array['schools','campuses','academic_years','terms','roles','role_permissions','profiles',
    'user_roles','login_history','departments','staff','staff_salaries','payroll_runs','payslips','leave_requests',
    'students','student_health','guardians','student_guardians','subjects','classes','teaching_assignments',
    'enrollments','student_attendance','staff_attendance','grade_scales','exams','marks','fee_heads','invoices',
    'invoice_lines','payments','payment_allocations','ledger_categories','ledger_entries','enquiries',
    'announcements','counters','audit_log']
  loop execute format('alter table %I enable row level security', t);
  end loop;
end $$;

-- School and its reference lists: readable by everyone in the school.
create policy r on schools for select using (id = my_school());
create policy u on schools for update using (id = my_school() and can('settings','edit')) with check (id = my_school());

do $$ declare t text; begin
  foreach t in array array['campuses','academic_years','subjects','departments','fee_heads','grade_scales','ledger_categories','roles']
  loop
    execute format('create policy r on %I for select using (school_id = my_school())', t);
    execute format('create policy w on %I for insert with check (school_id = my_school() and can(''settings'',''create''))', t);
    execute format('create policy e on %I for update using (school_id = my_school() and can(''settings'',''edit'')) with check (school_id = my_school())', t);
    execute format('create policy d on %I for delete using (school_id = my_school() and can(''settings'',''delete''))', t);
  end loop;
end $$;

create policy r on terms for select using (exists (select 1 from academic_years y where y.id = academic_year_id and y.school_id = my_school()));
create policy w on terms for all using (exists (select 1 from academic_years y where y.id = academic_year_id and y.school_id = my_school()) and can('settings','edit'))
  with check (exists (select 1 from academic_years y where y.id = academic_year_id and y.school_id = my_school()) and can('settings','edit'));

create policy r on role_permissions for select using (exists (select 1 from roles r where r.id = role_id and r.school_id = my_school()));
create policy w on role_permissions for all using (exists (select 1 from roles r where r.id = role_id and r.school_id = my_school()) and can('users','edit'))
  with check (exists (select 1 from roles r where r.id = role_id and r.school_id = my_school()) and can('users','edit'));

-- Accounts.
create policy r on profiles for select using (user_id = auth.uid() or (school_id = my_school() and can('users','view')));
create policy w on profiles for insert with check (school_id = my_school() and can('users','create'));
create policy e on profiles for update using (user_id = auth.uid() or (school_id = my_school() and can('users','edit')))
  with check (school_id = my_school() or user_id = auth.uid());

create policy r on user_roles for select using (user_id = auth.uid() or (can('users','view') and exists (select 1 from profiles p where p.user_id = user_roles.user_id and p.school_id = my_school())));
create policy w on user_roles for insert with check (can('users','edit') and exists (select 1 from profiles p where p.user_id = user_roles.user_id and p.school_id = my_school()));
create policy d on user_roles for delete using (can('users','edit') and exists (select 1 from profiles p where p.user_id = user_roles.user_id and p.school_id = my_school()));

create policy r on login_history for select using (user_id = auth.uid() or (can('users','view') and exists (select 1 from profiles p where p.user_id = login_history.user_id and p.school_id = my_school())));

-- Staff and HR.
create policy r on staff for select using (school_id = my_school() and (user_id = auth.uid() or can('hr','view',campus_id) or can('academics','view',campus_id)));
create policy w on staff for insert with check (school_id = my_school() and can('hr','create',campus_id));
create policy e on staff for update using (school_id = my_school() and can('hr','edit',campus_id)) with check (school_id = my_school() and can('hr','edit',campus_id));

create policy r on staff_salaries for select using (school_id = my_school() and (can('payroll','view', (select campus_id from staff s where s.id = staff_id))
  or exists (select 1 from staff s where s.id = staff_id and s.user_id = auth.uid())));
create policy w on staff_salaries for all using (school_id = my_school() and can('payroll','edit', (select campus_id from staff s where s.id = staff_id)))
  with check (school_id = my_school() and can('payroll','edit', (select campus_id from staff s where s.id = staff_id)));

create policy r on payroll_runs for select using (school_id = my_school() and can('payroll','view',campus_id));
create policy w on payroll_runs for insert with check (school_id = my_school() and can('payroll','create',campus_id));
create policy e on payroll_runs for update using (school_id = my_school() and can('payroll','approve',campus_id) and status = 'draft');

create policy r on payslips for select using (exists (select 1 from payroll_runs pr where pr.id = run_id and pr.school_id = my_school() and can('payroll','view',pr.campus_id))
  or exists (select 1 from staff s where s.id = staff_id and s.user_id = auth.uid()));
create policy w on payslips for insert with check (exists (select 1 from payroll_runs pr where pr.id = run_id and pr.status = 'draft' and pr.school_id = my_school() and can('payroll','create',pr.campus_id)));

create policy r on leave_requests for select using (school_id = my_school() and (can('hr','view') or exists (select 1 from staff s where s.id = staff_id and s.user_id = auth.uid())));
create policy w on leave_requests for insert with check (school_id = my_school() and status = 'pending'
  and (exists (select 1 from staff s where s.id = staff_id and s.user_id = auth.uid()) or can('hr','create')));

create policy r on staff_attendance for select using (school_id = my_school() and (can('hr','view',campus_id) or exists (select 1 from staff s where s.id = staff_id and s.user_id = auth.uid())));
create policy w on staff_attendance for insert with check (school_id = my_school() and can('hr','create',campus_id));
create policy e on staff_attendance for update using (school_id = my_school() and can('hr','edit',campus_id));

-- Students and families.
create policy r on students for select using (school_id = my_school() and (
  can('students','view',campus_id, student_class(id)) or family_of(id)));
create policy w on students for insert with check (school_id = my_school() and can('students','create',campus_id));
create policy e on students for update using (school_id = my_school() and can('students','edit',campus_id))
  with check (school_id = my_school() and can('students','edit',campus_id));
-- No delete policy: students are never deleted, their status changes.

create policy r on student_health for select using (school_id = my_school() and can('health','view',(select campus_id from students s where s.id = student_id)));
create policy w on student_health for all using (school_id = my_school() and can('health','edit',(select campus_id from students s where s.id = student_id)))
  with check (school_id = my_school() and can('health','edit',(select campus_id from students s where s.id = student_id)));

create policy r on guardians for select using (school_id = my_school() and (user_id = auth.uid() or can('students','view')
  or exists (select 1 from student_guardians sg where sg.guardian_id = id and can('students','view',(select campus_id from students s where s.id = sg.student_id), student_class(sg.student_id)))));
create policy w on guardians for insert with check (school_id = my_school() and can('students','create'));
create policy e on guardians for update using (school_id = my_school() and (can('students','edit') or user_id = auth.uid()));

create policy r on student_guardians for select using (exists (select 1 from students s where s.id = student_id and s.school_id = my_school()
  and (can('students','view',s.campus_id, student_class(s.id)) or family_of(s.id))));
create policy w on student_guardians for insert with check (exists (select 1 from students s where s.id = student_id and s.school_id = my_school() and can('students','edit',s.campus_id)));
create policy d on student_guardians for delete using (exists (select 1 from students s where s.id = student_id and s.school_id = my_school() and can('students','edit',s.campus_id)));

-- Academics.
create policy r on classes for select using (school_id = my_school() and (can('academics','view',campus_id,id) or can('students','view',campus_id,id) or family_in_class(id)));
create policy w on classes for insert with check (school_id = my_school() and can('academics','create',campus_id));
create policy e on classes for update using (school_id = my_school() and can('academics','edit',campus_id));

create policy r on teaching_assignments for select using (exists (select 1 from classes c where c.id = class_id and c.school_id = my_school()
  and (can('academics','view',c.campus_id,c.id) or family_in_class(c.id))));
create policy w on teaching_assignments for all using (exists (select 1 from classes c where c.id = class_id and c.school_id = my_school() and can('academics','edit',c.campus_id)))
  with check (exists (select 1 from classes c where c.id = class_id and c.school_id = my_school() and can('academics','edit',c.campus_id)));

create policy r on enrollments for select using (school_id = my_school() and (family_of(student_id)
  or exists (select 1 from classes c where c.id = class_id and can('students','view',c.campus_id,c.id))));
-- Enrollment changes go through admit_student / transfer_student.

-- Attendance.
create policy r on student_attendance for select using (school_id = my_school() and (can('attendance','view',campus_id,class_id) or family_of(student_id)));
create policy w on student_attendance for insert with check (school_id = my_school() and can('attendance','create',campus_id,class_id)
  and student_class(student_id) = class_id);
create policy e on student_attendance for update using (school_id = my_school() and can('attendance','edit',campus_id,class_id))
  with check (school_id = my_school() and can('attendance','edit',campus_id,class_id));

-- Exams: families see only published exams of their own class.
create policy r on exams for select using (school_id = my_school() and (can('exams','view',campus_id,class_id)
  or (status = 'published' and family_in_class(class_id))));
create policy w on exams for insert with check (school_id = my_school() and status = 'draft' and can('exams','create',campus_id,class_id));
create policy e on exams for update using (school_id = my_school() and can('exams','edit',campus_id,class_id));
create policy d on exams for delete using (school_id = my_school() and can('exams','delete',campus_id,class_id));

create policy r on marks for select using (school_id = my_school() and exists (select 1 from exams e where e.id = exam_id
  and (can('exams','view',e.campus_id,e.class_id) or (e.status = 'published' and family_of(marks.student_id)))));
create policy w on marks for insert with check (school_id = my_school() and exists (select 1 from exams e where e.id = exam_id and can('exams','create',e.campus_id,e.class_id)));
create policy e on marks for update using (school_id = my_school() and exists (select 1 from exams e where e.id = exam_id and can('exams','edit',e.campus_id,e.class_id)));
create policy d on marks for delete using (school_id = my_school() and exists (select 1 from exams e where e.id = exam_id and can('exams','delete',e.campus_id,e.class_id)));

-- Finance. Families see posted invoices and their own payments.
create policy r on invoices for select using (school_id = my_school() and (can('fees','view',campus_id) or (status = 'posted' and family_of(student_id))));
create policy w on invoices for insert with check (school_id = my_school() and status = 'draft' and can('fees','create',campus_id));
create policy e on invoices for update using (school_id = my_school() and status = 'draft' and can('fees','edit',campus_id));
create policy d on invoices for delete using (school_id = my_school() and status = 'draft' and can('fees','delete',campus_id));

create policy r on invoice_lines for select using (exists (select 1 from invoices i where i.id = invoice_id and i.school_id = my_school()
  and (can('fees','view',i.campus_id) or (i.status = 'posted' and family_of(i.student_id)))));
create policy w on invoice_lines for all using (exists (select 1 from invoices i where i.id = invoice_id and i.school_id = my_school() and i.status = 'draft' and can('fees','edit',i.campus_id)))
  with check (exists (select 1 from invoices i where i.id = invoice_id and i.school_id = my_school() and i.status = 'draft' and (can('fees','edit',i.campus_id) or can('fees','create',i.campus_id))));

create policy r on payments for select using (school_id = my_school() and (can('fees','view',campus_id) or family_of(student_id)));
create policy r on payment_allocations for select using (exists (select 1 from payments p where p.id = payment_id and p.school_id = my_school()
  and (can('fees','view',p.campus_id) or family_of(p.student_id))));
-- Payments are written only by record_payment / reverse_payment.

create policy r on ledger_entries for select using (school_id = my_school() and can('accounts','view',campus_id));
create policy w on ledger_entries for insert with check (school_id = my_school() and status = 'posted' and can('accounts','create',campus_id));

-- Front office, communication.
create policy r on enquiries for select using (school_id = my_school() and can('front_office','view',campus_id));
create policy w on enquiries for insert with check (school_id = my_school() and can('front_office','create',campus_id));
create policy e on enquiries for update using (school_id = my_school() and can('front_office','edit',campus_id));

create policy r on announcements for select using (school_id = my_school() and (
  can('communication','view', campus_id)
  or (audience in ('all','staff') and exists (select 1 from staff s where s.user_id = auth.uid() and (announcements.campus_id is null or s.campus_id = announcements.campus_id)))
  or (audience in ('all','parents') and exists (select 1 from guardians g join student_guardians sg on sg.guardian_id = g.id join students s on s.id = sg.student_id
        where g.user_id = auth.uid() and (announcements.campus_id is null or s.campus_id = announcements.campus_id)
          and (announcements.class_id is null or student_class(s.id) = announcements.class_id)))
  or (audience in ('all','students') and exists (select 1 from students s where s.user_id = auth.uid()
        and (announcements.campus_id is null or s.campus_id = announcements.campus_id)
        and (announcements.class_id is null or student_class(s.id) = announcements.class_id)))));
create policy w on announcements for insert with check (school_id = my_school() and can('communication','create',campus_id));
create policy d on announcements for delete using (school_id = my_school() and can('communication','delete',campus_id));

-- Audit log: read-only, for those with the audit right. Nobody writes it directly.
create policy r on audit_log for select using (school_id = my_school() and can('audit','view'));
-- counters: no policy at all = no direct access.

-- ===================== grants =====================
grant usage on schema public to anon, authenticated;
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke insert, update, delete on audit_log, counters, login_history, enrollments, payments, payment_allocations from authenticated;
revoke select on counters from authenticated;
grant usage, select on all sequences in schema public to authenticated;
