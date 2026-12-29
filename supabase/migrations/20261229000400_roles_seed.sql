-- Standard roles and their rights. Run by create_school() for every new school.
-- Parent and Student hold no module rights: they reach only their own linked
-- records through the family policies.

revoke execute on function trust() from anon, authenticated, public;

create or replace function seed_roles(p_school uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  all_actions perm_action[] := array['view','create','edit','delete','approve','export','print']::perm_action[];
  m text; a perm_action; rid uuid;
  spec jsonb := $j$
  {
   "school_admin":   {"name":"School Admin","scoped":false,"rights":{"settings":"*","users":"*","audit":"v","front_office":"*","students":"*","health":"ve","academics":"*","attendance":"*","exams":"*","fees":"*","accounts":"*","hr":"*","payroll":"*","communication":"*","reports":"vxp"}},
   "principal":      {"name":"Principal","scoped":false,"rights":{"settings":"v","users":"v","audit":"v","front_office":"v","students":"vcep","health":"v","academics":"*","attendance":"*","exams":"*","fees":"vxp","accounts":"vxp","hr":"vcea","communication":"*","reports":"vxp"}},
   "vice_principal": {"name":"Vice Principal","scoped":false,"rights":{"settings":"v","front_office":"v","students":"vcep","academics":"vce","attendance":"vce","exams":"vcea","fees":"v","hr":"v","communication":"vc","reports":"vxp"}},
   "registrar":      {"name":"Registrar","scoped":false,"rights":{"settings":"v","front_office":"vce","students":"vcexp","academics":"v","attendance":"v","exams":"v","fees":"v","communication":"v","reports":"vxp"}},
   "accountant":     {"name":"Accountant","scoped":false,"rights":{"settings":"v","students":"v","fees":"vcexp","accounts":"vcexp","payroll":"vcxp","reports":"vxp"}},
   "hr_manager":     {"name":"HR Manager","scoped":false,"rights":{"settings":"v","users":"v","hr":"*","payroll":"*","reports":"vxp"}},
   "teacher":        {"name":"Teacher","scoped":true,"rights":{"students":"v","academics":"v","attendance":"vce","exams":"vce","communication":"v","reports":"vp"}},
   "class_teacher":  {"name":"Class Teacher","scoped":true,"rights":{"students":"vp","academics":"v","attendance":"vce","exams":"vce","communication":"vc","reports":"vxp"}},
   "librarian":      {"name":"Librarian","scoped":false,"rights":{"students":"v","library":"*"}},
   "receptionist":   {"name":"Receptionist","scoped":false,"rights":{"front_office":"vce","students":"v","communication":"v"}},
   "parent":         {"name":"Parent","scoped":false,"rights":{}},
   "student":        {"name":"Student","scoped":false,"rights":{}}
  }$j$;
  k text; r jsonb; letters text;
begin
  insert into roles (school_id, key, name, is_system) values (p_school, 'super_admin', 'Super Admin', true)
  on conflict (school_id, key) do nothing;
  for k, r in select * from jsonb_each(spec) loop
    insert into roles (school_id, key, name, is_system, class_scoped)
    values (p_school, k, r->>'name', true, (r->>'scoped')::boolean)
    on conflict (school_id, key) do update set name = excluded.name
    returning id into rid;
    for m, letters in select key, value #>> '{}' from jsonb_each(r->'rights') loop
      foreach a in array all_actions loop
        if letters = '*' or position(
             case a when 'view' then 'v' when 'create' then 'c' when 'edit' then 'e' when 'delete' then 'd'
                    when 'approve' then 'a' when 'export' then 'x' else 'p' end in letters) > 0 then
          insert into role_permissions (role_id, module, action) values (rid, m, a) on conflict do nothing;
        end if;
      end loop;
    end loop;
  end loop;
end $$;
revoke execute on function seed_roles(uuid) from anon, authenticated, public;

-- Platform owner only (service role, from the owner console's Edge Function or SQL editor).
create or replace function create_school(p_code text, p_name text, p_campus_code text, p_campus_name text,
                                         p_admin uuid, p_admin_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare sid uuid; cid uuid;
begin
  perform trust();
  insert into schools (code, name) values (upper(p_code), p_name) returning id into sid;
  insert into campuses (school_id, code, name) values (sid, upper(p_campus_code), p_campus_name) returning id into cid;
  perform seed_roles(sid);
  insert into profiles (user_id, school_id, full_name, must_change_password) values (p_admin, sid, p_admin_name, true);
  insert into user_roles (user_id, role_id, campus_id)
    select p_admin, id, null from roles where school_id = sid and key = 'super_admin';
  insert into grade_scales (school_id, grade, min_pct, points, is_pass) values
    (sid,'A',90,4.0,true),(sid,'B',80,3.0,true),(sid,'C',70,2.0,true),(sid,'D',60,1.0,true),(sid,'E',50,0.5,true),(sid,'F',0,0,false);
  return sid;
end $$;
revoke execute on function create_school(text,text,text,text,uuid,text) from anon, authenticated, public;
grant execute on function create_school(text,text,text,text,uuid,text) to service_role;
