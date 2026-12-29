-- End-to-end workflow and permission tests, run as real signed-in roles
-- (role "authenticated" + a JWT subject), so row-level security applies.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null

create schema t;
create table t.results (n serial, name text, ok boolean, detail text);
grant usage on schema t to authenticated, anon;
grant select, insert on t.results to authenticated, anon;
grant usage on sequence t.results_n_seq to authenticated, anon;
create table t.ids (k text primary key, v uuid);
grant select, insert, update on t.ids to authenticated, anon;

create function t.ok(cond boolean, name text) returns void language plpgsql as $$
begin insert into t.results (name, ok, detail) values (name, coalesce(cond,false), case when cond is not true then 'condition false' end); end $$;
create function t.fails(q text, name text, expect text default null) returns void language plpgsql as $$
begin
  execute q;
  insert into t.results (name, ok, detail) values (name, false, 'expected an error, none raised');
exception when others then
  insert into t.results (name, ok, detail) values (name, expect is null or sqlerrm ilike '%' || expect || '%', sqlerrm);
end $$;
create function t.id(k text) returns uuid language sql stable as $$ select v from t.ids where ids.k = $1 $$;
create function t.put(k text, v uuid) returns uuid language sql as $$ insert into t.ids values (k, v) on conflict (k) do update set v = excluded.v returning v $$;
grant execute on all functions in schema t to authenticated, anon;

-- ---------- people (Supabase Auth would create these) ----------
insert into auth.users values
 ('00000000-0000-0000-0000-00000000a001','admin@almanaal.test'),
 ('00000000-0000-0000-0000-00000000a002','registrar@almanaal.test'),
 ('00000000-0000-0000-0000-00000000a003','accountant@almanaal.test'),
 ('00000000-0000-0000-0000-00000000a004','teacher.a@almanaal.test'),
 ('00000000-0000-0000-0000-00000000a005','teacher.b@almanaal.test'),
 ('00000000-0000-0000-0000-00000000a006','parent@almanaal.test'),
 ('00000000-0000-0000-0000-00000000a007','student@almanaal.test'),
 ('00000000-0000-0000-0000-00000000a008','north.admin@almanaal.test'),
 ('00000000-0000-0000-0000-00000000a009','hr@almanaal.test'),
 ('00000000-0000-0000-0000-00000000b001','admin@other.test');

-- Platform owner creates two schools (service role).
select t.put('school', create_school('ALMANAAL','Al Manaal Modern School','MAIN','Main Campus','00000000-0000-0000-0000-00000000a001','Head Admin'));
select t.put('other',  create_school('OTHER','Other School','HQ','HQ','00000000-0000-0000-0000-00000000b001','Other Admin'));
select t.put('main', (select id from campuses where code = 'MAIN'));

-- ======================= as the school's Super Admin =======================
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000a001',false);
set role authenticated;

-- 1. academic year and term
with x as (insert into academic_years (school_id, name, starts_on, ends_on, is_current)
  values (my_school(), '2026-2027', '2026-09-01', '2027-06-30', true) returning id) select t.put('year', id) from x;
insert into terms (academic_year_id, name, starts_on, ends_on) values (t.id('year'), 'Term 1', '2026-09-01', '2026-12-20');
select t.ok((select count(*) from academic_years) = 1, '01 academic year created');
select t.fails($$insert into academic_years (school_id,name,starts_on,ends_on,is_current) values (my_school(),'bad','2027-01-01','2026-01-01',false)$$, '01b year ending before it starts is refused', 'check');

-- 2. campus
with x as (insert into campuses (school_id, code, name) values (my_school(), 'NORTH', 'North Campus') returning id) select t.put('north', id) from x;
select t.ok((select count(*) from campuses) = 2, '02 campus created; count comes from the table (2)');

