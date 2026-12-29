-- Multi-step operations run here, each in one transaction, with its own
-- permission check. Clients call them through supabase.rpc(...).

-- ---------- numbering (row lock = no duplicates under concurrency) ----------
create or replace function next_number(p_school uuid, p_kind text) returns text
language plpgsql security definer set search_path = public as $$
declare n bigint; prefix text;
begin
  insert into counters (school_id, kind) values (p_school, p_kind) on conflict do nothing;
  update counters set next_no = next_no + 1 where school_id = p_school and kind = p_kind returning next_no - 1 into n;
  prefix := case p_kind when 'admission' then 'ADM' when 'receipt' then 'RC' when 'invoice' then 'INV' else 'EMP' end;
  return prefix || '-' || lpad(n::text, 6, '0');
end $$;
revoke all on function next_number(uuid, text) from public, anon, authenticated;

-- ---------- students ----------
create or replace function admit_student(
  p_campus uuid, p_class uuid, p_first text, p_last text, p_gender text,
  p_dob date default null, p_middle text default null, p_previous_school text default null)
returns students language plpgsql security definer set search_path = public as $$
declare s students; c classes;
begin
  select * into c from classes where id = p_class;
  if c.id is null or c.campus_id <> p_campus or c.school_id <> my_school() then perform deny('class not found on this campus'); end if;
  if not can('students','create',p_campus) then perform deny('you cannot admit students on this campus'); end if;
  perform trust();
  insert into students (school_id, campus_id, admission_no, first_name, middle_name, last_name, gender, date_of_birth, previous_school)
  values (my_school(), p_campus, next_number(my_school(),'admission'), trim(p_first), nullif(trim(p_middle),''), trim(p_last), p_gender, p_dob, p_previous_school)
  returning * into s;
  insert into enrollments (school_id, student_id, class_id) values (s.school_id, s.id, p_class);
  return s;
exception when unique_violation then
  perform deny('a student with this name and date of birth is already registered');
end $$;

