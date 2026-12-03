-- *** APLICADA EM PRODUÇÃO em 03/12/2026 (projeto folhinha-calculo), com autorização do professor. Só troca a função partner_dashboard; reaplicar é inofensivo. ***
-- O painel do parceiro passa a MOSTRAR (só leitura) as vantagens que o professor definiu no /adm:
--   vantagens.indicados: o cupom que o link dele aplica (código e texto, ex.: "20% de desconto") e os dias de teste VIP dos indicados;
--   vantagens.parceiro: o privilégio dele como usuário (tipo, valor e se já foi concedido).
-- Quem decide e edita continua sendo só o /adm (admin_save_partner exige administrador). Sobre 2026-12-03-parceiro-beneficios.sql.
-- Reverter: restaurar partner_dashboard de 2026-12-03-parceiro-sem-conta.sql.
begin;

create or replace function public.partner_dashboard() returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare pt partners%rowtype; pid uuid; cp coupons%rowtype;
begin
  if auth.uid() is null then raise exception 'nao_autenticado' using errcode = '28000'; end if;
  pid := public._partner_me();
  if pid is null then raise exception 'nao_e_parceiro' using errcode = '42501'; end if;
  select * into pt from partners where id = pid;
  perform public._partner_release();
  if pt.ref_coupon is not null then select * into cp from coupons where code = pt.ref_coupon; end if;
  return jsonb_build_object(
    'nome', pt.name, 'codigo', pt.code, 'ativo', pt.active, 'termos_aceitos', pt.terms_accepted_at is not null,
    'regra', jsonb_build_object('pct', pt.commission_pct, 'carencia_dias', pt.hold_days, 'base', 'valor líquido recebido (valor pago menos a taxa do Asaas)',
                                'duracao', 'todo pagamento do cliente indicado, enquanto ele continuar pagando'),
    'vantagens', jsonb_build_object(
      'indicados', jsonb_build_object(
        'cupom', case when cp.code is not null and cp.active then cp.code end,
        'cupom_texto', case when cp.code is not null and cp.active then public._coupon_text(cp) end,
        'teste_dias', coalesce(pt.ref_trial_days, app_setting('plano_teste_dias', 14)::int, 14)),
      'parceiro', jsonb_build_object('tipo', pt.perk_kind, 'valor', pt.perk_value, 'concedido', pt.perk_granted_at is not null)),
    'totais', case when pt.terms_accepted_at is null then null else public._partner_totals(pt.id) end,
    'clientes', case when pt.terms_accepted_at is null then null else public._partner_clients(pt.id) end,
    'comissoes', case when pt.terms_accepted_at is null then null else public._partner_commissions(pt.id) end,
    'acertos', case when pt.terms_accepted_at is null then null else public._partner_payouts(pt.id) end);
end $$;

revoke all on function public.partner_dashboard() from public, anon;
grant execute on function public.partner_dashboard() to authenticated;

commit;
