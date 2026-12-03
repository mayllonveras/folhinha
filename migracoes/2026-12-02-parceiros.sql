-- Parceiros de venda: cadastro, atribuição, comissão e painel. Especificação: planos/PARCEIROS.md.
--
-- *** APLICADA EM PRODUÇÃO em 03/12/2026 (projeto folhinha-calculo), com autorização do professor. NÃO REAPLIQUE: ela cria tabelas. ***
--
-- O que muda
--  * app_settings: parceiro_comissao_pct (20) e parceiro_carencia_dias (7), os padrões de um parceiro novo. O /adm edita por parceiro.
--  * partners: o parceiro (conta de login + código do link ?p=CODIGO + % + carência + aceite dos termos).
--  * partner_referrals: qual conta veio de qual parceiro. Gravada UMA vez, no cadastro (handle_new_user lê o metadado "partner"),
--    e nunca muda. Parceiro inativo não recebe indicação nova; o e-mail do próprio parceiro não conta.
--  * partner_commissions: uma linha por pagamento confirmado de cliente indicado (comissão recorrente). A % e o valor líquido ficam
--    congelados na hora. Status: pendente (carência), liberada, paga, cancelada (estorno antes de pagar), estornada (estorno depois de
--    pagar: vira desconto no próximo acerto).
--  * partner_payouts: cada acerto manual (Pix) registrado pelo professor.
--  * billing_webhook: depois de processar o aviso do Asaas, chama _partner_event, que cria ou estorna a comissão.
--    Valor líquido = payment.netValue do Asaas; se o aviso não trouxer, usa o valor cobrado e marca net_known = false.
--  * Painel do parceiro: partner_accept_terms(), partner_dashboard(). Só o mínimo do cliente: primeiro nome + inicial, data, plano e situação.
--  * /adm: admin_partners(), admin_save_partner(), admin_partner_detail(), admin_register_payout().
--
-- Reverter: drop das funções partner_* / admin_partner* / _partner_*, das tabelas partner_payouts, partner_commissions, partner_referrals,
-- partners, das chaves de app_settings e restaurar handle_new_user e billing_webhook das migrações anteriores.
begin;

insert into public.app_settings(key, value, updated_at) values ('parceiro_comissao_pct', 20, now()), ('parceiro_carencia_dias', 7, now())
  on conflict (key) do nothing;

