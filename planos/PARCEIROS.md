# Parceiros de venda (proposta)

Decisões do professor (02/12/2026) e desenho. Banco em `migracoes/2026-12-02-parceiros.sql` (aplicada em produção em 03/12/2026); telas feitas (`parceiro.js`, aba Parceiros em `admin.js`).

## Decisões

- **Base da comissão:** valor líquido recebido do Asaas (valor pago menos a taxa).
- **Duração:** recorrente, enquanto o cliente indicado continuar pagando (mensal ou anual).
- **Pagamento ao parceiro:** fase 1 manual com registro (o professor paga por Pix e marca como pago no /adm); o banco já nasce pronto para ligar o split do Asaas depois.
- **Cupom próprio do parceiro:** não. **Carência:** 7 dias. **Termos:** o parceiro aceita no primeiro acesso (sem aceitar, só vê a regra).
- **Privacidade:** o parceiro vê o mínimo do cliente. Nada das crianças, nem e-mail ou telefone.

## Cadastro sem conta, privilégio e benefícios (03/12/2026)

- **Sem conta prévia:** o /adm cadastra só e-mail e nome. O código e o link valem na hora. O parceiro cria o acesso em `/parceiro` (“Criar meu acesso”) com o mesmo e-mail; ao entrar com o e-mail **confirmado**, a conta é ligada ao parceiro (`_partner_me`).
- **Privilégio do parceiro como usuário** (escolhido no cadastro, concedido uma vez, no 1º acesso se ele ainda não tem conta): nenhum, VIP vitalício, VIP por N meses, ou desconto (% ou R$) na assinatura dele. Mudar depois de concedido não altera a conta; para tirar um VIP, aba Contas.
- **Benefício dos indicados:** um cupom existente aplicado pelo link `?p=CODIGO` (as regras do cupom continuam valendo) e/ou dias de teste VIP no lugar dos 14 padrão. Vale para quem se cadastrar depois.
- Migrações (nesta ordem, aplicadas em produção em 03/12/2026): `2026-12-03-parceiro-sem-conta.sql` e `2026-12-03-parceiro-beneficios.sql`.

## Como funciona

1. **Cadastro (/adm, aba Parceiros):** nome, e-mail de acesso, % de comissão (padrão em `app_settings`, editável por parceiro), carência, ativo ou não. O parceiro ganha um código e o link `https://SITE/?p=CODIGO`.
2. **Atribuição:** quem abre o link tem o código guardado no aparelho (mesmo mecanismo do `fc_cupom`). Ao criar a conta, o banco grava `partner_id` na conta, uma única vez e para sempre (não muda depois). Auto-indicação (e-mail do parceiro) é bloqueada.
   - **Último clique, 60 dias (04/12/2026):** vale o último link de parceiro aberto antes do cadastro, por 60 dias (`FC.indica` em `core.js`, teste em `testes/indicacao.test.js`). Clique vencido some do aparelho.
   - **O cupom acompanha o parceiro:** abrir o link de outro parceiro tira o cupom que o anterior trouxe. Cupom de link explícito (`?cupom=`) tem preferência e fica.
   - **Conta que já existe não é atribuída** ao abrir um link de parceiro, e a indicação se perde se o cadastro for feito em outro aparelho ou navegador. Um campo “código de quem indicou” no cadastro fica para avaliar depois, com dados.
3. **Comissão:** cada pagamento confirmado (`payments`) de cliente indicado gera uma linha em `partner_commissions` com valor líquido, % congelado na hora, valor da comissão e status.
   - `pendente`: dentro dos 7 dias de arrependimento (o mesmo prazo da indicação).
   - `liberada`: passou o prazo, pode ser paga.
   - `paga`: o professor registrou o Pix (data e comprovante).
   - `cancelada`: estorno ou chargeback. Se já estava paga, vira saldo negativo descontado no próximo acerto.
4. **Mudar o %:** vale só para pagamentos futuros; o que já foi gerado não muda.
5. **Cupom e indicação convivem:** o desconto do cupom já está no valor pago, então a comissão incide sobre o que realmente entrou.

## Painel do parceiro (/parceiro)

Login normal do Supabase, com papel de parceiro (tabela `partners`, vinculada ao `auth.users`). Só enxerga as próprias linhas, por RLS e funções `security definer`.

- **Resumo:** cadastros, em teste, VIP ativos, cancelados, comissão pendente, liberada e paga, link para copiar.
- **Lista de clientes (mínimo):** primeiro nome e inicial do sobrenome do responsável, data de cadastro, plano, situação (teste, VIP, cancelado), comissão gerada.
- **Extrato:** cada comissão com data, valor líquido, %, status; acertos pagos com data.
- **Transparência:** a regra (%, base, carência) aparece escrita no painel.

## Admin (/adm)

Lista de parceiros, clientes de cada um, comissões por status, botão "registrar pagamento" (gera um acerto com as liberadas), exportação CSV.

## Banco (resumo)

- `partners(id, user_id, name, code, commission_pct, hold_days, active)`
- `profiles/contas.partner_id` (ou tabela `partner_referrals(user_id, partner_id, created_at)`, imutável)
- `partner_commissions(id, partner_id, payment_id, net_value, pct, amount, status, release_at)`
- `partner_payouts(id, partner_id, amount, paid_at, receipt, note)`
- Gatilho no tratamento de `PAYMENT_CONFIRMED/RECEIVED` e `PAYMENT_REFUNDED/CHARGEBACK` em `_billing_event`.
- Testes no padrão `testes/banco/*.sh`.

## Situação

- Banco: feito, 35 verificações em `testes/banco/parceiros.sh`.
- Falta: revisar o texto dos termos (rascunho no topo de `parceiro.js`) e cadastrar o primeiro parceiro.
- Se o aviso do Asaas não trouxer `netValue`, a comissão sai sobre o valor cobrado e fica marcada como estimada até chegar o líquido.
- Auto-indicação: o e-mail do próprio parceiro é barrado; uma segunda conta com outro e-mail só se detecta olhando a lista no /adm.
