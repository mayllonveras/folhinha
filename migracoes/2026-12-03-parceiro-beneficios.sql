-- *** APLICADA EM PRODUÇÃO em 03/12/2026 (projeto folhinha-calculo), com autorização do professor. NÃO REAPLIQUE: ela altera tabelas. ***
-- Parceiros: privilégio do parceiro como usuário e benefício dos clientes indicados, definidos no cadastro do parceiro.
-- Sobre 2026-12-02-parceiros.sql e 2026-12-03-parceiro-sem-conta.sql.
--
-- Privilégio do PARCEIRO (partners.perk_kind / perk_value), concedido UMA vez à conta dele:
--   nenhum | vitalicio (VIP vitalício) | meses (VIP por N meses) | percentual / valor (desconto guardado na assinatura dele, para sempre).
--   Se o parceiro ainda não tem conta, é concedido automaticamente no 1º acesso (quando a conta é ligada pelo e-mail confirmado).
--   Se o professor mudar o privilégio DEPOIS de concedido, nada muda na conta: a mudança só vale para quem ainda não recebeu.
--   VIP concedido sai pela aba Contas (revogar). O desconto vira um cupom de 1 uso (PARC-CÓDIGO), gasto na hora, que ninguém mais usa.
--
-- Benefício dos INDICADOS:
--   partners.ref_coupon: cupom existente que o link ?p=CODIGO aplica (desconto, meses de VIP...). Valem as regras do próprio cupom.
--   partners.ref_trial_days: dias de teste VIP no lugar dos 14 padrão, só para contas novas que entram pelo link (handle_new_user).
--   partner_public(código): devolve só o cupom do link (a tela guarda e aplica depois de entrar). Liberada para o site sem login.
--   Mudar esses dois valendo só para quem se cadastrar depois; quem já entrou mantém o que recebeu.
--
-- Reverter: restaurar as funções das migrações anteriores e dropar as colunas novas e partner_public.
begin;

alter table public.partners
  add column perk_kind text not null default 'nenhum' check (perk_kind in ('nenhum','vitalicio','meses','percentual','valor')),
  add column perk_value numeric(8,2) not null default 0,
  add column perk_granted_at timestamptz,
  add column ref_coupon text references public.coupons(code) on update cascade,
  add column ref_trial_days int check (ref_trial_days between 1 and 365),
  add constraint partners_perk_value check (case perk_kind
    when 'meses' then perk_value between 1 and 120 and perk_value = trunc(perk_value)
    when 'percentual' then perk_value between 1 and 100
    when 'valor' then perk_value between 0.01 and 9999
    else perk_value = 0 end);

-- concede o privilégio à conta do parceiro (uma vez só)
create or replace function public._partner_grant_perk(pid uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare pt partners%rowtype; k text; base timestamptz;
begin
  select * into pt from partners where id = pid for update;
  if not found or pt.user_id is null or pt.perk_granted_at is not null or pt.perk_kind = 'nenhum' then return; end if;
  if pt.perk_kind in ('vitalicio', 'meses') then
    base := public._vip_until(pt.user_id);
    if base is null or base = 'infinity'::timestamptz or base < now() then base := now(); end if;
    insert into entitlements(user_id, source, ends_at, note)
      values (pt.user_id, 'concessao', case when pt.perk_kind = 'vitalicio' then null else base + make_interval(months => pt.perk_value::int) end, 'Parceria ' || pt.code);
  else
    k := 'PARC-' || pt.code;
    insert into coupons(code, kind, value, plans, max_uses, note)
      values (k, pt.perk_kind, pt.perk_value, 'ambos', 1, left('Privilégio do parceiro ' || pt.name, 200)) on conflict (code) do nothing;
    update coupon_redemptions set status = 'cancelado' where user_id = pt.user_id and status = 'reservado';
    insert into coupon_redemptions(code, user_id, status) values (k, pt.user_id, 'reservado') on conflict (code, user_id) do nothing;
  end if;
  update partners set perk_granted_at = now() where id = pid;
end $$;

create or replace function public._partner_me() returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare uid uuid := auth.uid(); pid uuid;
begin
  if uid is null then return null; end if;
  select id into pid from partners where user_id = uid;
  if pid is not null then return pid; end if;
  -- 1º acesso: liga pelo e-mail confirmado da conta e concede o privilégio combinado
  update partners set user_id = uid
   where user_id is null and email = (select lower(trim(email)) from auth.users where id = uid and email_confirmed_at is not null)
  returning id into pid;
  if pid is not null then perform public._partner_grant_perk(pid); end if;
  return pid;
end $$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c text := new.raw_user_meta_data->>'consent'; pc text := upper(trim(coalesce(new.raw_user_meta_data->>'partner', '')));
  pt partners%rowtype; days int;
begin
  insert into profiles(id,name,role,data_consent,data_consent_at) values (new.id,
    left(coalesce(new.raw_user_meta_data->>'name',''),60),
    case when new.raw_user_meta_data->>'role'='professor' then 'professor' else 'pai' end,
    case c when 'true' then true when 'false' then false end,
    case when c in ('true','false') then now() end);
  -- parceiro da indicação: só no cadastro, só parceiro ativo, nunca o próprio parceiro (mesmo e-mail)
  if pc <> '' then
    select * into pt from partners p where p.code = pc and p.active and p.email is distinct from lower(trim(coalesce(new.email, '')));
  end if;
  -- teste do VIP para toda conta nova (o parceiro pode dar mais dias aos indicados)
  days := coalesce(pt.ref_trial_days, app_setting('plano_teste_dias', 14)::int, 14);
  insert into entitlements(user_id, source, ends_at, note)
    values (new.id, 'teste', now() + make_interval(days => days), 'Teste de boas-vindas');
  if pt.id is not null then
    insert into partner_referrals(user_id, partner_id) values (new.id, pt.id) on conflict (user_id) do nothing;
  end if;
  return new;
end $function$;

-- o site (sem login) pergunta qual cupom o link do parceiro aplica
create or replace function public.partner_public(p_code text) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('cupom', p.ref_coupon) from partners p
   where p.code = upper(trim(coalesce(p_code, ''))) and p.active and p.ref_coupon is not null
$$;

create or replace function public.admin_partners() returns jsonb
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'sem_permissao' using errcode = '42501'; end if;
  perform public._partner_release();
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.name, 'email', p.email, 'codigo', p.code, 'pct', p.commission_pct,
      'carencia_dias', p.hold_days, 'ativo', p.active, 'tem_conta', p.user_id is not null, 'termos_aceitos', p.terms_accepted_at is not null,
      'privilegio', p.perk_kind, 'privilegio_valor', p.perk_value, 'privilegio_concedido', p.perk_granted_at is not null,
      'cupom_indicados', p.ref_coupon, 'teste_dias_indicados', p.ref_trial_days,
      'totais', public._partner_totals(p.id)) order by p.created_at desc) from partners p), '[]'::jsonb);