create table public.partners(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete restrict,
  name text not null check (length(trim(name)) between 2 and 80),
  code text not null unique check (code ~ '^[A-Z0-9]{4,20}$'),
  commission_pct numeric(5,2) not null check (commission_pct > 0 and commission_pct <= 100),
  hold_days int not null default 7 check (hold_days between 0 and 90),
  active boolean not null default true,
  terms_accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.partner_referrals(
  user_id uuid primary key references auth.users(id) on delete cascade,
  partner_id uuid not null references public.partners(id) on delete restrict,
  created_at timestamptz not null default now()
);
create index partner_referrals_partner on public.partner_referrals(partner_id, created_at desc);

create table public.partner_payouts(
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partners(id) on delete restrict,
  amount numeric(10,2) not null check (amount > 0),
  paid_at timestamptz not null default now(),
  receipt text not null default '',
  note text not null default '',
  created_by uuid
);

create table public.partner_commissions(
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partners(id) on delete restrict,
  payment_id text not null unique references public.payments(asaas_payment_id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  gross numeric(10,2) not null,
  net numeric(10,2) not null,
  net_known boolean not null default true,
  pct numeric(5,2) not null,
  amount numeric(10,2) not null,
  status text not null default 'pendente' check (status in ('pendente','liberada','paga','cancelada','estornada')),
  release_at timestamptz not null,
  payout_id uuid references public.partner_payouts(id),            -- acerto em que foi paga
  settled_payout_id uuid references public.partner_payouts(id),    -- estornada: acerto que descontou o valor
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index partner_commissions_partner on public.partner_commissions(partner_id, created_at desc);

alter table public.partners enable row level security;
alter table public.partner_referrals enable row level security;
alter table public.partner_payouts enable row level security;
alter table public.partner_commissions enable row level security;
revoke all on table public.partners, public.partner_referrals, public.partner_payouts, public.partner_commissions from anon, authenticated;

-- ---------- atribuição no cadastro ----------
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
  -- indicação de parceiro: só no cadastro, só parceiro ativo, nunca o próprio parceiro
  if pc <> '' then
    insert into partner_referrals(user_id, partner_id)
      select new.id, p.id from partners p join auth.users pu on pu.id = p.user_id
       where p.code = pc and p.active and lower(pu.email) is distinct from lower(coalesce(new.email, ''))
    on conflict (user_id) do nothing;
  end if;
  return new;
end $function$;

-- ---------- comissão a cada aviso de pagamento ----------
create or replace function public._partner_event(p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare ev text := p->>'event'; pay jsonb := p->'payment'; pr payments%rowtype; r partner_referrals%rowtype; pt partners%rowtype;
  gross numeric; net numeric; known boolean; amt numeric;
begin
  if pay is null or ev not in ('PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED', 'PAYMENT_REFUNDED', 'PAYMENT_CHARGEBACK_REQUESTED') then return null; end if;
  select * into pr from payments where asaas_payment_id = pay->>'id';
  if not found or pr.user_id is null then return null; end if;
  select * into r from partner_referrals where user_id = pr.user_id;
  if not found then return null; end if;
  select * into pt from partners where id = r.partner_id;

  if ev in ('PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED') then
    if not pt.active then return jsonb_build_object('partner', pt.id, 'skipped', 'parceiro_inativo'); end if;
    gross := coalesce(pr.value, (pay->>'value')::numeric, 0);
    known := (pay->>'netValue') is not null;
    net := least(coalesce((pay->>'netValue')::numeric, gross), gross);
    amt := round(net * pt.commission_pct / 100, 2);
    if amt <= 0 then return null; end if;
    insert into partner_commissions(partner_id, payment_id, user_id, gross, net, net_known, pct, amount, release_at)
      values (pt.id, pr.asaas_payment_id, pr.user_id, gross, net, known, pt.commission_pct, amt, now() + make_interval(days => pt.hold_days))
    on conflict (payment_id) do update   -- CONFIRMED e RECEIVED chegam para o mesmo pagamento: o valor líquido real vence o estimado, enquanto não liberou
      set gross = excluded.gross, net = excluded.net, net_known = excluded.net_known, amount = excluded.amount, updated_at = now()
      where partner_commissions.status = 'pendente' and (excluded.net_known or not partner_commissions.net_known);
    return jsonb_build_object('partner', pt.id, 'commission', pr.asaas_payment_id);
  end if;

  -- estorno ou chargeback
  update partner_commissions set status = case when status = 'paga' then 'estornada' else 'cancelada' end, updated_at = now()
   where payment_id = pr.asaas_payment_id and status in ('pendente', 'liberada', 'paga');
  return jsonb_build_object('partner', pt.id, 'reversed', pr.asaas_payment_id);
end $$;

-- igual à de 2026-11-18, com a comissão logo depois de processar o aviso (na mesma transação do processamento)
create or replace function public.billing_webhook(p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare eid text := p->>'id'; r jsonb; pe jsonb; done timestamptz;
begin
  if eid is null or p->>'event' is null then raise exception 'evento_invalido'; end if;
  insert into billing_events(id, event, payload) values (eid, p->>'event', p) on conflict (id) do nothing;
  select processed_at into done from billing_events where id = eid for update;
  if done is not null then return jsonb_build_object('duplicate', true); end if;
  begin
    r := public._billing_event(p);
    pe := public._partner_event(p);
    if pe is not null then r := coalesce(r, '{}'::jsonb) || jsonb_build_object('parceiro', pe); end if;
    update billing_events set processed_at = now(), result = r, error = null where id = eid;
  exception when others then
    update billing_events set error = sqlerrm where id = eid;
    return jsonb_build_object('error', sqlerrm);
  end;
  return r;
end $$;

-- passa as comissões que cumpriram a carência para "liberada" (sem agendador: roda antes de cada leitura e de cada acerto)
create or replace function public._partner_release() returns void
language sql security definer set search_path to 'public' as $$
  update partner_commissions set status = 'liberada', updated_at = now() where status = 'pendente' and release_at <= now()
$$;

-- "Maria S." a partir do nome do responsável
create or replace function public._partner_short_name(n text) returns text
language sql immutable as $$
  select case when nullif(trim(n), '') is null then 'Cliente'
    else split_part(trim(n), ' ', 1) || case when position(' ' in trim(n)) > 0
      then ' ' || upper(left((regexp_split_to_array(trim(n), '\s+'))[array_length(regexp_split_to_array(trim(n), '\s+'), 1)], 1)) || '.' else '' end end
$$;

-- situação do cliente para o parceiro: assinante | cancelado | teste | gratis (cupom e concessão não contam como assinante)
create or replace function public._partner_client_status(u uuid) returns text
language sql stable security definer set search_path to 'public' as $$
  select case
    when s.status in ('ativa', 'atrasada') then 'assinante'
    when s.status = 'cancelada' then 'cancelado'
    when exists(select 1 from entitlements e where e.user_id = u and e.source = 'teste' and e.revoked_at is null and (e.ends_at is null or e.ends_at > now())) then 'teste'
    else 'gratis' end
  from (select 1) d left join lateral (select status from subscriptions where user_id = u and status in ('ativa','atrasada','cancelada') order by created_at desc limit 1) s on true
$$;

create or replace function public._partner_clients(pid uuid) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'nome', public._partner_short_name(pf.name), 'cadastro', r.created_at::date,
      'plano', (select plan from subscriptions s where s.user_id = r.user_id and s.status in ('ativa','atrasada','cancelada') order by s.created_at desc limit 1),
      'situacao', public._partner_client_status(r.user_id),
      'comissao', coalesce((select sum(c.amount) from partner_commissions c where c.user_id = r.user_id and c.status in ('pendente','liberada','paga')), 0)
    ) order by r.created_at desc), '[]'::jsonb)
  from partner_referrals r left join profiles pf on pf.id = r.user_id where r.partner_id = pid
$$;

create or replace function public._partner_totals(pid uuid) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'cadastros', (select count(*) from partner_referrals where partner_id = pid),
    'assinantes', (select count(*) from partner_referrals r where r.partner_id = pid and public._partner_client_status(r.user_id) = 'assinante'),
    'em_teste', (select count(*) from partner_referrals r where r.partner_id = pid and public._partner_client_status(r.user_id) = 'teste'),
    'cancelados', (select count(*) from partner_referrals r where r.partner_id = pid and public._partner_client_status(r.user_id) = 'cancelado'),
    'pendente', coalesce((select sum(amount) from partner_commissions where partner_id = pid and status = 'pendente'), 0),
    'liberada', coalesce((select sum(amount) from partner_commissions where partner_id = pid and status = 'liberada'), 0),
    'a_descontar', coalesce((select sum(amount) from partner_commissions where partner_id = pid and status = 'estornada' and settled_payout_id is null), 0),
    'paga', coalesce((select sum(amount) from partner_payouts where partner_id = pid), 0))
$$;

create or replace function public._partner_commissions(pid uuid) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object('data', c.created_at::date, 'liquido', c.net, 'liquido_confirmado', c.net_known, 'pct', c.pct,
      'valor', c.amount, 'status', c.status, 'libera_em', c.release_at::date) order by c.created_at desc), '[]'::jsonb)
  from (select * from partner_commissions where partner_id = pid order by created_at desc limit 300) c
