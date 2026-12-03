-- *** APLICADA EM PRODUÇÃO em 03/12/2026 (projeto folhinha-calculo), com autorização do professor. NÃO REAPLIQUE: ela altera tabelas. ***
-- Parceiro sem conta prévia: o /adm cadastra só e-mail e nome; o código e o link já valem na hora.
-- O parceiro cria o próprio acesso depois (em /parceiro, "Criar acesso", ou pelo cadastro normal) com o MESMO e-mail; ao entrar com o e-mail
-- confirmado, a conta é ligada ao parceiro automaticamente. Antes disso o parceiro existe, recebe indicações e gera comissão normalmente.
--
-- O que muda (sobre 2026-12-02-parceiros.sql)
--  * partners.email (minúsculo, único) passa a ser a identidade do parceiro; partners.user_id pode ficar nulo até o 1º acesso.
--  * _partner_me(): acha o parceiro da conta logada e, se ainda não houver vínculo, liga pelo e-mail CONFIRMADO da conta.
--  * admin_save_partner: não exige mais conta; se a conta já existir, já liga. admin_partners mostra tem_conta.
--  * handle_new_user: a trava de auto-indicação passa a comparar com partners.email.
--  * partner_dashboard e partner_accept_terms usam _partner_me().
--
-- Reverter: restaurar as funções de 2026-12-02-parceiros.sql, partners.user_id not null e drop da coluna email.
begin;

alter table public.partners add column email text;
update public.partners p set email = lower(u.email) from auth.users u where u.id = p.user_id;
alter table public.partners alter column email set not null;
alter table public.partners add constraint partners_email_lower check (email = lower(trim(email)) and position('@' in email) > 1);
create unique index partners_email_key on public.partners(email);
alter table public.partners alter column user_id drop not null;

create or replace function public._partner_me() returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare uid uuid := auth.uid(); pid uuid;
begin
  if uid is null then return null; end if;
  select id into pid from partners where user_id = uid;
  if pid is not null then return pid; end if;
  -- 1º acesso: liga pelo e-mail confirmado da conta
  update partners set user_id = uid
   where user_id is null and email = (select lower(trim(email)) from auth.users where id = uid and email_confirmed_at is not null)
  returning id into pid;
  return pid;
end $$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c text := new.raw_user_meta_data->>'consent'; pc text := upper(trim(coalesce(new.raw_user_meta_data->>'partner', '')));
begin
  insert into profiles(id,name,role,data_consent,data_consent_at) values (new.id,
    left(coalesce(new.raw_user_meta_data->>'name',''),60),
    case when new.raw_user_meta_data->>'role'='professor' then 'professor' else 'pai' end,
    case c when 'true' then true when 'false' then false end,
    case when c in ('true','false') then now() end);
  -- teste do VIP para toda conta nova
  insert into entitlements(user_id, source, ends_at, note)
    values (new.id, 'teste', now() + make_interval(days => coalesce(app_setting('plano_teste_dias', 14)::int, 14)), 'Teste de boas-vindas');
  -- indicação de parceiro: só no cadastro, só parceiro ativo, nunca o próprio parceiro (mesmo e-mail)
  if pc <> '' then
    insert into partner_referrals(user_id, partner_id)
      select new.id, p.id from partners p
       where p.code = pc and p.active and p.email is distinct from lower(trim(coalesce(new.email, '')))
    on conflict (user_id) do nothing;
  end if;
  return new;
end $function$;

create or replace function public.partner_accept_terms() returns void
language plpgsql security definer set search_path to 'public' as $$
declare pid uuid;
begin
  if auth.uid() is null then raise exception 'nao_autenticado' using errcode = '28000'; end if;
  pid := public._partner_me();
  if pid is null then raise exception 'nao_e_parceiro' using errcode = '42501'; end if;
  update partners set terms_accepted_at = coalesce(terms_accepted_at, now()) where id = pid;
end $$;

