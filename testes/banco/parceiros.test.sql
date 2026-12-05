\set ON_ERROR_STOP 0
\pset tuples_only on
create temp table res(nome text, ok boolean, detalhe text);
grant all on res to public;
create function pg_temp.t(n text, c boolean, d text default '') returns void language sql as $$ insert into res values (n, coalesce(c,false), d) $$;
create function pg_temp.err(q text) returns text language plpgsql as $$ begin execute q; return 'ok'; exception when others then return sqlerrm; end $$;
create function pg_temp.como(u text) returns void language sql as $$ select set_config('app.uid', coalesce(u,''), false) $$;
-- aviso do Asaas; net nulo = aviso sem netValue
create function pg_temp.pay(evid text, ev text, pid text, sub text, cus text, val numeric, net numeric, due date) returns jsonb language sql as $$
  select public.billing_webhook(jsonb_build_object('id', evid, 'event', ev,
    'payment', jsonb_strip_nulls(jsonb_build_object('id', pid, 'subscription', sub, 'customer', cus, 'value', val, 'netValue', net, 'dueDate', due::text,
      'status', 'RECEIVED', 'billingType', 'PIX', 'invoiceUrl', 'https://x/' || pid)))) $$;

-- AD admin, PA parceiro, CA cliente indicado, CB cliente sem parceiro, CC cliente indicado por parceiro inativo
insert into auth.users(id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000ad', 'gradematic@gmail.com', '{}'),
  ('00000000-0000-0000-0000-0000000000a1', 'parceiro@teste.local', '{"name":"Paulo Parceiro"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'parceiro2@teste.local', '{"name":"Outro Parceiro"}');
select pg_temp.como('00000000-0000-0000-0000-0000000000ad');
select public.admin_save_partner('{"email":"parceiro@teste.local","name":"Paulo Parceiro","commission_pct":20,"hold_days":7}') as sp \gset
select (:'sp'::jsonb->>'codigo') as cod, (:'sp'::jsonb->>'id') as pid \gset
select public.admin_save_partner('{"email":"parceiro2@teste.local","name":"Outro Parceiro"}') as sp2 \gset
select (:'sp2'::jsonb->>'codigo') as cod2, (:'sp2'::jsonb->>'id') as pid2 \gset
select pg_temp.t('código do parceiro tem 6 caracteres', length(:'cod')=6);
select pg_temp.t('padrões do /adm valem para parceiro novo', (select commission_pct=20 and hold_days=7 from partners where id=:'pid2'));
-- parceiro SEM conta (ex.: alguém do marketing): cadastra só e-mail e nome
select public.admin_save_partner('{"email":"  Marketing@Teste.Local ","name":"Marta Marketing"}') as sm \gset
select (:'sm'::jsonb->>'codigo') as codm, (:'sm'::jsonb->>'id') as pidm \gset
select pg_temp.t('parceiro sem conta é cadastrado, com código e e-mail em minúsculas', (:'sm'::jsonb->>'tem_conta')='false' and length(:'codm')=6
  and (select email='marketing@teste.local' and user_id is null from partners where id=:'pidm'));
select pg_temp.t('e-mail repetido (mesmo com outra caixa) é recusado', pg_temp.err($$select public.admin_save_partner('{"email":"MARKETING@teste.local","name":"Outra Marta"}')$$) like '%ja_e_parceiro%');
select pg_temp.t('e-mail inválido e nome curto são recusados', pg_temp.err($$select public.admin_save_partner('{"email":"semarroba","name":"Fulano"}')$$) like '%email_invalido%'
  and pg_temp.err($$select public.admin_save_partner('{"email":"x@y.com","name":"F"}')$$) like '%nome_invalido%');
select pg_temp.t('admin vê o parceiro sem conta marcado', (select bool_and(not tem_conta) from jsonb_to_recordset(public.admin_partners()) as x(id uuid, tem_conta boolean) where id=:'pidm'::uuid));
select pg_temp.t('mesma conta não vira parceiro duas vezes', pg_temp.err($$select public.admin_save_partner('{"email":"parceiro@teste.local","name":"Paulo"}')$$) like '%ja_e_parceiro%');
select public.admin_save_partner(jsonb_build_object('id', :'pid2', 'active', false, 'commission_pct', 20, 'hold_days', 7));

insert into auth.users(id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000b1', 'a@teste.local', jsonb_build_object('name', 'Maria da Silva Souza', 'partner', lower(:'cod'))),
  ('00000000-0000-0000-0000-0000000000b2', 'b@teste.local', '{"name":"Sem Parceiro"}'),
  ('00000000-0000-0000-0000-0000000000b3', 'c@teste.local', jsonb_build_object('name', 'Inativo Indicado', 'partner', :'cod2')),
  ('00000000-0000-0000-0000-0000000000b4', 'parceiro@teste.local', jsonb_build_object('name', 'Paulo de novo', 'partner', :'cod')),
  ('00000000-0000-0000-0000-0000000000b5', 'd@teste.local', '{"name":"Codigo Errado","partner":"ZZZZZZ"}');
select pg_temp.t('cadastro com o link grava o parceiro (código em minúsculas também vale)', (select partner_id::text=:'pid' from partner_referrals where user_id='00000000-0000-0000-0000-0000000000b1'));
select pg_temp.t('cadastro sem código não tem parceiro', not exists(select 1 from partner_referrals where user_id='00000000-0000-0000-0000-0000000000b2'));
select pg_temp.t('parceiro inativo não recebe indicação', not exists(select 1 from partner_referrals where user_id='00000000-0000-0000-0000-0000000000b3'));
select pg_temp.t('e-mail do próprio parceiro não conta', not exists(select 1 from partner_referrals where user_id='00000000-0000-0000-0000-0000000000b4'));
select pg_temp.t('código inexistente é ignorado e o cadastro funciona', not exists(select 1 from partner_referrals where user_id='00000000-0000-0000-0000-0000000000b5')
  and exists(select 1 from profiles where id='00000000-0000-0000-0000-0000000000b5'));
select pg_temp.t('indicação não muda depois (chave única)', pg_temp.err($$insert into partner_referrals(user_id, partner_id) values ('00000000-0000-0000-0000-0000000000b1', (select id from partners limit 1))$$) like '%duplicate%');

-- assinatura mensal do cliente indicado (B1) e do cliente sem parceiro (B2)
delete from entitlements where user_id in ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2');
select public.billing_set_customer('00000000-0000-0000-0000-0000000000b1', 'cus_a');
select public.billing_start('00000000-0000-0000-0000-0000000000b1', 'mensal', 'cartao', 'cus_a', null, 'sub_a', 'https://x/a', public.billing_quote('00000000-0000-0000-0000-0000000000b1', 'mensal'));
select public.billing_set_customer('00000000-0000-0000-0000-0000000000b2', 'cus_b');
select public.billing_start('00000000-0000-0000-0000-0000000000b2', 'mensal', 'cartao', 'cus_b', null, 'sub_b', 'https://x/b', public.billing_quote('00000000-0000-0000-0000-0000000000b2', 'mensal'));

select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
select pg_temp.t('antes de aceitar os termos o parceiro só vê a regra', (select d->'clientes' = 'null'::jsonb and d->'totais' = 'null'::jsonb and (d->'regra'->>'pct')::numeric=20 and (d->>'termos_aceitos')='false' from (select public.partner_dashboard() d) x));
select public.partner_accept_terms();
select pg_temp.t('cliente em teste aparece como teste (sem assinatura ainda: grátis)', (select d->'clientes'->0->>'situacao'='gratis' from (select public.partner_dashboard() d) x));

-- ---------- comissão ----------
select pg_temp.pay('e1', 'PAYMENT_CONFIRMED', 'p1', 'sub_a', 'cus_a', 24.90, null, current_date);
select pg_temp.t('1º aviso sem netValue: comissão sobre o valor cobrado, marcada como estimada', (select net=24.90 and not net_known and amount=4.98 and pct=20 and status='pendente' from partner_commissions where payment_id='p1'));
select pg_temp.pay('e2', 'PAYMENT_RECEIVED', 'p1', 'sub_a', 'cus_a', 24.90, 24.19, current_date);
select pg_temp.t('RECEIVED traz o líquido real e corrige, sem duplicar', (select count(*)=1 and min(net)=24.19 and min(amount)=4.84 and bool_and(net_known) from partner_commissions where payment_id='p1'));
select pg_temp.pay('e3', 'PAYMENT_RECEIVED', 'pb', 'sub_b', 'cus_b', 24.90, 24.19, current_date);
select pg_temp.t('cliente sem parceiro não gera comissão', (select count(*)=1 from partner_commissions));
select pg_temp.t('assinatura continua funcionando (VIP e ciclo)', (select status='ativa' and paid_cycles=1 from subscriptions where asaas_subscription_id='sub_a') and public._is_vip('00000000-0000-0000-0000-0000000000b1'));
select pg_temp.t('aviso repetido não duplica', (public.billing_webhook((select payload from billing_events where id='e2'))->>'duplicate')='true' and (select count(*)=1 from partner_commissions));
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
select pg_temp.t('painel: pendente e cliente como assinante, só o mínimo', (select (d->'totais'->>'pendente')::numeric=4.84 and d->'clientes'->0->>'nome'='Maria S.' and d->'clientes'->0->>'situacao'='assinante'
  and d->'clientes'->0->>'plano'='mensal' and (d->'totais'->>'assinantes')::int=1 and (d->'totais'->>'cadastros')::int=1
  and not (d->'clientes'->0 ? 'email') and not (d->'clientes'->0 ? 'user_id') and not (d->'clientes'->0 ? 'id') from (select public.partner_dashboard() d) x));
select pg_temp.t('parceiro não vê dados fora da regra: nenhum e-mail no painel', (select position('a@teste.local' in public.partner_dashboard()::text)=0));

-- carência: libera depois dos dias
update partner_commissions set release_at = now() - interval '1 minute' where payment_id='p1';
select pg_temp.t('passada a carência a comissão fica liberada', (select (d->'totais'->>'liberada')::numeric=4.84 and (d->'totais'->>'pendente')::numeric=0 from (select public.partner_dashboard() d) x));

-- 2º pagamento (próximo mês) e acerto
select pg_temp.pay('e4', 'PAYMENT_RECEIVED', 'p2', 'sub_a', 'cus_a', 24.90, 24.19, (current_date + interval '1 month')::date);
update partner_commissions set release_at = now() - interval '1 minute' where payment_id='p2';
select pg_temp.como('00000000-0000-0000-0000-0000000000ad');
select public.admin_register_payout(:'pid'::uuid, 'PIX-123', 'novembro') as po \gset
select pg_temp.t('acerto soma as duas liberadas e marca como pagas', (:'po'::jsonb->>'valor')::numeric=9.68 and (select count(*)=2 and bool_and(payout_id is not null) from partner_commissions where status='paga'), :'po');
select pg_temp.t('sem saldo não registra acerto', pg_temp.err($$select public.admin_register_payout('$$ || :'pid' || $$'::uuid)$$) like '%saldo_nao_positivo%');

-- ---------- estorno ----------
select pg_temp.pay('e5', 'PAYMENT_RECEIVED', 'p3', 'sub_a', 'cus_a', 24.90, 24.19, (current_date + interval '2 month')::date);
select pg_temp.pay('e6', 'PAYMENT_REFUNDED', 'p3', 'sub_a', 'cus_a', 24.90, 24.19, (current_date + interval '2 month')::date);
select pg_temp.t('estorno antes de pagar a comissão: cancelada', (select status='cancelada' from partner_commissions where payment_id='p3'));
select pg_temp.pay('e7', 'PAYMENT_REFUNDED', 'p2', 'sub_a', 'cus_a', 24.90, 24.19, (current_date + interval '1 month')::date);
select pg_temp.t('estorno de comissão já paga: estornada, a descontar', (select status='estornada' and settled_payout_id is null from partner_commissions where payment_id='p2'));
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
select pg_temp.t('painel mostra o valor a descontar', (select (d->'totais'->>'a_descontar')::numeric=4.84 and (d->'totais'->>'paga')::numeric=9.68 from (select public.partner_dashboard() d) x));
-- novo pagamento: o acerto desconta o estorno
select pg_temp.pay('e8', 'PAYMENT_RECEIVED', 'p4', 'sub_a', 'cus_a', 24.90, 24.19, (current_date + interval '3 month')::date);
update partner_commissions set release_at = now() - interval '1 minute' where payment_id='p4';
select pg_temp.como('00000000-0000-0000-0000-0000000000ad');
select pg_temp.t('liberada igual ao estorno: saldo zero, sem acerto', pg_temp.err($$select public.admin_register_payout('$$ || :'pid' || $$'::uuid)$$) like '%saldo_nao_positivo%');
select pg_temp.pay('e9', 'PAYMENT_RECEIVED', 'p5', 'sub_a', 'cus_a', 24.90, 24.19, (current_date + interval '4 month')::date);
update partner_commissions set release_at = now() - interval '1 minute' where payment_id='p5';
select public.admin_register_payout(:'pid'::uuid) as po2 \gset
select pg_temp.t('acerto desconta o estorno anterior', (:'po2'::jsonb->>'valor')::numeric=4.84 and (:'po2'::jsonb->>'descontado')::numeric=4.84
  and (select settled_payout_id is not null from partner_commissions where payment_id='p2'), :'po2');
select public.admin_save_partner(jsonb_build_object('id', :'pid', 'commission_pct', 30, 'hold_days', 7));
select pg_temp.pay('e10', 'PAYMENT_RECEIVED', 'p6', 'sub_a', 'cus_a', 24.90, 24.19, (current_date + interval '5 month')::date);
select pg_temp.t('% novo vale no pagamento novo e o antigo não muda', (select pct=30 and amount=7.26 from partner_commissions where payment_id='p6') and (select pct=20 and amount=4.84 from partner_commissions where payment_id='p5'));
select public.admin_save_partner(jsonb_build_object('id', :'pid', 'commission_pct', 30, 'hold_days', 7, 'active', false));
select pg_temp.pay('e11', 'PAYMENT_RECEIVED', 'p7', 'sub_a', 'cus_a', 24.90, 24.19, (current_date + interval '6 month')::date);
select pg_temp.t('parceiro inativo não gera comissão nova', not exists(select 1 from partner_commissions where payment_id='p7'));

-- ---------- /adm e permissões ----------
select pg_temp.t('admin lista parceiros com totais', (select jsonb_array_length(public.admin_partners())=3 and public.admin_partners()->0 ? 'totais'));
select pg_temp.t('admin vê o detalhe do parceiro', (select jsonb_array_length(public.admin_partner_detail(:'pid'::uuid)->'clientes')=1));
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
select pg_temp.t('quem não é parceiro não abre o painel', pg_temp.err($$select public.partner_dashboard()$$) like '%nao_e_parceiro%');
select pg_temp.t('quem não é admin não usa as funções do /adm', pg_temp.err($$select public.admin_partners()$$) like '%sem_permissao%'
  and pg_temp.err($$select public.admin_register_payout(gen_random_uuid())$$) like '%sem_permissao%');
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
select pg_temp.t('um parceiro não vê o outro (o painel só traz os dados dele)', (select d->>'codigo'=:'cod2' and (d->'totais' = 'null'::jsonb) from (select public.partner_dashboard() d) x));
select pg_temp.t('tabelas e funções internas fechadas para o site', not has_table_privilege('authenticated', 'public.partners', 'select') and not has_table_privilege('anon', 'public.partner_commissions', 'select')
  and not has_table_privilege('authenticated', 'public.partner_referrals', 'select')
  and not has_function_privilege('authenticated', 'public._partner_event(jsonb)', 'execute') and not has_function_privilege('authenticated', 'public.billing_webhook(jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.partner_dashboard()', 'execute') and has_function_privilege('authenticated', 'public.partner_dashboard()', 'execute')
  and has_function_privilege('service_role', 'public.billing_webhook(jsonb)', 'execute'));

-- ---------- 1º acesso do parceiro sem conta ----------
insert into auth.users(id, email, raw_user_meta_data, email_confirmed_at) values ('00000000-0000-0000-0000-0000000000c1', 'Marketing@Teste.Local', '{"name":"Marta Marketing"}', null);
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
select pg_temp.t('conta com e-mail NÃO confirmado não vira o parceiro', pg_temp.err($$select public.partner_dashboard()$$) like '%nao_e_parceiro%'
  and (select user_id is null from partners where id=:'pidm'));
update auth.users set email_confirmed_at = now() where id='00000000-0000-0000-0000-0000000000c1';
select (public.partner_dashboard()->>'codigo'=:'codm') as primeiro_ok \gset
select pg_temp.t('com o e-mail confirmado, o 1º acesso liga a conta ao parceiro', :'primeiro_ok'::boolean
  and (select user_id='00000000-0000-0000-0000-0000000000c1' from partners where id=:'pidm'));
select public.partner_accept_terms();
select pg_temp.t('depois de aceitar, vê o painel', (select (d->'totais'->>'cadastros')::int=0 from (select public.partner_dashboard() d) x));
-- o código do parceiro sem conta já valia antes do 1º acesso: cliente indicado por ele
insert into auth.users(id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000d1', 'cli@teste.local', jsonb_build_object('name','Cli Ente','partner',:'codm'));
select pg_temp.t('indicação pelo código vale mesmo antes de o parceiro ter conta', exists(select 1 from partner_referrals where user_id='00000000-0000-0000-0000-0000000000d1' and partner_id=:'pidm'::uuid));
insert into auth.users(id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000d2', 'MARKETING@teste.local', jsonb_build_object('name','Eu Mesmo','partner',:'codm'));
select pg_temp.t('o e-mail do próprio parceiro (sem conta) também não conta', not exists(select 1 from partner_referrals where user_id='00000000-0000-0000-0000-0000000000d2'));

-- ---------- privilégio do parceiro e benefício dos indicados ----------
select pg_temp.como('00000000-0000-0000-0000-0000000000ad');
select public.admin_save_coupon('{"code":"AMIGO20","kind":"percentual","value":20}');
select pg_temp.t('privilégio inválido é recusado', pg_temp.err($$select public.admin_save_partner('{"email":"v1@x.com","name":"Vitor","perk_kind":"meses","perk_value":0}')$$) like '%partners_perk_value%'
  and pg_temp.err($$select public.admin_save_partner('{"email":"v2@x.com","name":"Vera","ref_coupon":"NAOEXISTE"}')$$) like '%violates foreign key%');
-- parceiro SEM conta com VIP vitalício, cupom e 30 dias de teste para os indicados
select public.admin_save_partner('{"email":"vip@teste.local","name":"Vera Vitalicia","perk_kind":"vitalicio","ref_coupon":"amigo20","ref_trial_days":30}') as sv \gset
select (:'sv'::jsonb->>'codigo') as codv, (:'sv'::jsonb->>'id') as pidv \gset
select pg_temp.t('sem conta: privilégio fica guardado, não concedido', (select perk_granted_at is null and perk_kind='vitalicio' and ref_coupon='AMIGO20' and ref_trial_days=30 from partners where id=:'pidv'));
select pg_temp.t('link do parceiro informa o cupom (sem login)', (public.partner_public(lower(:'codv'))->>'cupom')='AMIGO20' and public.partner_public('ZZZZZZ') is null);
select pg_temp.t('partner_public aberta ao site, sem tabelas abertas', has_function_privilege('anon', 'public.partner_public(text)', 'execute') and not has_table_privilege('anon', 'public.partners', 'select'));
insert into auth.users(id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000e1', 'vip@teste.local', '{"name":"Vera Vitalicia"}');
select pg_temp.t('conta criada depois ainda não ganhou nada (só liga no 1º acesso)', not exists(select 1 from entitlements where user_id='00000000-0000-0000-0000-0000000000e1' and source='concessao'));
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
select (public.partner_dashboard()->>'codigo'=:'codv') as e1_ok \gset
select pg_temp.t('1º acesso liga a conta e concede o VIP vitalício', :'e1_ok'::boolean
  and exists(select 1 from entitlements where user_id='00000000-0000-0000-0000-0000000000e1' and source='concessao' and ends_at is null and revoked_at is null));
select public.partner_dashboard();
select pg_temp.t('privilégio concedido uma vez só', (select count(*)=1 from entitlements where user_id='00000000-0000-0000-0000-0000000000e1' and source='concessao') and public._is_vip('00000000-0000-0000-0000-0000000000e1'));
-- mudar o privilégio depois de concedido não mexe na conta
select pg_temp.como('00000000-0000-0000-0000-0000000000ad');
select public.admin_save_partner(jsonb_build_object('id', :'pidv', 'perk_kind', 'meses', 'perk_value', 3));
select pg_temp.t('privilégio mudado depois de concedido não concede de novo', (select count(*)=1 from entitlements where user_id='00000000-0000-0000-0000-0000000000e1' and source='concessao'));
-- indicado pelo link do parceiro: 30 dias de teste
insert into auth.users(id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000f1', 'ind@teste.local', jsonb_build_object('name','Indicado Um','partner',:'codv'));
select pg_temp.t('indicado ganha 30 dias de teste e fica ligado ao parceiro', (select ends_at::date = (now() + interval '30 days')::date from entitlements where user_id='00000000-0000-0000-0000-0000000000f1' and source='teste')
  and exists(select 1 from partner_referrals where user_id='00000000-0000-0000-0000-0000000000f1' and partner_id=:'pidv'::uuid));
-- parceiro COM conta: concede na hora; desconto vira cupom de 1 uso reservado
insert into auth.users(id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000e2', 'desc@teste.local', '{"name":"Dora Desconto"}');
select public.admin_save_partner('{"email":"desc@teste.local","name":"Dora Desconto","perk_kind":"percentual","perk_value":30}') as sd \gset
select (:'sd'::jsonb->>'codigo') as codd, (:'sd'::jsonb->>'id') as pidd \gset
select pg_temp.t('conta existente: desconto concedido já no cadastro (cupom de 1 uso, reservado)', (select perk_granted_at is not null from partners where id=:'pidd')
  and (select status='reservado' from coupon_redemptions where user_id='00000000-0000-0000-0000-0000000000e2' and code='PARC-'||:'codd')
  and (select max_uses=1 and kind='percentual' and value=30 from coupons where code='PARC-'||:'codd'));
select pg_temp.t('assinatura do parceiro sai com 30% de desconto', (select (public.billing_quote('00000000-0000-0000-0000-0000000000e2', 'mensal')->>'first')::numeric = 17.43));
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
select pg_temp.t('outra pessoa não consegue usar o cupom do privilégio', (public.adult_redeem_coupon('PARC-'||:'codd')->>'why')='cupom_esgotado');
-- privilégio definido depois, para parceiro que já tem conta
select pg_temp.como('00000000-0000-0000-0000-0000000000ad');
select public.admin_save_partner(jsonb_build_object('id', :'pid', 'perk_kind', 'meses', 'perk_value', 6));
select pg_temp.t('privilégio definido depois, com conta já ligada, é concedido na hora', (select count(*)=1 from entitlements where user_id='00000000-0000-0000-0000-0000000000a1' and source='concessao' and ends_at > now() + interval '5 months'));
select pg_temp.t('admin vê privilégio e benefícios na lista', (select bool_and(true) from jsonb_to_recordset(public.admin_partners()) as x(id uuid, privilegio text, privilegio_concedido boolean, cupom_indicados text, teste_dias_indicados int)
  where id=:'pidv'::uuid and cupom_indicados='AMIGO20' and teste_dias_indicados=30 and privilegio_concedido));

-- ---------- painel do parceiro mostra as vantagens (só leitura) ----------
select pg_temp.como('00000000-0000-0000-0000-0000000000e1');
select pg_temp.t('painel do parceiro mostra o cupom, o teste dos indicados e o privilégio', (select d->'vantagens'->'indicados'->>'cupom'='AMIGO20' and (d->'vantagens'->'indicados'->>'cupom_texto') ilike '%20%'
  and (d->'vantagens'->'indicados'->>'teste_dias')::int=30 and d->'vantagens'->'parceiro'->>'tipo'='meses' and (d->'vantagens'->'parceiro'->>'concedido')='true' from (select public.partner_dashboard() d) x));
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
select pg_temp.t('parceiro sem cupom mostra o teste padrão de 14 dias', (select d->'vantagens'->'indicados'->>'cupom' is null and (d->'vantagens'->'indicados'->>'teste_dias')::int=14 from (select public.partner_dashboard() d) x));
select pg_temp.t('o parceiro não consegue mudar as vantagens', pg_temp.err($$select public.admin_save_partner('{"id":"00000000-0000-0000-0000-000000000000","perk_kind":"vitalicio"}')$$) like '%sem_permissao%');

-- ---------- is_partner(): atalho na área dos pais (só leitura, não liga a conta) ----------
select pg_temp.como('00000000-0000-0000-0000-0000000000ad');
select public.admin_save_partner('{"email":"futuro@teste.local","name":"Futuro Parceiro"}') as sf \gset
select (:'sf'::jsonb->>'id') as pidf \gset
insert into auth.users(id, email, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000f7', 'futuro@teste.local', now(), '{}'),
  ('00000000-0000-0000-0000-0000000000f8', 'futuro@teste.local.x', now(), '{}');
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
select pg_temp.t('is_partner: parceiro já ligado', public.is_partner());
select pg_temp.como('00000000-0000-0000-0000-0000000000ad');
select pg_temp.t('is_partner: conta comum (admin) não é parceiro', not public.is_partner());
select pg_temp.como('00000000-0000-0000-0000-0000000000f8');
select pg_temp.t('is_partner: e-mail diferente do cadastrado não é parceiro', not public.is_partner());
select pg_temp.como('00000000-0000-0000-0000-0000000000f7');
select pg_temp.t('is_partner: e-mail confirmado cadastrado no /adm, ainda sem acesso, é parceiro', public.is_partner());
select pg_temp.t('is_partner não liga a conta nem concede nada', (select user_id is null and perk_granted_at is null from partners where id=:'pidf'::uuid));
select pg_temp.como(null);
select pg_temp.t('is_partner: sem login é falso', not coalesce(public.is_partner(), false));

select case when ok then 'ok    ' else 'FALHOU' end||' | '||nome||case when detalhe<>'' and not ok then ' ['||detalhe||']' else '' end from res order by ok, nome;
select 'TOTAL: '||count(*)||' verificações, '||count(*) filter (where not ok)||' falha(s)' from res;