-- 3. classes and subjects
with x as (insert into classes (school_id, campus_id, academic_year_id, name, section) values (my_school(), t.id('main'), t.id('year'), 'Grade 7', 'A') returning id) select t.put('c7', id) from x;
with x as (insert into classes (school_id, campus_id, academic_year_id, name, section) values (my_school(), t.id('main'), t.id('year'), 'Grade 8', 'A') returning id) select t.put('c8', id) from x;
with x as (insert into classes (school_id, campus_id, academic_year_id, name, section) values (my_school(), t.id('north'), t.id('year'), 'Grade 7', 'A') returning id) select t.put('n7', id) from x;
with x as (insert into subjects (school_id, code, name) values (my_school(), 'MATH', 'Mathematics') returning id) select t.put('math', id) from x;
select t.ok((select count(*) from classes) = 3, '03 classes created');

-- staff accounts and roles
insert into profiles (user_id, school_id, full_name) values
 ('00000000-0000-0000-0000-00000000a002', my_school(), 'Registrar'),
 ('00000000-0000-0000-0000-00000000a003', my_school(), 'Accountant'),
 ('00000000-0000-0000-0000-00000000a004', my_school(), 'Teacher A'),
 ('00000000-0000-0000-0000-00000000a005', my_school(), 'Teacher B'),
 ('00000000-0000-0000-0000-00000000a008', my_school(), 'North Admin'),
 ('00000000-0000-0000-0000-00000000a009', my_school(), 'HR Manager');
insert into user_roles (user_id, role_id, campus_id)
 select '00000000-0000-0000-0000-00000000a002'::uuid, id, null from roles where key = 'registrar' union all
 select '00000000-0000-0000-0000-00000000a003'::uuid, id, t.id('main') from roles where key = 'accountant' union all
 select '00000000-0000-0000-0000-00000000a004'::uuid, id, t.id('main') from roles where key = 'teacher' union all
 select '00000000-0000-0000-0000-00000000a005'::uuid, id, t.id('main') from roles where key = 'teacher' union all
 select '00000000-0000-0000-0000-00000000a008'::uuid, id, t.id('north') from roles where key = 'school_admin' union all
 select '00000000-0000-0000-0000-00000000a009'::uuid, id, null from roles where key = 'hr_manager';

with x as (insert into staff (school_id, campus_id, user_id, employee_no, full_name, job_title) values (my_school(), t.id('main'), '00000000-0000-0000-0000-00000000a004', 'EMP-1', 'Teacher A', 'Teacher') returning id) select t.put('st_a', id) from x;
with x as (insert into staff (school_id, campus_id, user_id, employee_no, full_name, job_title) values (my_school(), t.id('main'), '00000000-0000-0000-0000-00000000a005', 'EMP-2', 'Teacher B', 'Teacher') returning id) select t.put('st_b', id) from x;
insert into staff_salaries (staff_id, school_id, base_salary) values (t.id('st_a'), my_school(), 350), (t.id('st_b'), my_school(), 360);

-- 6. assign teachers: A teaches Grade 7A maths, B teaches Grade 8A
insert into teaching_assignments values (t.id('st_a'), t.id('c7'), t.id('math')), (t.id('st_b'), t.id('c8'), t.id('math'));
select t.ok((select count(*) from teaching_assignments) = 2, '06 teachers assigned to classes');

insert into fee_heads (school_id, name, kind) values (my_school(), 'Tuition', 'tuition');
insert into ledger_categories (school_id, kind, name) values (my_school(), 'expense', 'Stationery'), (my_school(), 'income', 'Donations');
select t.put('exp_cat', (select id from ledger_categories where name = 'Stationery'));
reset role;

