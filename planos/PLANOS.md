# Planos, pagamento, cupons e indicação

Decisões do professor (17/11/2026) e a ordem de implementação.

## Decisões

- **Plano por família**, com até 4 crianças. Professores ficam para depois, num plano "Turma" separado; até lá, o /adm pode dar VIP com um limite de alunos maior.
- **Grátis:** 1 criança, 2 folhas por dia, 1 álbum, figurinhas só de boas-vindas e de dias seguidos, sem amigos/trocas, sem Trilha Turbo, painel dos pais sem a aba Atenção. Todos os anos e vídeos ficam liberados.
- **VIP:** R$ 24,90 por mês ou R$ 199 por ano (33% de desconto).
- **Teste:** toda conta nova começa com 14 dias de VIP, sem cartão.
- **Fundador:** só a conta do professor, com VIP vitalício. As outras contas de hoje são de teste e ficam no Grátis.
- **Pagamento:** Asaas (Pix Automático, cartão e boleto, com nota fiscal automática).
- **Indicação:** quem indica ganha 1 mês grátis quando o indicado paga e passam 7 dias (prazo de arrependimento). Cada filho de quem indicou ganha um pacote especial. O indicado ganha 30 dias de teste em vez de 14.
- Quando o VIP acaba, **nada se perde**: figurinhas, amigos e histórico ficam guardados. Só param de crescer.
- **Álbum do responsável (VIP):** o adulto pode virar amigo do filho no app (painel dos pais > Acesso). Cada figurinha que o filho abre vale uma figurinha do mesmo álbum para o adulto, e ao ligar a opção ele recebe de uma vez a mesma quantidade que o filho já abriu. Os dois têm repetidas e trocam entre si por valor. Sem VIP o adulto não recebe figurinha novo nem troca, mas o que já tem fica guardado. Ver `migracoes/2026-11-21-album-do-adulto.sql`.

## Fases

| Fase | O que entra | Situação |
|---|---|---|
| 1 | `entitlements`, limites do Grátis no banco, teste de 14 dias, Fundador, "Dar VIP" no /adm, tela Planos | `migracoes/2026-11-17-plano-vip.sql` (aplicada em 17/11/2026) |
| 2 | Cupons (% de desconto, valor fixo, meses grátis, vitalício), tela de cupons no /adm | `migracoes/2026-11-18-cupons.sql` (aplicada em 17/11/2026) |
| 3 | Asaas: assinatura mensal e anual, webhook numa Edge Function do Supabase, histórico de pagamentos | `migracoes/2026-11-18-assinatura.sql`, `supabase/functions/`; como ligar: `planos/ASAAS.md` |
| 4 | Indicação: link, 1 mês grátis, pacote especial das crianças, painel de indicações | a fazer |

## Como a fase 1 funciona

- `entitlements` é a única fonte de verdade de "esta conta é VIP até tal data". Cupom, assinatura e indicação (fases 2 a 4) vão só **inserir linhas** nela, com a sua `source`.
- O aluno segue o plano de quem o cadastrou (`students.created_by`).
- Toda trava é no banco. As telas só explicam o plano e evitam mandar o adulto a um erro.
- Os números do plano ficam em `app_settings` (`plano_*`) e o /adm edita em Parâmetros.
- A aba Atenção do painel dos pais é trancada **só na tela**: os dados vêm da tabela `sheets`, que os pais leem pelo RLS (e são dados do próprio filho).

Testes do banco: `testes/banco/planos.sh` (usa a cópia da estrutura de produção em `testes/banco/replica/`).

## Como os cupons funcionam (fase 2)

- **Meses de VIP** e **vitalício** viram VIP na hora (linha em `entitlements` com `source = 'cupom'`). Meses somam a partir do fim do VIP atual.
- **Desconto** (% ou R$) fica **guardado** na conta (`coupon_redemptions.status = 'reservado'`) e a fase 3 aplica na hora de assinar. Um desconto novo substitui o guardado. Cada desconto diz em quantas cobranças vale (1, N ou todas) e em que plano (mensal, anual ou os dois).
- Regras por cupom: período de validade, limite total de usos, uma vez por conta, só para quem nunca assinou, ativo ou não.
- Cupom usado não muda de tipo nem de valor e não é apagado: o /adm desativa.
- Contra chute de códigos: 10 códigos errados por conta em 1 hora bloqueiam por 1 hora.
- Onde fica: o pai usa o cupom na tela Planos; o professor cria e acompanha na aba Cupons do /adm.
- **Link do cupom:** na aba Cupons do /adm, “copiar link” gera `https://SITE/?cupom=CODIGO`. Quem abre o link tem o código guardado no aparelho (`fc_cupom`, em `main.js`); depois de entrar ou criar a conta cai direto na tela Planos com o cupom já aplicado (`adult.js`, `showPlans`). O código sai do endereço na hora e só vale se for um cupom válido: as regras (prazo, limite, só contas novas) continuam todas no banco.

Testes do banco dos cupons: `testes/banco/cupons.sh`.