create or replace function public.partner_dashboard() returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare pt partners%rowtype; pid uuid;
begin
  if auth.uid() is null then raise exception 'nao_autenticado' using errcode = '28000'; end if;
  pid := public._partner_me();
  if pid is null then raise exception 'nao_e_parceiro' using errcode = '42501'; end if;
  select * into pt from partners where id = pid;
  perform public._partner_release();
  return jsonb_build_object(
    'nome', pt.name, 'codigo', pt.code, 'ativo', pt.active, 'termos_aceitos', pt.terms_accepted_at is not null,
    'regra', jsonb_build_object('pct', pt.commission_pct, 'carencia_dias', pt.hold_days, 'base', 'valor líquido recebido (valor pago menos a taxa do Asaas)',
                                'duracao', 'todo pagamento do cliente indicado, enquanto ele continuar pagando'),
    'totais', case when pt.terms_accepted_at is null then null else public._partner_totals(pt.id) end,
    'clientes', case when pt.terms_accepted_at is null then null else public._partner_clients(pt.id) end,
    'comissoes', case when pt.terms_accepted_at is null then null else public._partner_commissions(pt.id) end,
    'acertos', case when pt.terms_accepted_at is null then null else public._partner_payouts(pt.id) end);
end $$;

create or replace function public.admin_partners() returns jsonb
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'sem_permissao' using errcode = '42501'; end if;
  perform public._partner_release();
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.name, 'email', p.email, 'codigo', p.code, 'pct', p.commission_pct,
      'carencia_dias', p.hold_days, 'ativo', p.active, 'tem_conta', p.user_id is not null, 'termos_aceitos', p.terms_accepted_at is not null,
      'totais', public._partner_totals(p.id)) order by p.created_at desc) from partners p), '[]'::jsonb);
end $$;

-- p: {id?, email, name, commission_pct?, hold_days?, active?}. Parceiro novo NÃO precisa de conta: se a conta existir, já liga.
create or replace function public.admin_save_partner(p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare pid uuid := nullif(p->>'id', '')::uuid; uid uuid; pct numeric; hold int; cod text; mail text; n int := 0;
begin
  if not public.is_admin() then raise exception 'sem_permissao' using errcode = '42501'; end if;
  pct := coalesce(nullif(p->>'commission_pct', '')::numeric, app_setting('parceiro_comissao_pct', 20)::numeric);
  hold := coalesce(nullif(p->>'hold_days', '')::int, app_setting('parceiro_carencia_dias', 7)::int);
  if pid is not null then
    update partners set name = coalesce(nullif(trim(p->>'name'), ''), name), commission_pct = pct, hold_days = hold,
           active = coalesce((p->>'active')::boolean, active) where id = pid;
    if not found then raise exception 'parceiro_nao_encontrado'; end if;
    return jsonb_build_object('id', pid);
  end if;
  mail := lower(trim(coalesce(p->>'email', '')));
  if position('@' in mail) < 2 then raise exception 'email_invalido'; end if;
  if length(trim(coalesce(p->>'name', ''))) < 2 then raise exception 'nome_invalido'; end if;
  if exists(select 1 from partners where email = mail) then raise exception 'ja_e_parceiro'; end if;
  select id into uid from auth.users where lower(email) = mail;
  if uid is not null and exists(select 1 from partners where user_id = uid) then raise exception 'ja_e_parceiro'; end if;
  loop   -- código do link: letras e números sem confusão (sem 0, O, 1, I)
    cod := (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '') from generate_series(1, 6));
    exit when not exists(select 1 from partners where code = cod);
    n := n + 1; if n > 20 then raise exception 'sem_codigo'; end if;
  end loop;
  insert into partners(user_id, email, name, code, commission_pct, hold_days) values (uid, mail, trim(p->>'name'), cod, pct, hold) returning id into pid;
  return jsonb_build_object('id', pid, 'codigo', cod, 'tem_conta', uid is not null);
end $$;

revoke all on function public._partner_me() from public, anon, authenticated;
revoke all on function public.partner_accept_terms(), public.partner_dashboard(), public.admin_partners(), public.admin_save_partner(jsonb) from public, anon;
grant execute on function public.partner_accept_terms(), public.partner_dashboard(), public.admin_partners(), public.admin_save_partner(jsonb) to authenticated;

commit;