-- ======================= registrar =======================
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000a002',false);
set role authenticated;
-- 4. register students (numbers come from the database)
select t.put('s1', (select (admit_student(t.id('main'), t.id('c7'), 'Hodan', 'Ali', 'female', '2013-03-04')).id));
select t.put('s2', (select (admit_student(t.id('main'), t.id('c8'), 'Abdi', 'Yusuf', 'male', '2012-05-06')).id));
select t.ok((select admission_no from students where id = t.id('s1')) = 'ADM-000001', '04 student registered with admission number ADM-000001');
select t.fails($$select admit_student(t.id('main'), t.id('c7'), 'hodan', 'ALI', 'female', '2013-03-04')$$, '04b duplicate student (same name and birth date) refused', 'already registered');
-- 5. link a guardian
with x as (insert into guardians (school_id, full_name, phone) values (my_school(), 'Ali Farah', '+252907000001') returning id) select t.put('g1', id) from x;
insert into student_guardians values (t.id('s1'), t.id('g1'), 'father', true);
select t.ok((select count(*) from student_guardians) = 1, '05 guardian linked to student');
delete from students where id = t.id('s1');
select t.ok((select count(*) from students where id = t.id('s1')) = 1, '04c students cannot be deleted: a delete removes nothing (no delete right exists)');
select t.fails($$insert into user_roles (user_id, role_id) select '00000000-0000-0000-0000-00000000a003', id from roles where key='super_admin'$$, '19a registrar cannot grant Super Admin');
reset role;

-- parent and student accounts (admin)
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000a001',false);
set role authenticated;
insert into profiles (user_id, school_id, full_name) values ('00000000-0000-0000-0000-00000000a006', my_school(), 'Ali Farah'), ('00000000-0000-0000-0000-00000000a007', my_school(), 'Hodan Ali');
update guardians set user_id = '00000000-0000-0000-0000-00000000a006' where id = t.id('g1');
update students set user_id = '00000000-0000-0000-0000-00000000a007' where id = t.id('s1');
reset role;

-- ======================= teacher A =======================
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000a004',false);
set role authenticated;
select t.ok((select count(*) from students) = 1, '19b teacher sees only students of the class she teaches (1 of 2)');
-- 7. attendance
insert into student_attendance (school_id, campus_id, class_id, student_id, on_date, status, marked_by)
values (my_school(), t.id('main'), t.id('c7'), t.id('s1'), current_date, 'late', auth.uid());
select t.ok((select status from student_attendance where student_id = t.id('s1')) = 'late', '07 attendance recorded (Late)');
select t.fails($$insert into student_attendance (school_id, campus_id, class_id, student_id, on_date, status) values (my_school(), t.id('main'), t.id('c8'), t.id('s2'), current_date, 'present')$$, '19c teacher cannot mark a class she does not teach', 'row-level security');
select t.fails($$insert into student_attendance (school_id, campus_id, class_id, student_id, on_date, status) values (my_school(), t.id('main'), t.id('c7'), t.id('s1'), current_date, 'present')$$, '07b same student, same day twice refused', 'duplicate');
-- 8-9. exam and marks
with x as (insert into exams (school_id, campus_id, class_id, name, kind, max_marks) values (my_school(), t.id('main'), t.id('c7'), 'Midterm', 'midterm', 100) returning id) select t.put('exam', id) from x;
insert into marks (school_id, exam_id, student_id, subject_id, score, entered_by) values (my_school(), t.id('exam'), t.id('s1'), t.id('math'), 78, auth.uid());
select t.ok((select score from marks) = 78, '08-09 exam created and marks entered');
select t.fails($$insert into marks (school_id, exam_id, student_id, subject_id, score) values (my_school(), t.id('exam'), t.id('s2'), t.id('math'), 120)$$, '09b score above the maximum refused');
select submit_exam(t.id('exam'));
select t.fails($$update marks set score = 99$$, '09c marks locked after submission', 'locked');
select t.fails($$select approve_exam(t.id('exam'))$$, '09d teacher cannot approve results', 'approve right');
select t.fails($$update exams set status = 'published' where id = t.id('exam')$$, '09e status cannot be changed by a direct update', 'approve_exam');
select t.ok((select count(*) from staff_salaries where staff_id = t.id('st_b')) = 0, '19d teacher cannot see another teacher''s salary');
select t.ok((select count(*) from staff_salaries) = 1, '19e teacher sees her own salary only');
delete from user_roles where user_id = auth.uid();
select t.ok((select count(*) from user_roles where user_id = auth.uid()) = 1, '19f teacher cannot remove her own roles (delete removes nothing)');
select t.fails($$insert into user_roles (user_id, role_id) select auth.uid(), id from roles where key = 'principal'$$, '19f2 teacher cannot give herself a role');
reset role;