$$;

create or replace function public._partner_payouts(pid uuid) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object('data', paid_at::date, 'valor', amount, 'comprovante', receipt, 'obs', note) order by paid_at desc), '[]'::jsonb)
  from partner_payouts where partner_id = pid
$$;

-- ---------- painel do parceiro ----------
create or replace function public.partner_accept_terms() returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is null then raise exception 'nao_autenticado' using errcode = '28000'; end if;
  update partners set terms_accepted_at = coalesce(terms_accepted_at, now()) where user_id = auth.uid();
  if not found then raise exception 'nao_e_parceiro' using errcode = '42501'; end if;
end $$;

create or replace function public.partner_dashboard() returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare pt partners%rowtype;
begin
  if auth.uid() is null then raise exception 'nao_autenticado' using errcode = '28000'; end if;
  select * into pt from partners where user_id = auth.uid();
  if not found then raise exception 'nao_e_parceiro' using errcode = '42501'; end if;
  perform public._partner_release();
  return jsonb_build_object(
    'nome', pt.name, 'codigo', pt.code, 'ativo', pt.active, 'termos_aceitos', pt.terms_accepted_at is not null,
    'regra', jsonb_build_object('pct', pt.commission_pct, 'carencia_dias', pt.hold_days, 'base', 'valor líquido recebido (valor pago menos a taxa do Asaas)',
                                'duracao', 'todo pagamento do cliente indicado, enquanto ele continuar pagando'),
    -- sem aceitar os termos, o parceiro só vê a regra
    'totais', case when pt.terms_accepted_at is null then null else public._partner_totals(pt.id) end,
    'clientes', case when pt.terms_accepted_at is null then null else public._partner_clients(pt.id) end,
    'comissoes', case when pt.terms_accepted_at is null then null else public._partner_commissions(pt.id) end,
    'acertos', case when pt.terms_accepted_at is null then null else public._partner_payouts(pt.id) end);
end $$;