end $$;

-- p: {id?, email, name, commission_pct?, hold_days?, active?, perk_kind?, perk_value?, ref_coupon?, ref_trial_days?}
create or replace function public.admin_save_partner(p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare pid uuid := nullif(p->>'id', '')::uuid; uid uuid; pct numeric; hold int; cod text; mail text; n int := 0;
  pk text; pv numeric; rc text; rt int;
begin
  if not public.is_admin() then raise exception 'sem_permissao' using errcode = '42501'; end if;
  if pid is not null then
    if not exists(select 1 from partners where id = pid) then raise exception 'parceiro_nao_encontrado'; end if;
    update partners set
      name = coalesce(nullif(trim(p->>'name'), ''), name),
      commission_pct = coalesce(nullif(p->>'commission_pct', '')::numeric, commission_pct),
      hold_days = coalesce(nullif(p->>'hold_days', '')::int, hold_days),
      active = coalesce((p->>'active')::boolean, active),
      perk_kind = case when p ? 'perk_kind' then coalesce(nullif(p->>'perk_kind', ''), 'nenhum') else perk_kind end,
      perk_value = case when p ? 'perk_kind' then coalesce(nullif(p->>'perk_value', '')::numeric, 0) else perk_value end,
      ref_coupon = case when p ? 'ref_coupon' then nullif(upper(trim(p->>'ref_coupon')), '') else ref_coupon end,
      ref_trial_days = case when p ? 'ref_trial_days' then nullif(p->>'ref_trial_days', '')::int else ref_trial_days end
     where id = pid;
    perform public._partner_grant_perk(pid);   -- só concede se ainda não foi concedido e o parceiro já tem conta
    return jsonb_build_object('id', pid);
  end if;
  pct := coalesce(nullif(p->>'commission_pct', '')::numeric, app_setting('parceiro_comissao_pct', 20)::numeric);
  hold := coalesce(nullif(p->>'hold_days', '')::int, app_setting('parceiro_carencia_dias', 7)::int);
  mail := lower(trim(coalesce(p->>'email', '')));
  if position('@' in mail) < 2 then raise exception 'email_invalido'; end if;
  if length(trim(coalesce(p->>'name', ''))) < 2 then raise exception 'nome_invalido'; end if;
  if exists(select 1 from partners where email = mail) then raise exception 'ja_e_parceiro'; end if;
  select id into uid from auth.users where lower(email) = mail;
  if uid is not null and exists(select 1 from partners where user_id = uid) then raise exception 'ja_e_parceiro'; end if;
  pk := coalesce(nullif(p->>'perk_kind', ''), 'nenhum');
  pv := coalesce(nullif(p->>'perk_value', '')::numeric, 0);
  rc := nullif(upper(trim(coalesce(p->>'ref_coupon', ''))), '');
  rt := nullif(p->>'ref_trial_days', '')::int;
  loop   -- código do link: letras e números sem confusão (sem 0, O, 1, I)
    cod := (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '') from generate_series(1, 6));
    exit when not exists(select 1 from partners where code = cod);
    n := n + 1; if n > 20 then raise exception 'sem_codigo'; end if;
  end loop;
  insert into partners(user_id, email, name, code, commission_pct, hold_days, perk_kind, perk_value, ref_coupon, ref_trial_days)
    values (uid, mail, trim(p->>'name'), cod, pct, hold, pk, pv, rc, rt) returning id into pid;
  perform public._partner_grant_perk(pid);   -- se a conta já existe, concede já
  return jsonb_build_object('id', pid, 'codigo', cod, 'tem_conta', uid is not null);
end $$;

revoke all on function public._partner_grant_perk(uuid), public._partner_me() from public, anon, authenticated;
revoke all on function public.admin_partners(), public.admin_save_partner(jsonb) from public, anon;
grant execute on function public.admin_partners(), public.admin_save_partner(jsonb) to authenticated;
revoke all on function public.partner_public(text) from public;
grant execute on function public.partner_public(text) to anon, authenticated;

commit;