-- ======================= parent before results are published =======================
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000a006',false);
set role authenticated;
select t.ok((select count(*) from marks) = 0, '09f parent sees no marks before approval and publishing');
reset role;

-- ======================= admin approves and publishes =======================
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000a001',false);
set role authenticated;
select t.fails($$select publish_exam(t.id('exam'))$$, '09g unapproved results cannot be published', 'approved before');
select approve_exam(t.id('exam'));
select publish_exam(t.id('exam'));
select correct_mark((select id from marks limit 1), 80, 'Re-marked question 4');
select t.ok((select score from marks limit 1) = 80, '09h approved mark corrected with a reason');
select t.ok((select count(*) from audit_log where table_name = 'marks' and action = 'UPDATE') = 1, '09i correction kept in the audit log with old and new score');
reset role;

-- ======================= accountant (Main campus) =======================
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000a003',false);
set role authenticated;
-- 11. invoice
with x as (insert into invoices (school_id, campus_id, student_id, due_on) values (my_school(), t.id('main'), t.id('s1'), current_date + 30) returning id) select t.put('inv', id) from x;
insert into invoice_lines (invoice_id, fee_head_id, amount) select t.id('inv'), id, 120 from fee_heads where name = 'Tuition';
select t.ok(post_invoice(t.id('inv')) = 'INV-000001', '11 invoice posted with number INV-000001');
update invoice_lines set amount = 1 where invoice_id = t.id('inv');
select t.ok((select amount from invoice_lines where invoice_id = t.id('inv')) = 120, '11b posted invoice lines cannot be changed (amount still 120)');
-- 12. partial payment and receipt
select t.ok((select (record_payment(t.id('s1'), 50, 'evc_plus', 'EVC-778')).receipt_no) = 'RC-000001', '12 partial payment recorded, receipt RC-000001');
-- 13. outstanding balance
select t.ok((select balance from student_balances where student_id = t.id('s1')) = 70, '13 outstanding balance is 120 - 50 = 70');
select t.fails($$select record_payment(t.id('s1'), 71, 'cash')$$, '13b payment above the balance refused', 'more than the balance');
select t.fails($$update payments set amount = 500$$, '14 posted payment cannot be edited');
select t.fails($$delete from payments$$, '14b posted payment cannot be deleted');
select t.fails($$select reverse_payment((select id from payments limit 1), 'mistake')$$, '14c accountant without approve right cannot reverse', 'approve right');
-- 15. expense
insert into ledger_entries (school_id, campus_id, category_id, amount, payee, entered_by) values (my_school(), t.id('main'), t.id('exp_cat'), 15, 'Galkacyo Stationers', auth.uid());
select t.ok((select expenses from financial_summary where campus_id = t.id('main')) = 15, '15 expense recorded');
-- 16. financial report
select t.ok((select fees_collected - expenses = net from financial_summary where campus_id = t.id('main')), '16 financial summary: fees 50, expenses 15, net 35');
select t.ok((select net from financial_summary where campus_id = t.id('main')) = 35, '16b net position 35');
select t.ok((select count(*) from student_health) = 0 and not can('health','view'), '19g accountant cannot see health records');
select t.ok((select count(*) from students where campus_id = t.id('north')) = 0, '19h accountant (Main) sees no North students');
reset role;

-- ======================= parent and student after publishing =======================
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000a006',false);
set role authenticated;
select t.ok((select count(*) from students) = 1 and (select id from students) = t.id('s1'), '19i parent sees only her linked child');
select t.ok((select pct from report_card_rows where student_id = t.id('s1')) = 80 and (select grade from report_card_rows where student_id = t.id('s1')) = 'B', '10 report card: 80% = grade B, visible to parent once published');
select t.ok((select balance from student_balances) = 70, '10b parent sees the fee balance (70)');
select t.ok((select count(*) from payments) = 1, '10c parent sees the receipt');
select t.ok((select count(*) from staff) = 0 and (select count(*) from audit_log) = 0, '19j parent sees no staff and no audit log');
select t.fails($$insert into student_attendance (school_id, campus_id, class_id, student_id, on_date, status) values (my_school(), t.id('main'), t.id('c7'), t.id('s1'), current_date - 1, 'present')$$, '19k parent cannot write attendance', 'row-level security');
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000a007',false);
set role authenticated;
select t.ok((select count(*) from students) = 1 and (select count(*) from marks) = 1, '19l student sees own record and own published marks');
reset role;