-- ---------- /adm ----------
create or replace function public.admin_partners() returns jsonb
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'sem_permissao' using errcode = '42501'; end if;
  perform public._partner_release();
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.name, 'email', u.email, 'codigo', p.code, 'pct', p.commission_pct,
      'carencia_dias', p.hold_days, 'ativo', p.active, 'termos_aceitos', p.terms_accepted_at is not null, 'totais', public._partner_totals(p.id))
      order by p.created_at desc) from partners p join auth.users u on u.id = p.user_id), '[]'::jsonb);
end $$;

-- p: {id?, email, name, commission_pct?, hold_days?, active?}. Parceiro novo exige conta já cadastrada com aquele e-mail.
create or replace function public.admin_save_partner(p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare pid uuid := nullif(p->>'id', '')::uuid; uid uuid; pct numeric; hold int; cod text; n int := 0;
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
  select id into uid from auth.users where lower(email) = lower(trim(coalesce(p->>'email', '')));
  if uid is null then raise exception 'conta_nao_encontrada'; end if;
  if exists(select 1 from partners where user_id = uid) then raise exception 'ja_e_parceiro'; end if;
  loop   -- código do link: letras e números sem confusão (sem 0, O, 1, I)
    cod := (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '') from generate_series(1, 6));
    exit when not exists(select 1 from partners where code = cod);
    n := n + 1; if n > 20 then raise exception 'sem_codigo'; end if;
  end loop;
  insert into partners(user_id, name, code, commission_pct, hold_days) values (uid, trim(p->>'name'), cod, pct, hold) returning id into pid;
  return jsonb_build_object('id', pid, 'codigo', cod);
end $$;

create or replace function public.admin_partner_detail(p_id uuid) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'sem_permissao' using errcode = '42501'; end if;
  perform public._partner_release();
  if not exists(select 1 from partners where id = p_id) then raise exception 'parceiro_nao_encontrado'; end if;
  return jsonb_build_object('totais', public._partner_totals(p_id), 'clientes', public._partner_clients(p_id),
    'comissoes', public._partner_commissions(p_id), 'acertos', public._partner_payouts(p_id));
end $$;

-- Registra o Pix feito ao parceiro: paga todas as comissões liberadas e desconta os estornos pendentes. Valor final precisa ser positivo.
create or replace function public.admin_register_payout(p_partner uuid, p_receipt text default '', p_note text default '') returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare pos numeric; neg numeric; total numeric; pid uuid;
begin
  if not public.is_admin() then raise exception 'sem_permissao' using errcode = '42501'; end if;
  perform 1 from partners where id = p_partner for update;
  if not found then raise exception 'parceiro_nao_encontrado'; end if;
  perform public._partner_release();
  select coalesce(sum(amount), 0) into pos from partner_commissions where partner_id = p_partner and status = 'liberada';
  select coalesce(sum(amount), 0) into neg from partner_commissions where partner_id = p_partner and status = 'estornada' and settled_payout_id is null;
  total := pos - neg;
  if total <= 0 then raise exception 'saldo_nao_positivo'; end if;
  insert into partner_payouts(partner_id, amount, receipt, note, created_by) values (p_partner, total, left(coalesce(p_receipt, ''), 200), left(coalesce(p_note, ''), 500), auth.uid())
    returning id into pid;
  update partner_commissions set status = 'paga', payout_id = pid, updated_at = now() where partner_id = p_partner and status = 'liberada';
  update partner_commissions set settled_payout_id = pid, updated_at = now() where partner_id = p_partner and status = 'estornada' and settled_payout_id is null;
  return jsonb_build_object('id', pid, 'valor', total, 'comissoes', pos, 'descontado', neg);
end $$;

-- ---------- permissões ----------
revoke all on function public._partner_event(jsonb), public._partner_release(), public._partner_short_name(text), public._partner_client_status(uuid),
  public._partner_clients(uuid), public._partner_totals(uuid), public._partner_commissions(uuid), public._partner_payouts(uuid) from public, anon, authenticated;
revoke all on function public.partner_accept_terms(), public.partner_dashboard(), public.admin_partners(), public.admin_save_partner(jsonb),
  public.admin_partner_detail(uuid), public.admin_register_payout(uuid, text, text) from public, anon;
grant execute on function public.partner_accept_terms(), public.partner_dashboard(), public.admin_partners(), public.admin_save_partner(jsonb),
  public.admin_partner_detail(uuid), public.admin_register_payout(uuid, text, text) to authenticated;
revoke all on function public.billing_webhook(jsonb) from public, anon, authenticated;
grant execute on function public.billing_webhook(jsonb) to service_role;

commit;