-- Class change, promotion or campus transfer: closes the open enrollment and
-- opens a new one; the student keeps one record, so fees, marks and
-- attendance history stay attached.
create or replace function transfer_student(p_student uuid, p_new_class uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare s students; nc classes;
begin
  select * into s from students where id = p_student and school_id = my_school();
  select * into nc from classes where id = p_new_class and school_id = my_school();
  if s.id is null or nc.id is null then perform deny('student or class not found'); end if;
  if p_reason not in ('promoted','transferred','class_change') then perform deny('reason must be promoted, transferred or class_change'); end if;
  if not (can('students','edit',s.campus_id) and can('students','edit',nc.campus_id)) then
    perform deny('you need edit rights on both campuses');
  end if;
  perform trust();
  update enrollments set ended_on = current_date, end_reason = p_reason where student_id = p_student and ended_on is null;
  insert into enrollments (school_id, student_id, class_id) values (s.school_id, p_student, p_new_class);
  if nc.campus_id <> s.campus_id then update students set campus_id = nc.campus_id where id = p_student; end if;
end $$;

create or replace function set_student_status(p_student uuid, p_status student_status, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare s students;
begin
  select * into s from students where id = p_student and school_id = my_school();
  if s.id is null then perform deny('student not found'); end if;
  if not can('students','edit',s.campus_id) then perform deny('you cannot change this student'); end if;
  if coalesce(trim(p_reason),'') = '' then perform deny('give a reason'); end if;
  perform trust();
  update students set status = p_status where id = p_student;
  if p_status in ('graduated','withdrawn','transferred') then
    update enrollments set ended_on = current_date,
      end_reason = case p_status when 'graduated' then 'graduated' when 'withdrawn' then 'withdrawn' else 'transferred' end
    where student_id = p_student and ended_on is null;
  end if;
end $$;

-- ---------- invoices ----------
create or replace function post_invoice(p_invoice uuid) returns text
language plpgsql security definer set search_path = public as $$
declare i invoices; total numeric; no text;
begin
  select * into i from invoices where id = p_invoice and school_id = my_school() for update;
  if i.id is null then perform deny('invoice not found'); end if;
  if i.status <> 'draft' then perform deny('only a draft invoice can be posted'); end if;
  if not can('fees','create',i.campus_id) then perform deny('you cannot post invoices on this campus'); end if;
  select coalesce(sum(amount),0) into total from invoice_lines where invoice_id = p_invoice;
  if total <= 0 then perform deny('an invoice needs at least one line'); end if;
  if i.discount > total then perform deny('discount is more than the invoice total'); end if;
  if i.discount > 0 and not can('fees','approve',i.campus_id) then perform deny('a discount needs the approve right'); end if;
  perform trust();
  no := next_number(i.school_id, 'invoice');
  update invoices set status = 'posted', invoice_no = no, posted_by = auth.uid(), posted_at = now() where id = p_invoice;
  return no;
end $$;

create or replace function cancel_invoice(p_invoice uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare i invoices;
begin
  select * into i from invoices where id = p_invoice and school_id = my_school() for update;
  if i.id is null then perform deny('invoice not found'); end if;
  if not can('fees','approve',i.campus_id) then perform deny('cancelling an invoice needs the approve right'); end if;
  if coalesce(trim(p_reason),'') = '' then perform deny('give a reason'); end if;
  if exists (select 1 from payment_allocations a join payments p on p.id = a.payment_id
             where a.invoice_id = p_invoice and p.status = 'posted') then
    perform deny('reverse the payments on this invoice first');
  end if;
  perform trust();
  update invoices set status = 'cancelled', cancel_reason = p_reason where id = p_invoice;
end $$;

-- ---------- balances (views run with the caller's rights) ----------
create or replace view invoice_balances with (security_invoker = true) as
select i.id as invoice_id, i.school_id, i.campus_id, i.student_id, i.invoice_no, i.issued_on, i.due_on, i.status,
       coalesce((select sum(l.amount) from invoice_lines l where l.invoice_id = i.id), 0) - i.discount as net,
       coalesce((select sum(a.amount) from payment_allocations a join payments p on p.id = a.payment_id
                 where a.invoice_id = i.id and p.status = 'posted'), 0) as paid
from invoices i;

create or replace view student_balances with (security_invoker = true) as
select s.id as student_id, s.school_id, s.campus_id, s.admission_no,
       s.first_name || ' ' || s.last_name as student_name,
       coalesce(sum(b.net) filter (where b.status = 'posted'), 0) as invoiced,
       coalesce(sum(b.paid) filter (where b.status = 'posted'), 0) as paid,
       coalesce(sum(b.net - b.paid) filter (where b.status = 'posted'), 0) as balance
from students s left join invoice_balances b on b.student_id = s.id
group by s.id;

-- ---------- payments ----------
-- Allocates oldest posted invoice first. Rejects more than the student owes.
create or replace function record_payment(p_student uuid, p_amount numeric, p_method pay_method,
  p_reference text default null, p_paid_on date default current_date)
returns payments language plpgsql security definer set search_path = public as $$
declare s students; owed numeric; left_to numeric; pay payments; b record; take numeric;
begin
  select * into s from students where id = p_student and school_id = my_school();
  if s.id is null then perform deny('student not found'); end if;
  if not can('fees','create',s.campus_id) then perform deny('you cannot take payments on this campus'); end if;
  if p_amount is null or p_amount <= 0 then perform deny('amount must be more than zero'); end if;
  if p_paid_on > current_date then perform deny('payment date cannot be in the future'); end if;
  -- lock this student's posted invoices so two cashiers cannot over-allocate
  perform 1 from invoices where student_id = p_student and status = 'posted' for update;
  select coalesce(sum(net - paid),0) into owed from invoice_balances where student_id = p_student and status = 'posted';
  if p_amount > owed then perform deny(format('amount %s is more than the balance %s', p_amount, owed)); end if;
  perform trust();
  insert into payments (school_id, campus_id, student_id, receipt_no, amount, method, reference, paid_on, received_by)
  values (s.school_id, s.campus_id, p_student, next_number(s.school_id,'receipt'), p_amount, p_method, p_reference, p_paid_on, auth.uid())
  returning * into pay;
  left_to := p_amount;
  for b in select invoice_id, net - paid as due from invoice_balances
           where student_id = p_student and status = 'posted' and net - paid > 0
           order by issued_on, invoice_no loop
    exit when left_to <= 0;
    take := least(left_to, b.due);
    insert into payment_allocations (payment_id, invoice_id, amount) values (pay.id, b.invoice_id, take);
    left_to := left_to - take;
  end loop;
  return pay;
end $$;

create or replace function reverse_payment(p_payment uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare p payments;
begin
  select * into p from payments where id = p_payment and school_id = my_school() for update;
  if p.id is null then perform deny('payment not found'); end if;
  if p.status <> 'posted' then perform deny('this payment is already reversed'); end if;
  if not can('fees','approve',p.campus_id) then perform deny('reversing a payment needs the approve right'); end if;
  if coalesce(trim(p_reason),'') = '' then perform deny('give a reason'); end if;
  perform trust();
  update payments set status = 'reversed', reversed_by = auth.uid(), reversed_at = now(), reverse_reason = p_reason where id = p_payment;
end $$;

create or replace function reverse_ledger_entry(p_entry uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare e ledger_entries;
begin
  select * into e from ledger_entries where id = p_entry and school_id = my_school() for update;
  if e.id is null then perform deny('entry not found'); end if;
  if e.status <> 'posted' then perform deny('already reversed'); end if;
  if not can('accounts','approve',e.campus_id) then perform deny('reversing needs the approve right'); end if;
  if coalesce(trim(p_reason),'') = '' then perform deny('give a reason'); end if;
  perform trust();
  update ledger_entries set status = 'reversed', reverse_reason = p_reason where id = p_entry;
end $$;

-- Money in and out by campus and month, from posted records only.
create or replace view financial_summary with (security_invoker = true) as
with fees as (
  select school_id, campus_id, date_trunc('month', paid_on)::date as month, sum(amount) as amt
  from payments where status = 'posted' group by 1,2,3),
ledger as (
  select l.school_id, l.campus_id, date_trunc('month', l.on_date)::date as month, c.kind, sum(l.amount) as amt
  from ledger_entries l join ledger_categories c on c.id = l.category_id
  where l.status = 'posted' group by 1,2,3,4),
months as (
  select school_id, campus_id, month from fees union select school_id, campus_id, month from ledger)
select m.school_id, m.campus_id, m.month,
       coalesce(f.amt,0) as fees_collected,
       coalesce((select amt from ledger x where x.school_id=m.school_id and x.campus_id=m.campus_id and x.month=m.month and x.kind='income'),0) as other_income,
       coalesce((select amt from ledger x where x.school_id=m.school_id and x.campus_id=m.campus_id and x.month=m.month and x.kind='expense'),0) as expenses,
       coalesce(f.amt,0)
       + coalesce((select amt from ledger x where x.school_id=m.school_id and x.campus_id=m.campus_id and x.month=m.month and x.kind='income'),0)
       - coalesce((select amt from ledger x where x.school_id=m.school_id and x.campus_id=m.campus_id and x.month=m.month and x.kind='expense'),0) as net
from months m left join fees f on f.school_id=m.school_id and f.campus_id=m.campus_id and f.month=m.month;

-- ---------- examinations ----------
create or replace function submit_exam(p_exam uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e exams;
begin
  select * into e from exams where id = p_exam and school_id = my_school() for update;
  if e.id is null then perform deny('exam not found'); end if;
  if e.status <> 'draft' then perform deny('only a draft can be submitted'); end if;
  if not can('exams','edit',e.campus_id,e.class_id) then perform deny('you cannot submit this exam'); end if;
  perform trust(); update exams set status = 'submitted' where id = p_exam;
end $$;

create or replace function approve_exam(p_exam uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e exams;
begin
  select * into e from exams where id = p_exam and school_id = my_school() for update;
  if e.id is null then perform deny('exam not found'); end if;
  if e.status <> 'submitted' then perform deny('only a submitted exam can be approved'); end if;
  if not can('exams','approve',e.campus_id,e.class_id) then perform deny('approving results needs the approve right'); end if;
  perform trust(); update exams set status = 'approved', approved_by = auth.uid(), approved_at = now() where id = p_exam;
end $$;

create or replace function publish_exam(p_exam uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e exams;
begin
  select * into e from exams where id = p_exam and school_id = my_school() for update;
  if e.id is null then perform deny('exam not found'); end if;
  if e.status <> 'approved' then perform deny('results must be approved before they are published'); end if;
  if not can('exams','approve',e.campus_id,e.class_id) then perform deny('publishing results needs the approve right'); end if;
  perform trust(); update exams set status = 'published', published_at = now() where id = p_exam;
end $$;

-- A change after submission: approve right + reason; the audit log keeps old and new.
create or replace function correct_mark(p_mark uuid, p_score numeric, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare m marks; e exams;
begin
  select * into m from marks where id = p_mark and school_id = my_school() for update;
  select * into e from exams where id = m.exam_id;
  if m.id is null then perform deny('mark not found'); end if;
  if not can('exams','approve',e.campus_id,e.class_id) then perform deny('correcting approved marks needs the approve right'); end if;
  if coalesce(trim(p_reason),'') = '' then perform deny('give a reason'); end if;
  if p_score < 0 or p_score > e.max_marks then perform deny('score out of range'); end if;
  perform trust();
  perform set_config('app.reason', p_reason, true);
  update marks set score = p_score, entered_by = auth.uid(), entered_at = now() where id = p_mark;
end $$;

-- Report card rows: percentage and grade per subject for exams the caller can see.
create or replace view report_card_rows with (security_invoker = true) as
select m.school_id, m.student_id, e.class_id, e.term_id, e.id as exam_id, e.name as exam_name, e.kind, e.status,
       sub.name as subject, m.score, e.max_marks,
       round(100 * m.score / e.max_marks, 1) as pct,
       (select g.grade from grade_scales g where g.school_id = m.school_id and g.min_pct <= 100 * m.score / e.max_marks
        order by g.min_pct desc limit 1) as grade
from marks m join exams e on e.id = m.exam_id join subjects sub on sub.id = m.subject_id;

-- ---------- users ----------
create or replace function record_login(p_agent text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if my_school() is null then perform deny('account is disabled'); end if;
  insert into login_history (user_id, user_agent) values (auth.uid(), left(p_agent, 300));
end $$;

create or replace function set_account_status(p_user uuid, p_status account_status) returns void
language plpgsql security definer set search_path = public as $$
declare target profiles;
begin
  select * into target from profiles where user_id = p_user and school_id = my_school();
  if target.user_id is null then perform deny('user not found'); end if;
  if not can('users','edit') then perform deny('you cannot change accounts'); end if;
  if p_user = auth.uid() then perform deny('you cannot change your own status'); end if;
  if exists (select 1 from user_roles ur join roles r on r.id = ur.role_id where ur.user_id = p_user and r.key = 'super_admin')
     and not is_super() then perform deny('only a Super Admin can change a Super Admin'); end if;
  perform trust();
  update profiles set status = p_status where user_id = p_user;
  update staff set status = case when p_status = 'disabled' then 'left' else 'active' end where user_id = p_user and status <> 'on_leave';
end $$;

create or replace function decide_leave(p_leave uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare l leave_requests; c uuid;
begin
  select * into l from leave_requests where id = p_leave and school_id = my_school() for update;
  select campus_id into c from staff where id = l.staff_id;
  if l.id is null then perform deny('leave request not found'); end if;
  if l.status <> 'pending' then perform deny('already decided'); end if;
  if not can('hr','approve',c) then perform deny('deciding leave needs the approve right'); end if;
  if exists (select 1 from staff where id = l.staff_id and user_id = auth.uid()) then perform deny('you cannot decide your own leave'); end if;
  update leave_requests set status = case when p_approve then 'approved'::leave_status else 'rejected' end,
         decided_by = auth.uid(), decided_at = now() where id = p_leave;
end $$;

-- ---------- dashboard (counts come from records, never typed in) ----------
create or replace function dashboard(p_campus uuid default null, p_from date default date_trunc('month', current_date)::date,
                                     p_to date default current_date)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'active_students', (select count(*) from students where status = 'active' and (p_campus is null or campus_id = p_campus)),
    'female',          (select count(*) from students where status = 'active' and gender = 'female' and (p_campus is null or campus_id = p_campus)),
    'male',            (select count(*) from students where status = 'active' and gender = 'male' and (p_campus is null or campus_id = p_campus)),
    'classes',         (select count(*) from classes c join academic_years y on y.id = c.academic_year_id where y.is_current and (p_campus is null or c.campus_id = p_campus)),
    'staff',           (select count(*) from staff where status <> 'left' and (p_campus is null or campus_id = p_campus)),
    'campuses',        (select count(*) from campuses where active),
    'present_today',   (select count(*) from student_attendance where on_date = current_date and status in ('present','late') and (p_campus is null or campus_id = p_campus)),
    'marked_today',    (select count(*) from student_attendance where on_date = current_date and (p_campus is null or campus_id = p_campus)),
    'fees_collected',  (select coalesce(sum(amount),0) from payments where status = 'posted' and paid_on between p_from and p_to and (p_campus is null or campus_id = p_campus)),
    'outstanding',     (select coalesce(sum(balance),0) from student_balances where (p_campus is null or campus_id = p_campus)),
    'other_income',    (select coalesce(sum(l.amount),0) from ledger_entries l join ledger_categories c on c.id = l.category_id where c.kind = 'income' and l.status = 'posted' and l.on_date between p_from and p_to and (p_campus is null or l.campus_id = p_campus)),
    'expenses',        (select coalesce(sum(l.amount),0) from ledger_entries l join ledger_categories c on c.id = l.category_id where c.kind = 'expense' and l.status = 'posted' and l.on_date between p_from and p_to and (p_campus is null or l.campus_id = p_campus))
  )
$$;

grant select on invoice_balances, student_balances, financial_summary, report_card_rows to authenticated;
grant execute on all functions in schema public to authenticated;
revoke execute on function next_number(uuid, text) from authenticated;