-- ======================= admin: reversal, transfer, deactivation =======================
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000a001',false);
set role authenticated;
select reverse_payment((select id from payments limit 1), 'Duplicate EVC reference');
select t.ok((select balance from student_balances where student_id = t.id('s1')) = 120, '14d reversal restores the balance to 120; payment row kept as reversed');
select t.ok((select count(*) from payments) = 1 and (select status from payments) = 'reversed', '14e reversed payment is still on record');
-- 17. transfer to North campus
select transfer_student(t.id('s1'), t.id('n7'), 'transferred');
select t.ok((select campus_id from students where id = t.id('s1')) = t.id('north')
        and (select count(*) from enrollments where student_id = t.id('s1')) = 2
        and (select count(*) from marks where student_id = t.id('s1')) = 1
        and (select count(*) from invoices where student_id = t.id('s1')) = 1, '17 transfer keeps identity, marks, invoices; two enrollment rows');
-- 18. deactivate a staff account
select set_account_status('00000000-0000-0000-0000-00000000a005', 'disabled');
select t.ok((select status from profiles where user_id = '00000000-0000-0000-0000-00000000a005') = 'disabled', '18 staff account deactivated');
select t.ok((select count(*) from audit_log) > 20, '19m audit log records the changes');
select t.fails($$update audit_log set action = 'INSERT'$$, '19n audit log cannot be edited', 'permission denied');
select t.fails($$delete from audit_log$$, '19o audit log cannot be deleted', 'permission denied');
select t.fails($$select set_account_status(auth.uid(), 'disabled')$$, '19p admin cannot disable herself', 'own status');
select t.ok((select (dashboard())->>'active_students')::int = 2 and (select (dashboard())->>'campuses')::int = 2, '20 dashboard counts come from the records (2 students, 2 campuses)');
reset role;

-- ======================= after transfer / deactivation =======================
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000a004',false);
set role authenticated;
select t.ok((select count(*) from students) = 0, '17b teacher A no longer sees the transferred student');
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000a008',false);
set role authenticated;
select t.ok((select count(*) from students) = 1, '17c North campus admin now sees the transferred student');
select t.ok((select count(*) from payments) = 0, '17d North admin cannot see Main campus payments');
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000a005',false);
set role authenticated;
select t.ok((select count(*) from students) = 0 and (select count(*) from classes) = 0 and my_school() is null, '18b deactivated teacher reads nothing');
select t.fails($$select record_login()$$, '18c deactivated account cannot sign in', 'disabled');
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000a009',false);
set role authenticated;
select t.ok((select count(*) from staff_salaries) = 2, '19q HR manager sees salaries');
select t.ok((select count(*) from payments) = 0, '19r HR manager cannot see fee payments');
reset role;

-- ======================= other school and anonymous =======================
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000b001',false);
set role authenticated;
select t.ok((select count(*) from students) = 0 and (select count(*) from campuses) = 1 and (select count(*) from schools) = 1, '19s other school''s Super Admin sees none of Al Manaal''s records');
select t.fails($$insert into students (school_id, campus_id, admission_no, first_name, last_name, gender) values (t.id('school'), t.id('main'), 'X1', 'X', 'Y', 'male')$$, '19t other school cannot write into Al Manaal', 'row-level security');
reset role;
select set_config('request.jwt.claim.sub','',false);
set role anon;
select t.fails($$select count(*) from students$$, '19u anonymous visitors read nothing', 'permission denied');
reset role;

-- ======================= report =======================
\o
select n, case when ok then 'PASS' else 'FAIL' end as result, name, case when not ok then detail end as detail from t.results order by n;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from t.results;
