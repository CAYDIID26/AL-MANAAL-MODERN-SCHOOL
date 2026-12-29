#!/bin/bash
# 20 cashiers record a $1 payment for the same student at the same moment.
# Expect: 20 distinct receipt numbers, 20 allocations, balance down by exactly 20.
set -e
DB=schoolhub_test
q(){ su postgres -c "psql -qtA -d $DB -c \"$1\""; }
STU=$(q "select v from t.ids where k='s2'")
CAMP=$(q "select v from t.ids where k='main'")
ADMIN=00000000-0000-0000-0000-00000000a001
su postgres -c "psql -q -d $DB" >/dev/null <<SQL
select set_config('request.jwt.claim.sub','$ADMIN',false); set role authenticated;
insert into invoices (school_id,campus_id,student_id) values (my_school(),'$CAMP','$STU');
insert into invoice_lines (invoice_id, fee_head_id, amount) select i.id, f.id, 100 from invoices i, fee_heads f where i.student_id='$STU';
select post_invoice((select id from invoices where student_id='$STU'));
SQL
before=$(q "select balance from student_balances where student_id='$STU'")
for k in $(seq 1 20); do
  su postgres -c "psql -q -d $DB -c \"select set_config('request.jwt.claim.sub','$ADMIN',false); set role authenticated; select record_payment('$STU', 1, 'cash');\"" >/dev/null &
done
wait
after=$(q "select balance from student_balances where student_id='$STU'")
n=$(q "select count(*) from payments where student_id='$STU'")
distinct=$(q "select count(distinct receipt_no) from payments")
total=$(q "select count(*) from payments")
echo "balance before=$before after=$after payments=$n receipts distinct=$distinct of $total"
[ "$n" = 20 ] && [ "$distinct" = "$total" ] && [ "$(echo "$before - $after" | bc)" = "20.00" ] && echo "CONCURRENCY PASS" || { echo "CONCURRENCY FAIL"; exit 1; }
