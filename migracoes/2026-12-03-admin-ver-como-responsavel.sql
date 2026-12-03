-- Admin "ver como responsável": o administrador abre a página do aluno do painel dos pais (#/aluno/ID/...) para ver onde a criança trava.
-- Só LEITURA. Cada política abaixo é um SELECT a mais, somado (OR) às que já existem para o responsável. Nenhuma política de escrita muda:
-- editar, apagar, trocar PIN ou link continuam só com quem é responsável pelo aluno (is_guardian), então o admin não consegue alterar nada por aqui.
-- A trava continua no banco: is_admin() confere o e-mail confirmado da conta (ou a tabela admins).
--
-- Efeito colateral a saber: as políticas das tabelas turbo_* e turbo_log dos adultos dizem "existe o aluno para mim em students". Como o admin passa a enxergar
-- todos os alunos em students, essas leituras também abrem para ele (já abriam por turbo_*_admin). As políticas de escrita em turbo_students
-- (turbo_students_adulto_ins/upd) usam a mesma frase; a tela do admin não mostra botão que escreva, mas a regra vale para qualquer chamada direta do admin.
--
-- O painel dos pais (adult.js) passou a listar "Meus alunos" pelas linhas de guardians da própria conta, para a lista do admin não virar a lista de todos.
-- Aplicar no Supabase (SQL Editor). Reverter: drop policy <nome> on public.<tabela>; para cada linha abaixo.
begin;

create policy students_admin_read       on public.students       for select to authenticated using (public.is_admin());
create policy guardians_admin_read      on public.guardians      for select to authenticated using (public.is_admin());
create policy sheets_admin_read         on public.sheets         for select to authenticated using (public.is_admin());
create policy weak_items_admin_read     on public.weak_items     for select to authenticated using (public.is_admin());
create policy awards_admin_read         on public.awards         for select to authenticated using (public.is_admin());
create policy level_moves_admin_read    on public.level_moves    for select to authenticated using (public.is_admin());
create policy day_stamps_admin_read     on public.day_stamps     for select to authenticated using (public.is_admin());
create policy week_settings_admin_read  on public.week_settings  for select to authenticated using (public.is_admin());
create policy month_settings_admin_read on public.month_settings for select to authenticated using (public.is_admin());
create policy profiles_admin_read       on public.profiles       for select to authenticated using (public.is_admin());

commit;
