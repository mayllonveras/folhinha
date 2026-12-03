\set ON_ERROR_STOP 0
\pset tuples_only on
create temp table res(nome text, ok boolean, detalhe text);
grant all on res to public;
create function pg_temp.t(n text, c boolean, d text default '') returns void language sql as $$ insert into res values (n, coalesce(c,false), d) $$;
create function pg_temp.err(q text) returns text language plpgsql as $$ begin execute q; return 'ok'; exception when others then return sqlerrm; end $$;
create function pg_temp.como(u text) returns void language sql as $$ select set_config('app.uid', coalesce(u,''), false) $$;
create function pg_temp.n(q text) returns bigint language plpgsql as $$ declare r bigint; begin execute 'select count(*) from (' || q || ') x' into r; return r; end $$;

-- admin (conta-raiz), família A (responsável a1, aluno s1) e família B (responsável a2, aluno s2)
insert into auth.users(id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000ad', 'gradematic@gmail.com', now()),
  ('00000000-0000-0000-0000-0000000000a1', 'a@teste.local', now()),
  ('00000000-0000-0000-0000-0000000000a2', 'b@teste.local', now());
insert into profiles(id, name, role) values ('00000000-0000-0000-0000-0000000000a1', 'Mãe A', 'pai'), ('00000000-0000-0000-0000-0000000000a2', 'Mãe B', 'pai')
  on conflict (id) do update set name = excluded.name, role = excluded.role;
insert into students(id, created_by, name, link_code, start_date, study_days, sheets_per_day, level_idx, ano_escolar)
  values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'Aluno A', 'cod-a', current_date - 3, '{0,1,2,3,4,5,6}', 5, 0, 2),
         ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a2', 'Aluno B', 'cod-b', current_date - 3, '{0,1,2,3,4,5,6}', 5, 0, 2);
insert into guardians(student_id, user_id, role) values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a2', 'owner') on conflict do nothing;
insert into weak_items(student_id, level_idx, pre, post, ans, misses, streak_ok, last_miss, sig)
  values ('00000000-0000-0000-0000-0000000000b1', 0, '7 + 8 =', '', 15, 3, 0, now(), 'sa'), ('00000000-0000-0000-0000-0000000000b2', 0, '6 + 6 =', '', 12, 2, 0, now(), 'sb');
select count(*) from guardians \gset g_
select pg_temp.t('preparo: um responsável por aluno', :g_count = 2, :'g_count');

grant select, insert, update, delete on res to authenticated;
set role authenticated;

-- responsável comum: continua vendo só o próprio aluno
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
select pg_temp.t('pai vê só o próprio aluno', pg_temp.n($$select 1 from students where name like 'Aluno %'$$) = 1);
select pg_temp.t('pai vê só as contas em reforço do próprio aluno', pg_temp.n('select 1 from weak_items') = 1);
select pg_temp.t('pai vê só a linha de guardians do próprio aluno', pg_temp.n('select 1 from guardians') = 1);
select pg_temp.t('pai não vê o perfil da outra família', pg_temp.n($$select 1 from profiles where name = 'Mãe B'$$) = 0);

-- admin: lê os alunos das duas famílias
select pg_temp.como('00000000-0000-0000-0000-0000000000ad');
select pg_temp.t('admin vê os dois alunos', pg_temp.n($$select 1 from students where name like 'Aluno %'$$) = 2);
select pg_temp.t('admin vê as contas em reforço dos dois', pg_temp.n('select 1 from weak_items') = 2);
select pg_temp.t('admin vê os responsáveis dos dois', pg_temp.n('select 1 from guardians') = 2);
select pg_temp.t('admin vê os perfis dos responsáveis', pg_temp.n($$select 1 from profiles where name in ('Mãe A','Mãe B')$$) = 2);
select pg_temp.t('admin lê folhas, carimbos, prêmios, trocas de nível e dias', pg_temp.err($$select count(*) from sheets$$) = 'ok' and pg_temp.err($$select count(*) from day_stamps$$) = 'ok'
  and pg_temp.err($$select count(*) from awards$$) = 'ok' and pg_temp.err($$select count(*) from level_moves$$) = 'ok' and pg_temp.err($$select count(*) from week_settings$$) = 'ok' and pg_temp.err($$select count(*) from month_settings$$) = 'ok');

-- admin NÃO escreve: as políticas de escrita continuam só do responsável
update students set name = 'Mudou' where id = '00000000-0000-0000-0000-0000000000b2';
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
select pg_temp.t('admin não consegue editar o aluno de outra família', (select name from students where id = '00000000-0000-0000-0000-0000000000b2') = 'Aluno B');
select pg_temp.como('00000000-0000-0000-0000-0000000000ad');
select pg_temp.t('admin não redefine o PIN', pg_temp.err($$select public.reset_pin('00000000-0000-0000-0000-0000000000b2')$$) like '%sem_permissao%');
select pg_temp.t('admin não gera novo link', pg_temp.err($$select public.regenerate_link('00000000-0000-0000-0000-0000000000b2')$$) like '%sem_permissao%');
select pg_temp.t('admin não apaga o aluno', pg_temp.err($$select public.delete_student('00000000-0000-0000-0000-0000000000b2')$$) like '%sem_permissao%');
select pg_temp.t('o aluno continua lá', pg_temp.n($$select 1 from students where name like 'Aluno %'$$) = 2);

-- outra conta comum não ganha nada
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
select pg_temp.t('mãe B não vê o aluno A', pg_temp.n($$select 1 from students where name = 'Aluno A'$$) = 0);

reset role;
select 'FALHOU: ' || nome || ' ' || detalhe from res where not ok;
select 'TOTAL: ' || count(*) || ' verificações, ' || count(*) filter (where not ok) || ' falha(s)' from res;
