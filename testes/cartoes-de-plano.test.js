/* Tela de planos (adult.js): o botão de assinar fica dentro do cartão de cada plano, sem painel repetido embaixo. Rodar com: node testes/cartoes-de-plano.test.js
   Monta o HTML dos cartões em cada estado (sem assinatura, com cupom, ativa, atrasada, pagamento em aberto, vitalício, assinatura indisponível, teste VIP)
   e confere o que aparece em cada cartão. O visual (alinhamento, celular, cartão inteiro clicável) foi conferido num navegador à parte. */
const fs=require("fs");
const src=fs.readFileSync(__dirname+"/../adult.js","utf8");
const a=src.indexOf("var BILL=null;"),b=src.indexOf("/* Campos dos dados de pagamento");
if(a<0||b<a){console.log("FALHA não achei o bloco da assinatura em adult.js");process.exit(1)}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const mk=new Function("esc","PLAN0","BILL0",src.slice(a,b)+";PLAN=PLAN0;BILL=BILL0;return{cards:planCardsHtml(),aviso:billingHtml(),nota:payNoteHtml()}; var PLAN;");
let falhas=0;const falha=m=>{falhas++;console.log("  FALHA",m)};
const Q={mensal:{full:24.9,first:24.9},anual:{full:199,first:199}};
const QC={mensal:{full:24.9,first:24.9},anual:{full:199,first:99.5,coupon:"BLACKFRIDAY50",cycles:1}};
const cartoes=h=>h.split('<div class="panel plan-card').slice(1);       // [grátis, mensal, anual]
const botoes=h=>(h.match(/data-sub="(\w+)"/g)||[]).map(x=>x.slice(10,-1));
function estado(nome,plan,bill,fn){
  let r;try{r=mk(esc,plan,bill)}catch(e){return falha(nome+": "+e.message)}
  const c=cartoes(r.cards);if(c.length!==3)return falha(nome+": esperava 3 cartões, vieram "+c.length);
  try{fn(r,c)}catch(e){falha(nome+": "+e.message)}
}
const ok=(c,m)=>{if(!c)throw new Error(m)};

estado("sem assinatura",{vip:false},{quote:Q,subscription:null},(r,c)=>{
  ok(botoes(c[1]).join()==="mensal"&&botoes(c[2]).join()==="anual","cada VIP tem o seu botão de assinar dentro do cartão");
  ok(!/data-sub/.test(c[0]),"o Grátis não tem botão");ok(/Seu plano/.test(c[0]),"Grátis marca 'Seu plano'");
  ok(!/sub-btns|Assinar o VIP<\/div>/.test(r.cards+r.aviso+r.nota),"o painel repetido de botões saiu");
  ok(/best/.test(c[2])&&!/best/.test(c[1]),"só o anual fica em destaque");
  ok(/Pagamento pelo Asaas/.test(r.nota),"frase de pagamento no rodapé");
});
estado("com cupom",{vip:false},{quote:QC,subscription:null},(r,c)=>{
  ok(/Cupom BLACKFRIDAY50 aplicado/.test(c[2]),"aviso do cupom no cartão anual");
  ok(/<s class="was"[^>]*>R\$ 199,00<\/s> R\$ 99,50/.test(c[2]),"preço cheio riscado e o preço com cupom em destaque");
  ok(/R\$ 99,50<\/b> na 1ª cobrança\. Depois, R\$ 199,00\/ano/.test(c[2]),"diz que o cheio volta depois da 1ª cobrança");
  ok(!/cupom/.test(c[1]),"o mensal não mostra cupom que não é dele");
});
estado("assinatura ativa (mensal)",{vip:true},{quote:Q,subscription:{plan:"mensal",status:"ativa"}},(r,c)=>{
  ok(botoes(r.cards).length===0,"quem já assina não vê botão de assinar");
  ok(/Seu plano/.test(c[1])&&!/Seu plano/.test(c[2]),"'Seu plano' só no cartão do plano que ele assina");
  ok(/Minha assinatura/.test(r.aviso)&&/data-perfil/.test(r.aviso),"aviso com o caminho para o perfil");ok(r.nota==="","sem frase de pagamento");
});
estado("assinatura atrasada (anual)",{vip:true},{quote:Q,subscription:{plan:"anual",status:"atrasada"}},(r,c)=>{
  ok(botoes(r.cards).length===0&&/Seu plano/.test(c[2]),"atrasada também não assina de novo");ok(/Pagamento atrasado/.test(r.aviso),"avisa o atraso");
});
estado("pagamento em aberto",{vip:false},{quote:Q,subscription:{plan:"anual",status:"aguardando",pay_url:"https://x.test/i"}},(r,c)=>{
  ok(/Continuar pagamento/.test(r.aviso)&&/https:\/\/x\.test\/i/.test(r.aviso),"link para continuar o pagamento");
  ok(botoes(r.cards).length===2,"ainda dá para escolher outro plano");
});
estado("assinatura cancelada",{vip:false},{quote:Q,subscription:{plan:"mensal",status:"cancelada"}},(r,c)=>{
  ok(botoes(r.cards).length===2,"depois de cancelar, pode assinar de novo");
});
estado("VIP vitalício",{vip:true,lifetime:true},{quote:Q,subscription:null},(r,c)=>{
  ok(botoes(r.cards).length===0,"vitalício não assina");ok(/VIP para sempre/.test(r.aviso),"avisa que é vitalício");
});
estado("assinatura indisponível",{vip:false},null,(r,c)=>{
  ok(botoes(r.cards).length===0&&/disabled>Em breve/.test(c[1])&&/disabled>Em breve/.test(c[2]),"botões 'Em breve' desativados");
  ok(/chega em breve/.test(r.nota)&&r.aviso==="","a frase de 'em breve' fica no rodapé, sem painel repetido");
});
estado("teste de VIP",{vip:true,source:"teste"},{quote:Q,subscription:null},(r,c)=>{
  ok(botoes(r.cards).join()==="mensal,anual","quem está no teste pode assinar");
});
console.log(falhas?"\n"+falhas+" falha(s)":"cartões de plano: tudo certo (9 estados)");process.exit(falhas?1:0);
