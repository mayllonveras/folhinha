/* Painel de pais e professores: cadastro/login, alunos, programa de estudos, sequência de estudo e histórico. */
(function(){
"use strict";
var FC=window.FC,$=FC.$,$$=FC.$$,esc=FC.esc,sb=FC.sb;
var U={user:null,profile:null,admin:false,partner:false};
var PUB=null;   /* parâmetros do avanço (leitura): regras, virada do ano, teto padrão */
async function ensurePub(){if(PUB)return;try{var r=await sb.rpc("app_public");if(!r.error&&r.data)PUB=r.data}catch(e){}}
/* Etiqueta do ano: o que o aluno cursa e de que ano é o conteúdo que ele estuda. */
function anoLine(s,L,today,semHab){
  var a=FC.anoAluno(s,today,PUB),h=!semHab&&L.hab&&L.hab.length?" · "+L.hab.join(", "):"";   /* habilidades da BNCC do nível */
  if(!a)return "Conteúdo do "+FC.ordAno(L.ano)+h;
  var d=L.ano-a;
  return "Cursa o "+FC.ordAno(a)+" · estudando o "+FC.ordAno(L.ano)+(d>0?" (+"+d+")":d<0?" (−"+(-d)+")":"")+h;
}
/* Limites mínimos do programa: 3 folhas por dia e 3 dias por semana. */
var MIN_SHEETS=3,MIN_DAYS=3,THEME_SEARCH_FROM=10;   // acima de 10 álbuns aparecem a busca e o filtro por categoria
function deskLimit(){return 1}   // a mesa tem um álbum só
async function q(p){var r=await p;if(r.error)throw r.error;return r.data}

/* ---------- plano (Grátis ou VIP) ----------
   A trava de verdade é no banco (migracoes/2026-11-17-plano-vip.sql). Aqui o painel só explica o plano e evita mandar o adulto a um erro.
   Se adult_plan falhar (banco sem a migração), PLAN fica nulo e o painel segue como antes, sem nada trancado. */
var PLAN=null;
/* Conta administradora: mostra o botão da área administrativa no cabeçalho. A trava de verdade é no banco; aqui só decide se o ícone aparece. */
async function loadAdmin(){
  try{var r=await sb.rpc("is_admin");U.admin=!r.error&&r.data===true}catch(e){U.admin=false}
  var has=!!$("#admBtn"),who=$(".appbar .who");
  if(U.admin&&!has&&who)who.insertBefore(adminLink(),$("#profileBtn")||null);
  if(!U.admin&&has)$("#admBtn").remove();
}
/* Conta de parceiro de venda: mostra o atalho para /parceiro no cabeçalho. is_partner só lê (não liga a conta nem concede nada); sem a migração, dá erro e o atalho não aparece. */
async function loadPartner(){
  try{var r=await sb.rpc("is_partner");U.partner=!r.error&&r.data===true}catch(e){U.partner=false}
  var has=!!$("#parBtn"),who=$(".appbar .who");
  if(U.partner&&!has&&who)who.insertBefore(partnerLink(),$("#admBtn")||$("#profileBtn")||null);
  if(!U.partner&&has)$("#parBtn").remove();
}
function partnerLink(){
  var a=document.createElement("a");a.id="parBtn";a.className="iconbtn";a.href="/parceiro";a.title="Área do parceiro";a.setAttribute("aria-label","Área do parceiro");
  a.innerHTML=FC.icon("chart");return a;
}
function adminLink(){
  var a=document.createElement("a");a.id="admBtn";a.className="iconbtn";a.href="/adm";a.title="Área administrativa";a.setAttribute("aria-label","Área administrativa");
  a.innerHTML=FC.icon("shield");return a;
}
async function loadPlan(){try{var r=await sb.rpc("adult_plan");PLAN=r.error?null:r.data}catch(e){PLAN=null}return PLAN}
function planLim(k,d){return PLAN&&PLAN.limits&&PLAN.limits[k]!=null?PLAN.limits[k]:d}
/* O aluno segue o plano de quem o cadastrou. Aluno de outro adulto (convite): o painel não sabe o plano dele, então não tranca nada. */
function studentFree(s){return !!(PLAN&&s&&s.created_by===U.user.id&&!PLAN.vip)}
function quotaOf(s){return studentFree(s)?Math.min(s.sheets_per_day,planLim("folhas_gratis",2)):s.sheets_per_day}
function daysLeft(iso){return Math.max(0,Math.ceil((new Date(iso)-Date.now())/864e5))}
function planName(){
  if(!PLAN)return "";
  if(!PLAN.vip)return "Plano Grátis";
  if(PLAN.lifetime)return PLAN.source==="fundador"?"VIP Fundador vitalício":"VIP vitalício";
  var n=daysLeft(PLAN.until);
  if(PLAN.source==="teste")return "Teste do VIP: "+(n<=1?"último dia":"faltam "+n+" dias");
  if(PLAN.source==="fundador")return "VIP Fundador até "+FC.dm(String(PLAN.until).slice(0,10));
  return "VIP até "+FC.dm(String(PLAN.until).slice(0,10));
}
/* Contagem regressiva do teste de 14 dias do VIP, na tela dos pais. Só aparece enquanto o teste está valendo. */
function trialBanner(){
  if(!PLAN||!PLAN.vip||PLAN.lifetime||PLAN.source!=="teste"||!PLAN.until)return "";
  var n=daysLeft(PLAN.until);
  return '<div class="panel plan-banner plan-vip" id="trialBox"><div class="grow"><b>'+(n<=1?"Último dia do teste do VIP":"Faltam "+n+" dias para o teste do VIP acabar")+'</b>'+
    '<p class="small-t">Depois disso a conta passa para o plano Grátis. Nada do que a criança conquistou se perde, mas álbuns extras, trocas e Turbo ficam trancados.</p></div>'+
    '<button type="button" class="btn small" id="trialSub">Assinar</button></div>';
}
function vipLock(title,text){
  return '<div class="panel vip-lock"><span class="vip-tag">VIP</span><b>'+esc(title)+'</b><p class="small-t muted">'+esc(text)+'</p><div class="actions"><button type="button" class="btn small" data-plans>Ver planos</button></div></div>';
}
function bindLocks(){$$("[data-plans]").forEach(function(b){b.onclick=showPlans})}
var PLAN_ROWS=[["Crianças por conta","1","até 4 (família)"],["Folhas do dia","2 por dia","as do programa (5 ou mais)"],["Todos os anos (1º ao 5º) e vídeos","✓","✓"],
  ["Álbuns de figurinhas","1","todos"],["Figurinhas ganhas","boas-vindas e dias seguidos","+ carimbo, perseverança e Turbo"],
  ["Amigos e trocas de figurinhas","—","✓"],["Trilha Turbo","—","✓"],["Painel dos pais","resumo e histórico","completo, com a aba Atenção"]];
/* ---------- assinatura (migracoes/2026-11-18-assinatura.sql e supabase/functions/assinatura) ----------
   Sem a migração (adult_billing falha), a tela segue com "a assinatura chega em breve". */
var BILL=null;
async function loadBilling(){try{var r=await sb.rpc("adult_billing");BILL=r.error?null:r.data}catch(e){BILL=null}return BILL}
function brl(v){return "R$ "+Number(v||0).toFixed(2).replace(".",",")}
function priceOf(plan){var q=BILL&&BILL.quote&&BILL.quote[plan];return q?Number(q.full):plan==="mensal"?24.9:199}
var SUB_STATUS={aguardando:["Aguardando o pagamento",""],ativa:["Ativa","ok"],atrasada:["Pagamento atrasado","bad"],cancelada:["Cancelada",""]};
function payStatus(st){return {PENDING:"em aberto",OVERDUE:"vencida",RECEIVED:"paga",CONFIRMED:"paga",REFUNDED:"estornada",RECEIVED_IN_CASH:"paga"}[st]||String(st||"").toLowerCase()}
/* Cartão de um plano VIP: preço, cupom e o botão de assinar ficam no próprio cartão.
   Em CSS o botão cobre o cartão inteiro, então tocar em qualquer parte do cartão abre a assinatura. */
function vipCardHtml(pl){
  var x=((BILL&&BILL.quote)||{})[pl]||{},disc=x.coupon&&Number(x.first)<Number(x.full),anual=pl==="anual",s=BILL&&BILL.subscription,
    assina=s&&(s.status==="ativa"||s.status==="atrasada"),cta="";
  if(PLAN&&PLAN.lifetime)cta="";
  else if(!BILL)cta='<button type="button" class="btn block ghost" disabled>Em breve</button>';
  else if(assina)cta=s.plan===pl?'<span class="tag ok">Seu plano</span>':"";
  else cta='<button type="button" class="btn'+(anual?"":" ghost")+' block" data-sub="'+pl+'" aria-label="Assinar o VIP '+pl+'">Assinar</button>';
  var com=disc&&!assina,per=anual?"/ano":"/mês",
    quando=x.cycles===1?'na 1ª cobrança':x.cycles?'nas '+x.cycles+' primeiras cobranças':'em todas as cobranças';
  /* Com cupom, o preço grande é o que a pessoa paga de verdade; o cheio fica riscado ao lado e uma linha discreta embaixo diz qual cupom foi aplicado. */
  return '<div class="panel plan-card'+(anual?" best":"")+(com?" com-cupom":"")+'">'+(anual?'<span class="vip-tag">'+Math.round(100-100*priceOf("anual")/(12*priceOf("mensal")))+'% off</span>':'')+
    '<div class="eyebrow">VIP '+pl+'</div>'+
    '<div class="price">'+(com?'<s class="was" aria-label="Preço sem o cupom">'+brl(x.full)+'</s> '+brl(x.first):brl(priceOf(pl)))+'<small>'+per+'</small></div>'+
    (com?'<p class="small-t cupom-txt"><b>'+brl(x.first)+'</b> '+quando+(x.cycles?'. Depois, '+brl(x.full)+per:'')+'.</p><p class="cupom-aviso">Cupom '+esc(x.coupon)+' aplicado</p>':
      '<p class="small-t muted">'+(anual?'Sai a '+brl(priceOf("anual")/12)+' por mês.':'Família inteira, até 4 crianças.')+'</p>')+
    (cta?'<div class="plan-cta">'+cta+'</div>':'')+'</div>';
}
function planCardsHtml(){
  return '<div class="plan-cards">'+
    '<div class="panel plan-card"><div class="eyebrow">Grátis</div><div class="price">R$ 0</div><p class="small-t muted">Para começar e conhecer.</p>'+
      (PLAN&&!PLAN.vip?'<div class="plan-cta"><span class="tag">Seu plano</span></div>':'')+'</div>'+
    vipCardHtml("mensal")+vipCardHtml("anual")+'</div>';
}
/* Frase de rodapé dos cartões: como se paga, ou que a assinatura ainda não abriu. */
function payNoteHtml(){
  if(!BILL)return '<p class="small-t muted">A assinatura online chega em breve: Pix, cartão e boleto. Avisamos por aqui assim que abrir.</p>';
  var s=BILL.subscription;
  if((PLAN&&PLAN.lifetime)||(s&&(s.status==="ativa"||s.status==="atrasada")))return "";
  return '<p class="small-t muted">Pagamento pelo Asaas: cartão de crédito (renova sozinho) ou Pix e boleto (fatura a cada mês ou ano). Cancele quando quiser: o VIP vale até o fim do período pago.</p>';
}
/* Avisos de estado, acima dos cartões: VIP vitalício, assinatura atual e pagamento em aberto. */
function billingHtml(){
  if(!BILL)return "";
  if(PLAN&&PLAN.lifetime)return '<div class="panel center"><b>Sua conta é VIP para sempre</b><p class="small-t muted">Não precisa assinar.</p></div>';
  var s=BILL.subscription;
  if(s&&(s.status==="ativa"||s.status==="atrasada"))
    return '<div class="panel"><div class="eyebrow">Minha assinatura</div><p class="gap">Você assina o <b>VIP '+esc(s.plan)+'</b>.'+(s.status==="atrasada"?' <span class="tag bad">Pagamento atrasado</span>':'')+'</p>'+
      '<p class="small-t muted">Vencimento, cobranças e cancelamento ficam em Meu perfil.</p><div class="actions gap"><button type="button" class="btn small" data-perfil>Abrir meu perfil</button></div></div>';
  return s&&s.status==="aguardando"&&s.pay_url?'<div class="panel"><div class="eyebrow">Pagamento em aberto</div><p class="small-t gap">O link de pagamento está pronto. Se já pagou, a confirmação chega em instantes.</p><div class="actions"><a class="btn small" href="'+esc(s.pay_url)+'" rel="noopener">Continuar pagamento</a></div></div>':'';
}
/* Campos dos dados de pagamento (perfil e assinar). Ficam só no Asaas; o CPF nunca volta inteiro para a tela. */
function payFieldsHtml(pf){
  pf=pf||{};
  return '<label class="field">Nome completo de quem paga<input id="sNome" maxlength="100" autocomplete="name" value="'+esc(pf.nome||(U.profile&&U.profile.name)||"")+'"></label>'+
    '<label class="field">CPF de quem paga<input id="sCpf" inputmode="numeric" autocomplete="off" maxlength="14" placeholder="'+(pf.cpf?"Digite de novo para confirmar":"000.000.000-00")+'"><small>O Asaas pede o CPF para emitir a cobrança e a nota fiscal. A Folhinha não guarda o seu CPF.</small></label>'+
    '<label class="field">Celular com DDD<input id="sCel" inputmode="tel" autocomplete="tel-national" maxlength="15" placeholder="(00) 00000-0000" value="'+esc(fmtCel(pf.celular||""))+'"><small>O Asaas usa para avisos da cobrança.</small></label>'+
    '<div class="two"><label class="field">CEP<input id="sCep" inputmode="numeric" autocomplete="postal-code" maxlength="9" placeholder="00000-000" value="'+esc(fmtCep(pf.cep||""))+'"></label>'+
    '<label class="field">Número<input id="sNum" maxlength="10" autocomplete="off" placeholder="Ex.: 120" value="'+esc(pf.numero||"")+'"></label></div>';
}
function fmtCel(v){var d=String(v).replace(/\D/g,"").slice(0,11);return d.length<3?d:d.length<7?"("+d.slice(0,2)+") "+d.slice(2):d.length<11?"("+d.slice(0,2)+") "+d.slice(2,6)+"-"+d.slice(6):"("+d.slice(0,2)+") "+d.slice(2,7)+"-"+d.slice(7)}
function fmtCep(v){var d=String(v).replace(/\D/g,"").slice(0,8);return d.length>5?d.slice(0,5)+"-"+d.slice(5):d}
function bindPayFields(root){
  var cpf=$("#sCpf",root),cel=$("#sCel",root),cep=$("#sCep",root);
  cel.oninput=function(){cel.value=fmtCel(cel.value)};
  cep.oninput=function(){cep.value=fmtCep(cep.value)};
  cpf.oninput=function(){var d=cpf.value.replace(/\D/g,"").slice(0,11);cpf.value=d.replace(/(\d{3})(\d)/,"$1.$2").replace(/(\d{3})(\d)/,"$1.$2").replace(/(\d{3})(\d{1,2})$/,"$1-$2")};
}
/* Lê e confere os campos; devolve {dados} ou {erro} */
function readPayFields(root){
  var nome=$("#sNome",root).value.trim(),c=$("#sCpf",root).value.replace(/\D/g,""),celN=$("#sCel",root).value.replace(/\D/g,""),
    cepN=$("#sCep",root).value.replace(/\D/g,""),num=$("#sNum",root).value.trim();
  if(nome.length<3)return{erro:"Digite o nome completo."};
  if(c.length!==11)return{erro:"Digite os 11 números do CPF."};
  if(!/^[1-9]{2}9?\d{8}$/.test(celN))return{erro:celN.length===11?"Celular tem 9 dígitos começando com 9 depois do DDD. Ex.: (86) 99999-8888.":"Digite o celular com DDD. Ex.: (86) 99999-8888."};
  if(cepN.length!==8)return{erro:"Digite o CEP com 8 números."};
  if(!num)return{erro:"Digite o número do endereço (ou S/N)."};
  return{dados:{nome:nome,cpf:c,celular:celN,cep:cepN,numero:num}};
}
function payDataHtml(pf){
  var end=[[pf.rua,pf.numero].filter(Boolean).join(", "),pf.bairro,[pf.cidade,pf.uf].filter(Boolean).join("/"),pf.cep?"CEP "+fmtCep(pf.cep):""].filter(Boolean).join(" · ");
  return '<dl class="pkv"><dt>Nome</dt><dd>'+esc(pf.nome||"—")+'</dd><dt>CPF</dt><dd>'+esc(pf.cpf||"—")+'</dd><dt>Celular</dt><dd>'+esc(fmtCel(pf.celular||"")||"—")+'</dd>'+
    '<dt>Endereço</dt><dd>'+esc(end||"—")+'</dd></dl>';
}
var PERFIL;   /* dados de pagamento do Asaas: undefined = ainda não lidos; null = não tem */
async function loadPerfil(){var r=await callBilling({acao:"perfil"});PERFIL=r.error?null:(r.perfil||null);return PERFIL}
async function subscribeForm(plan){
  var x=(BILL.quote||{})[plan]||{},v=x.first||priceOf(plan);
  if(PERFIL===undefined){FC.toast("Carregando seus dados…");await loadPerfil()}
  var pf=PERFIL;
  var ov=FC.overlay('<h2>Assinar o VIP '+esc(plan)+'</h2><p class="muted">'+brl(v)+(x.coupon&&Number(x.first)<Number(x.full)?' na 1ª cobrança, com o cupom '+esc(x.coupon)+'. Depois, '+brl(x.full):'')+(plan==="mensal"?" por mês.":" por ano.")+'</p>'+
    '<form id="subForm" class="form" novalidate>'+
    (pf?'<div id="sUsar"><div class="eyebrow">Dados de pagamento</div>'+payDataHtml(pf)+'<button type="button" class="link small-t" id="sOutros">Usar outros dados</button></div><div id="sCampos" hidden>'+payFieldsHtml(pf)+'</div>':payFieldsHtml(null))+
    '<fieldset class="field"><legend>Forma de pagamento</legend><label class="radio"><input type="radio" name="sForma" value="cartao" checked> Cartão de crédito: renova sozinho</label>'+
    '<label class="radio"><input type="radio" name="sForma" value="pix_boleto"> Pix ou boleto: fatura a cada '+(plan==="mensal"?"mês":"ano")+'</label></fieldset>'+
    '<p class="msg bad" id="sMsg" role="alert"></p><button class="btn block" type="submit" id="sBtn">Ir para o pagamento</button>'+
    '<p class="small-t muted">Você vai para a página segura do Asaas. Os dados do cartão são digitados lá, nunca na Folhinha.</p></form>',{button:"Voltar"});
  bindPayFields(ov.el);
  var usarPerfil=!!pf,outros=$("#sOutros",ov.el);
  if(outros)outros.onclick=function(){usarPerfil=false;$("#sUsar",ov.el).hidden=true;$("#sCampos",ov.el).hidden=false;$("#sCpf",ov.el).focus()};
  $("#subForm",ov.el).onsubmit=async function(e){
    e.preventDefault();
    var msg=$("#sMsg",ov.el),btn=$("#sBtn",ov.el),body={acao:"assinar",plano:plan,forma:$('input[name="sForma"]:checked',ov.el).value};
    if(usarPerfil)body.usar_perfil=true;
    else{var f=readPayFields(ov.el);if(f.erro){msg.textContent=f.erro;return}Object.keys(f.dados).forEach(function(k){body[k]=f.dados[k]});PERFIL=undefined}
    btn.disabled=true;msg.textContent="";
    var r=await callBilling(body);
    if(r.error){btn.disabled=false;msg.textContent=r.error;return}
    btn.textContent="Abrindo o pagamento…";location.href=r.url;
  };
}
/* Chama a Edge Function "assinatura" com o login do adulto. Devolve {url} ou {error: texto para a tela}. */
async function callBilling(body){
  try{
    var r=await sb.functions.invoke("assinatura",{body:body});
    if(r.error){
      var d=null;try{d=await r.error.context.json()}catch(x){}
      if(d&&d.error==="asaas")return{error:"O Asaas recusou: "+(d.detail||"tente de novo.")};
      return{error:FC.err({message:(d&&d.error)||r.error.message})};
    }
    if(r.data&&r.data.error)return{error:FC.err({message:r.data.error})};
    return r.data||{};
  }catch(e){return{error:FC.err(e)}}
}
function bindBilling(){
  $$("[data-sub]").forEach(function(b){b.onclick=function(){subscribeForm(b.getAttribute("data-sub"))}});
  $$("[data-perfil]").forEach(function(b){b.onclick=showProfile});
}
/* Volta do Asaas depois de pagar: o site abre na tela principal (Meus alunos) com um aviso no meio da tela.
   O aviso do Asaas (webhook) chega alguns segundos depois da volta do pai, então o aviso começa em "Confirmando…"
   e consulta a assinatura a cada 3 s (até cerca de 1 min) até ela ficar ativa. start() liga PAYRET; dash() chama paidReturn(). */
var PAYRET=false;
function paidReturn(){
  if(!PAYRET)return;
  PAYRET=false;
  var closed=false,ov=FC.overlay('<h2 id="payTit">Pagamento recebido</h2><p class="muted" id="payMsg">Confirmando com o Asaas. Leva só alguns segundos…</p>',{button:"Fechar",onClose:function(){closed=true}});
  function say(tit,msg,btn){if(closed)return;$("#payTit",ov.el).textContent=tit;$("#payMsg",ov.el).textContent=msg;$("#ovClose",ov.el).textContent=btn}
  (async function(){
    for(var i=0;i<21;i++){
      var b=await loadBilling(),s=b&&b.subscription;
      if(s&&s.status==="ativa"){
        say("Pagamento confirmado!","Seu VIP está ativo. Obrigado por assinar.","Continuar");
        if(closed)FC.toast("Pagamento confirmado! O VIP já está liberado.");
        if(FC.nav.path()==="/")dash();   // atualiza a tela principal por baixo do aviso (plano e limites já mudaram)
        return;
      }
      await new Promise(function(r){setTimeout(r,3000)});
    }
    say("Ainda aguardando o Asaas","O pagamento ainda não foi confirmado. Pode levar alguns minutos, principalmente no Pix e no boleto. O VIP é liberado sozinho; acompanhe em Meu perfil.","Fechar");
  })();
}
/* ---------- Meu perfil: conta, dados de pagamento (do Asaas) e o plano, com cancelamento ---------- */
var ORIGEM_PLANO={teste:"Teste do VIP",fundador:"VIP Fundador",concessao:"VIP (concedido)",cupom:"VIP (cupom)",assinatura:"Assinatura VIP",indicacao:"VIP (indicação)"};
function planHtml(){
  var s=BILL&&BILL.subscription,ativa=s&&(s.status==="ativa"||s.status==="atrasada"),h='';
  var tipo=!PLAN?"—":!PLAN.vip?"Grátis":s&&ativa?"Assinatura VIP "+s.plan:(ORIGEM_PLANO[PLAN.source]||"VIP");
  var venc=!PLAN?"—":!PLAN.vip?"—":PLAN.lifetime?"Sem vencimento (vitalício)":PLAN.until?FC.dm(String(PLAN.until).slice(0,10))+"/"+String(PLAN.until).slice(0,4):"—";
  h+='<dl class="pkv"><dt>Plano</dt><dd><b>'+esc(tipo)+'</b>'+(s&&ativa?' <span class="tag '+(s.status==="ativa"?"ok":"bad")+'">'+(s.status==="ativa"?"Ativa":"Pagamento atrasado")+'</span>':'')+'</dd>'+
    '<dt>'+(s&&ativa?'VIP pago até':'Vencimento')+'</dt><dd>'+esc(venc)+'</dd>';
  if(s&&ativa){
    var per=s.plan==="mensal"?"por mês":"por ano";
    h+='<dt>Valor</dt><dd>'+brl(s.value_now)+' '+per+(s.value_now<s.value_full?' <span class="muted small-t">(cupom '+esc(s.coupon||"")+'; depois '+brl(s.value_full)+')</span>':'')+'</dd>'+
      '<dt>Pagamento</dt><dd>'+(s.method==="cartao"?"Cartão de crédito (renova sozinho)":"Pix ou boleto (fatura por e-mail)")+'</dd>'+
      (s.next_due?'<dt>Próxima cobrança</dt><dd>'+FC.dm(s.next_due)+'</dd>':'');
  }
  h+='</dl>';
  if(s&&s.status==="atrasada")h+='<p class="small-t bad">A última cobrança venceu. Pague a fatura para o VIP continuar.</p>';
  if(s&&s.status==="cancelada")h+='<p class="small-t muted">Assinatura cancelada'+(PLAN&&PLAN.vip&&PLAN.until?': o VIP vale até '+FC.dm(String(PLAN.until).slice(0,10))+'.':'.')+'</p>';
  h+='<div class="actions gap">'+(s&&s.pay_url&&(s.status==="atrasada"||s.status==="aguardando")?'<a class="btn small" href="'+esc(s.pay_url)+'" rel="noopener">'+(s.status==="aguardando"?"Continuar pagamento":"Pagar fatura")+'</a>':'')+
    (ativa?'<button type="button" class="btn danger small" id="planCancel">Cancelar plano</button>':'')+
    (!ativa&&!(PLAN&&PLAN.lifetime)?'<button type="button" class="btn small" data-planos>'+(PLAN&&PLAN.vip?"Assinar o VIP":"Ver planos e assinar")+'</button>':'')+'</div>'+
    (ativa?'<p class="small-t muted">Ao cancelar, não há novas cobranças e o VIP continua até o fim do período já pago.</p>':'');
  if(BILL&&(BILL.payments||[]).length)h+='<details class="gap"><summary>Cobranças</summary><ul class="plain small-t">'+BILL.payments.map(function(p){
    return '<li>'+FC.dm(p.due)+' · '+brl(p.value)+' · '+esc(payStatus(p.status))+(p.url?' · <a href="'+esc(p.url)+'" target="_blank" rel="noopener">fatura</a>':'')+'</li>'}).join("")+'</ul></details>';
  return h;
}
function consentHtml(){
  var c=U.profile&&U.profile.data_consent,d=U.profile&&U.profile.data_consent_at?new Date(U.profile.data_consent_at).toLocaleDateString("pt-BR"):"";
  return '<p class="gap">'+(c===true?'<b>Autorizado</b>'+(d?' em '+esc(d):''):c===false?'<b>Não autorizado</b>'+(d?' em '+esc(d):''):'<b>Ainda sem resposta</b>')+'</p>'+
    '<p class="small-t muted">Vale para todos os alunos que você cadastrar, os de hoje e os futuros: tempo e acertos em cada conta, folhas feitas e uso do aplicativo, sem o nome do aluno. Só o administrador do sistema vê.</p>'+
    '<div class="actions gap"><button type="button" class="btn ghost small" id="consentChange">'+(c===true?"Retirar a autorização":"Autorizar")+'</button></div>';
}
async function showProfile(){
  FC.render('<p class="loading">Carregando…</p>');
  if(!U.profile||U.profile.data_consent===undefined){try{U.profile=await q(sb.from("profiles").select("name,role,data_consent,data_consent_at").eq("id",U.user.id).maybeSingle())}catch(e){}}
  await Promise.all([loadPlan(),loadBilling(),loadPerfil()]);
  var pf=PERFIL;
  FC.render(topbar("Meu perfil")+'<div class="pagehead"><button type="button" class="link crumb" id="back">'+FC.icon("back")+'Meus alunos</button></div>'+
    '<div class="section-head"><h1>Meu perfil</h1></div>'+
    '<div class="panel"><div class="eyebrow">Conta</div><dl class="pkv gap"><dt>Nome</dt><dd>'+esc((U.profile&&U.profile.name)||"—")+'</dd><dt>E-mail</dt><dd>'+esc(U.user.email||"—")+'</dd>'+
      '<dt>Perfil</dt><dd>'+((U.profile&&U.profile.role)==="professor"?"Professor(a)":"Pai, mãe ou responsável")+'</dd></dl></div>'+
    '<div class="panel" id="consentBox"><div class="eyebrow">Dados de estudo</div>'+consentHtml()+'</div>'+
    '<div class="panel" id="payBox"><div class="eyebrow">Dados de pagamento</div>'+
      (pf?payDataHtml(pf)+'<div class="actions gap"><button type="button" class="btn ghost small" id="payEdit">Editar dados</button></div>':
        '<p class="small-t muted gap">Ainda sem dados de pagamento. Eles são pedidos na primeira assinatura, ou cadastre agora.</p><div class="actions"><button type="button" class="btn ghost small" id="payEdit">Cadastrar dados</button></div>')+
      '<p class="small-t muted gap">Nome, CPF, celular e endereço são exigidos pelo Asaas, que faz a cobrança. Eles ficam guardados no Asaas, não na Folhinha.</p></div>'+
    '<div class="panel"><div class="eyebrow">Meu plano</div><div class="gap">'+planHtml()+'</div></div>');
  FC.nav.at("/perfil");bindTop();
  $("#back").onclick=function(){if(!FC.nav.up("/"))dash()};
  $$("[data-planos]").forEach(function(b){b.onclick=showPlans});
  $("#payEdit").onclick=function(){editPayData(pf)};
  var cc=$("#consentChange"),cur=U.profile&&U.profile.data_consent;
  async function changeConsent(v){
    if(await saveConsent(v)){FC.toast(v?"Autorização registrada para todos os seus alunos.":"Autorização retirada de todos os seus alunos.");showProfile()}
  }
  if(cur===true)FC.confirmClick(cc,"Toque de novo para retirar",function(){changeConsent(false)});
  else cc.onclick=function(){changeConsent(true)};
  var c=$("#planCancel");
  if(c)FC.confirmClick(c,"Toque de novo para cancelar",async function(){
    c.disabled=true;
    var r=await callBilling({acao:"cancelar"});
    if(r.error){c.disabled=false;return FC.toast(r.error,true)}
    FC.toast("Plano cancelado. O VIP vale até o fim do período pago.");showProfile();
  });
}
function editPayData(pf){
  var ov=FC.overlay('<h2>Dados de pagamento</h2><form id="pfForm" class="form" novalidate>'+payFieldsHtml(pf)+
    '<p class="msg bad" id="pfMsg" role="alert"></p><button class="btn block" type="submit" id="pfBtn">Salvar</button></form>',{button:"Voltar"});
  bindPayFields(ov.el);
  $("#pfForm",ov.el).onsubmit=async function(e){
    e.preventDefault();
    var msg=$("#pfMsg",ov.el),btn=$("#pfBtn",ov.el),f=readPayFields(ov.el);
    if(f.erro){msg.textContent=f.erro;return}
    btn.disabled=true;msg.textContent="";
    var body={acao:"salvar_perfil"};Object.keys(f.dados).forEach(function(k){body[k]=f.dados[k]});
    var r=await callBilling(body);
    if(r.error){btn.disabled=false;msg.textContent=r.error;return}
    PERFIL=r.perfil||null;ov.close();FC.toast("Dados de pagamento salvos.");showProfile();
  };
}
/* Cupom que veio por link (?cupom=CÓDIGO, guardado em main.js). Fica guardado até a pessoa entrar; showPlans consome e aplica. */
/* Fica em dois lugares: no aparelho (localStorage) e, para quem se cadastra pelo link, na própria conta (user_metadata.cupom_link, gravado no cadastro).
   Assim o cupom acompanha a conta mesmo se o e-mail de confirmação abrir em outro navegador. */
function cupomMeta(){var m=U.user&&U.user.user_metadata;return (m&&m.cupom_link)||""}
function parceiroPendente(){var L=null;try{L=localStorage}catch(e){}return FC.indica.pendente(L,Date.now())}
function cupomPendente(){var l="";try{l=localStorage.getItem("fc_cupom")||""}catch(e){}return l||cupomMeta()}
function cupomLimpa(){
  try{localStorage.removeItem("fc_cupom");localStorage.removeItem("fc_cupom_parceiro")}catch(e){}
  if(cupomMeta()){
    U.user.user_metadata.cupom_link=null;
    sb.auth.updateUser({data:{cupom_link:null}}).catch(function(){});
  }
}
async function showPlans(){
  var pre=cupomPendente();cupomLimpa();   // consome já aqui: se algo falhar, o botão voltar não cai de novo nesta tela
  FC.render('<p class="loading">Carregando…</p>');
  await Promise.all([loadPlan(),loadBilling()]);
  var used=PLAN?PLAN.students+" de "+PLAN.max_students+" aluno"+(PLAN.max_students===1?"":"s"):"";
  FC.render(topbar("Planos")+'<div class="pagehead"><button type="button" class="link crumb" id="back">'+FC.icon("back")+'Meus alunos</button></div>'+
    '<div class="section-head"><h1>Planos</h1></div>'+
    (PLAN?'<div class="panel plan-now"><div class="eyebrow">Seu plano agora</div><div class="v">'+esc(planName())+'</div><small class="muted">'+esc(used)+'</small></div>':'')+
    billingHtml()+planCardsHtml()+payNoteHtml()+
    '<div class="panel"><div class="tablewrap"><table class="plan-table"><thead><tr><th></th><th>Grátis</th><th>VIP</th></tr></thead><tbody>'+
      PLAN_ROWS.map(function(r){return '<tr><td>'+esc(r[0])+'</td><td>'+esc(r[1])+'</td><td><b>'+esc(r[2])+'</b></td></tr>'}).join("")+'</tbody></table></div>'+
      '<p class="small-t muted gap">Conta nova começa com '+planLim("teste_dias",14)+' dias de VIP, sem cartão. Quando o VIP acaba, nada do que a criança conquistou se perde: figurinhas, amigos e histórico ficam guardados.</p></div>'+
    '<div class="panel" id="cupBox"><div class="eyebrow">Tem um cupom?</div>'+
      '<form id="cupForm" class="form inline" novalidate><label class="field grow">Código do cupom<input id="cupCode" maxlength="30" autocomplete="off" autocapitalize="characters" placeholder="Ex.: BLACKFRIDAY50"></label><button class="btn" type="submit" id="cupBtn">Usar cupom</button></form>'+
      '<p class="msg" id="cupMsg" role="alert"></p><div id="cupList"></div></div>');
  FC.nav.at("/planos");bindTop();
  $("#back").onclick=function(){if(!FC.nav.up("/"))dash()};
  bindCoupons(pre);bindBilling();
}
/* ---------- cupons (migracoes/2026-11-18-cupons.sql) ----------
   Cupom de meses ou vitalício vira VIP na hora. Cupom de desconto fica guardado e vale quando a assinatura abrir. */
async function loadCoupons(){
  var box=$("#cupList");if(!box)return;
  var r;try{r=await sb.rpc("adult_coupons")}catch(e){return}
  if(r.error||!r.data||!r.data.length){box.innerHTML="";return}
  box.innerHTML='<ul class="plain small-t gap">'+r.data.map(function(c){
    return '<li><b>'+esc(c.code)+'</b>: '+esc(c.text)+(c.status==="reservado"?' <span class="tag ok">guardado para a assinatura</span>':c.status==="usado"?' <span class="tag">já usado na assinatura</span>':' <span class="tag ok">aplicado</span>')+'</li>'}).join("")+'</ul>';
}
function bindCoupons(pre){
  var f=$("#cupForm");if(!f)return;
  loadCoupons();
  f.onsubmit=redeem;
  if(pre){$("#cupCode").value=pre;redeem({preventDefault:function(){}})}   // veio por link de cupom: já preenche e aplica, para ninguém pagar o preço cheio
  async function redeem(e){
    e.preventDefault();
    var code=$("#cupCode").value.trim(),msg=$("#cupMsg"),btn=$("#cupBtn");
    if(!code){msg.textContent="Digite o código do cupom.";msg.className="msg bad";return}
    btn.disabled=true;
    var r=await sb.rpc("adult_redeem_coupon",{p_code:code});
    btn.disabled=false;
    if(r.error){msg.textContent=FC.err(r.error);msg.className="msg bad";return}
    if(!r.data.ok){msg.textContent=FC.err({message:r.data.why});msg.className="msg bad";return}
    if(r.data.reserved){
      FC.toast("Cupom guardado: "+r.data.text+". Ele vale quando você assinar o VIP.");showPlans();
    }else{
      FC.toast("Cupom aplicado: "+r.data.text+"!");showPlans();
    }
  }
}

/* ---------- Trilha Turbo (resumo para os pais e configuração) ----------
   Só o que ajuda o adulto: se a Turbo de hoje foi feita, quantos fatos já estão firmes em cada operação, quais fatos pedem atenção e quais aparelhos
   a criança usa. Sem tempos em milissegundos, sem comparar com outras crianças, sem ranking. Regras em turbo/ESPECIFICACAO.md.
   Se o banco não tiver as tabelas da Turbo, nada disto aparece e o resto do painel segue normal. */
var TURBO_OK=null;
async function turboLoad(id){
  if(!FC.turbo)return null;
  try{
    var r=await Promise.all([
      sb.rpc("adult_turbo_summary",{p_student:id,p_day:FC.today()}),
      sb.from("turbo_students").select("unlocked,age,skip_placement,placement,devices").eq("student_id",id).maybeSingle(),
      sb.from("turbo_days").select("study_day,status,attempts,promoted").eq("student_id",id).order("study_day",{ascending:false}).limit(14)]);
    if(r[0].error||r[1].error||r[2].error){TURBO_OK=false;return null}
    TURBO_OK=true;
    var days=r[2].data||[],acc=null;
    /* acerto dos 3 últimos dias com Turbo, só se nenhum fato subiu de degrau (é quando o aviso pode aparecer). Falhou ou sem turbo_log: acc fica nulo e o aviso é neutro. */
    var rec=days.filter(function(d){return d.attempts>0}).slice(0,3);
    if(rec.length===3&&rec.every(function(d){return d.promoted===0})){
      try{
        var lg=await sb.from("turbo_log").select("ok").eq("student_id",id).in("study_day",rec.map(function(d){return d.study_day})).limit(2000);
        if(!lg.error&&lg.data&&lg.data.length)acc={total:lg.data.length,ok:lg.data.filter(function(l){return l.ok}).length};
      }catch(e){}
    }
    return{sum:r[0].data||{},cfg:r[1].data,days:days,acc:acc};
  }catch(e){TURBO_OK=false;return null}
}
var DEV_NOME={celular:"Celular",tablet:"Tablet",computador:"Computador"};
function turboPanel(t,s,today){
  if(!t||!FC.turbo)return "";
  var T=FC.turbo,cat=T.catalogo(),sum=t.sum||{},cfg=t.cfg||{},ops=sum.ops||{},unl=cfg.unlocked||["soma"],gate=Math.round(T.P.GATE*100);
  var row=t.days.filter(function(d){return d.study_day===today})[0],kind=FC.dayKind(s,today);
  var tag=row&&row.status==="done"?'<span class="tag ok">Turbo de hoje concluída</span>'
    :row&&row.attempts>0?'<span class="tag warn">Turbo de hoje em andamento</span>'
    :kind==="rest"?'<span class="tag">Hoje é descanso</span>':'<span class="tag">Turbo de hoje ainda não feita</span>';
  var niv=cfg.placement?"Nivelamento feito"+(cfg.placement.dia!=null?" em "+FC.dm(T.dataDe(cfg.placement.dia)):""):cfg.skip_placement?"Nivelamento pulado pelos pais":"Nivelamento ainda não feito";
  var pct={},bloq={},learning=0;
  T.ORDEM.forEach(function(o){var f=(ops[o]&&ops[o].firm)||0;pct[o]=f/cat[o].facts.length;learning+=(ops[o]&&ops[o].learning)||0});
  T.ORDEM.forEach(function(o){var req=T.REQ[o];bloq[o]=(o!=="soma"&&unl.indexOf(o)<0)||(!!req&&(bloq[req]||pct[req]<T.P.GATE))});
  var rows=T.ORDEM.filter(function(o){return !bloq[o]}).map(function(o){
    var total=cat[o].facts.length,x=ops[o]||{},firm=x.firm||0,lrn=x.learning||0;
    return '<button type="button" class="tp-open" data-tdop="'+o+'" aria-label="'+esc(cat[o].nome)+': '+firm+' de '+total+' firmes, '+lrn+' em treino. Ver os fatos"><div class="tp-row"><div class="split"><b>'+esc(cat[o].nome)+'</b><span class="muted small-t num">'+firm+' de '+total+' firmes'+(lrn?' · '+lrn+' em treino':'')+'</span></div>'+
      '<div class="tp-bar" role="img" aria-label="'+firm+' fatos firmes e '+lrn+' em treino, de '+total+'"><i class="f" style="width:'+(100*firm/total).toFixed(1)+'%"></i><i class="l" style="width:'+(100*lrn/total).toFixed(1)+'%"></i></div></div>'+
      '<span class="tp-go"><span>Ver os fatos</span><span class="chev" aria-hidden="true">›</span></span></button>';
  }).join("");
  /* operações fechadas: as que os pais não liberaram e as que esperam a base ficar firme, numa linha cada grupo */
  function nomes(l){l=l.map(function(o){return cat[o].nome.toLowerCase()});return l.length>1?l.slice(0,-1).join(", ")+" e "+l[l.length-1]:l[0]}
  var naoLib=T.ORDEM.filter(function(o){return bloq[o]&&o!=="soma"&&unl.indexOf(o)<0}),espera=T.ORDEM.filter(function(o){return bloq[o]&&naoLib.indexOf(o)<0});
  var fechadas=(espera.length?'<p class="muted small-t gap">'+esc(nomes(espera).replace(/^./,function(c){return c.toUpperCase()}))+' '+(espera.length>1?'abrem':'abre')+' quando a operação de base chegar a '+gate+'% de fatos firmes.</p>':'')+
    (naoLib.length?'<p class="muted small-t'+(espera.length?'':' gap')+'">'+esc(nomes(naoLib).replace(/^./,function(c){return c.toUpperCase()}))+': não '+(naoLib.length>1?'liberadas':'liberada')+' para este aluno (aba Programa).</p>':'');
  var recent=t.days.filter(function(d){return d.attempts>0}).slice(0,3);
  /* Nenhum fato subiu de degrau em 3 dias. Subir exige sessão sem erro, sem dica, dentro da meta de tempo e, depois, o calendário de revisão (1, 3, 7, 14 e 30 dias). Por isso quem acerta tudo também pode ficar parado.
     Só vira alerta se o acerto estiver baixo; com acerto bom, é uma nota que explica o motivo; sem o dado de acerto, a nota neutra. */
  var alerta="";
  if(recent.length===3&&learning>0&&recent.every(function(d){return d.promoted===0})){
    var acc=t.acc,taxa=acc?acc.ok/acc.total:null,pc=acc?Math.round(100*taxa):null;
    if(taxa!==null&&taxa<T.P.ACERTO_MIN)
      alerta='<div class="panel offer"><b>Nos últimos 3 dias de Turbo, ele acertou '+pc+'% e nenhum fato novo ficou firme</b><p class="small-t">Vale sentar com ele numa sessão e ver onde ele trava. A aba Atenção mostra os fatos que mais pedem ajuda.</p></div>';
    else
      alerta='<div class="panel"><b>Nos últimos 3 dias de Turbo, nenhum fato subiu de degrau'+(taxa!==null?', mas ele acertou '+pc+'%':'')+'</b><p class="small-t muted">'+
        (taxa!==null?'Ele está indo bem. ':'')+'Para subir, o fato precisa de uma sessão sem erro, sem dica e dentro da meta de tempo; depois, as revisões nos dias 1, 3, 7, 14 e 30. Acertar não basta: se as respostas estão um pouco lentas ou os fatos esperam a próxima revisão, nada sobe nesses dias. Não é motivo de preocupação.</p></div>';
  }
  var devs=Object.keys(cfg.devices||{}).map(function(k){return esc(DEV_NOME[k]||k)+' ('+cfg.devices[k]+')'}).join(", ");
  var comecou=T.ORDEM.some(function(o){return ops[o]&&ops[o].registered>0});
  return '<div class="panel" id="turboBox"><div class="split"><div class="eyebrow">Trilha Turbo</div>'+tag+'</div>'+alerta+
    (comecou?rows+fechadas:'<p class="muted gap">'+(cfg.placement||cfg.skip_placement?'Ele ainda não treinou nenhum fato na Turbo.':'Ele ainda não começou a Turbo. Na primeira vez, ela abre com um jogo rápido para descobrir por onde começar.')+'</p>')+
    '<details class="gap tp-more"><summary>Como ler este quadro</summary><p class="muted small-t">Fato firme é a conta que ele já responde sem pensar muito e que acertou em dias diferentes. Na barra, a parte escura são os firmes; a clara, os que estão em treino. Toque numa operação para ver cada fato, o mapa da tabuada e o que vem pela frente. As contas de cada dia ficam no Histórico, e os fatos que pedem ajuda, na aba Atenção.</p>'+
    '<p class="muted small-t">'+esc(niv)+'.'+(devs?' Aparelhos usados (sessões): '+devs+'.':'')+'</p></details></div>';
}
/* ---------- Trilha Turbo: detalhe de uma operação ----------
   Toque na barra de uma operação: "Caminho" (famílias de truques, com cada fato), "Mapa" (a tabuada colorida) e "Por vir" (revisões marcadas,
   fatos na fila e quando a próxima operação abre). Lê turbo_facts do aluno; sem dado novo no banco. */
var TD_DIA=["dom","seg","ter","qua","qui","sex","sáb"];
function tdData(iso){var p=iso.split("-"),d=new Date(+p[0],+p[1]-1,+p[2]);return TD_DIA[d.getDay()]+" "+FC.dm(iso)}
function tdRel(n){return n<=0?"hoje":n===1?"amanhã":"em "+n+" dias"}
function tdRev(m){return Object.keys(m).length}
var TD_NOME=["Na fila","Novo","Aprendendo","Consolidando","Firme","Firme há mais tempo"];   /* os estados 4 e 5 contam como firmes no quadro; só o 5 já passou pelas revisões mais longas */
function tdLegend(){
  return '<div class="tdlg">'+[5,4,3,2,1,0].map(function(k){return '<span><i class="sw s'+k+'"></i>'+TD_NOME[k]+'</span>'}).join("")+'</div>';
}
async function turboOpen(id,op,t,today){
  var T=FC.turbo,cat=T.catalogo(),C=cat[op],cfg=(t&&t.cfg)||{},unl=cfg.unlocked||["soma"];
  var ov=FC.overlay('<h2>'+esc(C.nome)+': os fatos</h2><div id="tdBody"><p class="loading">Carregando…</p></div>',{cls:"tdov"});
  var r;try{r=await sb.from("turbo_facts").select("fact_id,state,due,ok_days,stubborn").eq("student_id",id)}catch(e){r={error:e}}
  var box=ov.el.querySelector("#tdBody");if(!box)return;
  if(r.error){box.innerHTML='<p class="msg bad">Não deu para carregar os fatos agora. Tente de novo em instantes.</p>';return}
  var by={};(r.data||[]).forEach(function(x){by[x.fact_id]={s:x.state,due:x.due,ok:x.ok_days||0,stub:!!x.stubborn}});
  function st(f){return by[f.id]?by[f.id].s:0}
  var fs=C.facts,cnt=[0,0,0,0,0,0];fs.forEach(function(f){cnt[st(f)]++});
  var firm=cnt[4]+cnt[5],view="caminho",sel=null,dToday=T.diaDe(today);
  function chip(f){return '<span class="tag num ch s'+st(f)+'" title="'+TD_NOME[st(f)]+'">'+esc(f.eq)+'</span>'}
  function caminho(){
    var h='<p class="muted small-t">A Turbo ensina por famílias de truques, uma de cada vez. Toque numa família para ver as contas.</p><div class="tdfams">';
    C.fams.forEach(function(nm,fi){
      var l=fs.filter(function(f){return f.fam===fi});if(!l.length)return;
      var n=[0,0,0,0,0,0];l.forEach(function(f){n[st(f)]++});
      var fm=n[4]+n[5],tot=l.length,learn=n[1]+n[2],
        k=n[0]===tot?["w","○","Na fila"]:fm===tot?["d","✓","Firme"]:learn?["p","●","Aprendendo agora"]:n[0]?["t","↻","Em andamento"]:["t","↻","Consolidando"];
      h+='<details class="tdfam"><summary><span class="tdico '+k[0]+'" aria-hidden="true">'+k[1]+'</span><span class="tdnm"><b>'+esc(nm)+'</b><small>'+k[2]+' · '+fm+' de '+tot+' firmes</small></span><span class="chev" aria-hidden="true">›</span>'+
        '<span class="tdmini"><i class="f" style="width:'+(100*fm/tot)+'%"></i><i class="l" style="width:'+(100*n[3]/tot)+'%"></i><i class="n" style="width:'+(100*learn/tot)+'%"></i></span></summary>'+
        '<div class="tp-chips">'+l.map(chip).join(" ")+'</div></details>';
    });
    return h+'</div>'+tdLegend();
  }
  function mapa(){
    var rows=op==="div"?10:11,M=[];for(var i=0;i<rows;i++)M.push([]);
    fs.forEach(function(f){f.cells.forEach(function(c){if(M[c[0]])M[c[0]][c[1]]=f})});
    var h='<div class="tdmapw"><div class="tdmapl"><p class="muted small-t">Cada quadradinho é uma conta da tabuada, e o número é o resultado. Toque para ver o estado dela.</p><div class="tdgrid" role="group" aria-label="Mapa dos fatos"><i class="h"></i>';
    for(var c=0;c<=10;c++)h+='<i class="h">'+c+'</i>';
    M.forEach(function(row,ri){
      h+='<i class="h">'+(op==="div"?ri+1:ri)+'</i>';
      for(var c2=0;c2<=10;c2++){var f=row[c2];h+=f?'<button type="button" class="s'+st(f)+(sel===f.id?' sel':'')+'" data-fid="'+esc(f.id)+'" aria-label="'+esc(f.eq)+' = '+f.res+': '+TD_NOME[st(f)].toLowerCase()+'">'+f.res+'</button>':'<i></i>'}
    });
    h+='</div>'+tdLegend()+'</div><div class="tdmapr">';
    var f=sel&&T.porId(sel);
    if(f){
      var b=by[f.id]||{s:0},bits=[TD_NOME[b.s]];
      if(b.ok)bits.push('acertou em '+b.ok+(b.ok===1?' dia':' dias'));
      if(b.stub)bits.push('voltou a errar, então a Turbo traz com dica');
      if(b.s>=3&&b.due){var n=T.diaDe(b.due)-dToday;bits.push('próxima revisão '+(n<=0?'hoje':'<b>'+tdData(b.due)+'</b> ('+tdRel(n)+')'))}
      h+='<div class="tddet"><div class="big num">'+esc(f.eq)+' = '+f.res+'</div><span class="muted">'+bits.join(' · ')+'</span></div>';
    }else h+='<p class="muted small-t">Nenhuma conta escolhida.</p>';
    return h+'</div></div>';
  }
  function porVir(){
    var due={},later=0,sem=0;
    fs.forEach(function(f){var b=by[f.id];if(!b||b.s<3||!b.due)return;var n=Math.max(0,T.diaDe(b.due)-dToday);if(n>7)later++;else{var k=n;due[k]=(due[k]||0)+1}});
    var h='<div class="tdpv"><div class="tdpvl"><h4>Próximas revisões</h4>';
    var ks=Object.keys(due).map(Number).sort(function(a,b){return a-b});
    if(ks.length||later){
      h+='<ul class="tdtl">'+ks.map(function(n){var d=new Date(+today.slice(0,4),+today.slice(5,7)-1,+today.slice(8,10)+n),iso=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
        return '<li><b>'+(n===0?'Hoje ou atrasados':tdData(iso))+' · '+due[n]+(due[n]===1?' fato':' fatos')+'</b><span>'+(n===0?'entram na próxima sessão':tdRel(n))+'</span></li>'}).join("")+
        (later?'<li class="far"><b>Mais adiante · '+later+(later===1?' fato':' fatos')+'</b><span>revisões depois de 7 dias</span></li>':'')+'</ul>';
    }else h+='<p class="muted small-t">Nenhuma revisão marcada ainda.</p>';
    var learn=cnt[1]+cnt[2];
    h+='</div><div class="tdpvr"><h4>Em aprendizado e na fila</h4><p class="small-t">'+(learn?'<b>'+learn+'</b> '+(learn===1?'fato aparece':'fatos aparecem')+' em toda sessão até ficarem consolidados. ':'Nenhum fato em aprendizado agora. ')+
      (cnt[0]?'<b>'+cnt[0]+'</b> '+(cnt[0]===1?'espera':'esperam')+' na fila e '+(cnt[0]===1?'entra':'entram')+' aos poucos, no máximo 8 em aprendizado ao mesmo tempo.':'Todos os '+fs.length+' fatos já apareceram.')+'</p>';
    var deps=T.ORDEM.filter(function(o){return T.REQ[o]===op});
    if(deps.length){
      h+='<h4>Depois '+(op==="soma"?'da':'de')+' '+esc(C.nome.toLowerCase())+'</h4>';
      deps.forEach(function(o){
        var need=Math.ceil(T.P.GATE*fs.length-1e-9),falta=Math.max(0,need-firm),lib=unl.indexOf(o)>=0;
        h+='<div class="tdgate"><b>'+esc(cat[o].nome)+'</b><div class="tdgbar"><i style="width:'+(100*Math.min(firm,need)/need).toFixed(1)+'%"></i></div>'+
          '<div class="split small-t"><span class="muted">'+firm+' de '+need+' firmes</span><span>'+(falta?'<b>faltam '+falta+'</b> para abrir':'<b>base pronta</b>')+'</span></div>'+
          (lib?'':'<p class="muted small-t">Ainda não liberada para este aluno (aba Programa).</p>')+'</div>';
      });
      h+='<p class="muted small-t gap">Cada operação abre quando a base chega a '+Math.round(T.P.GATE*100)+'% de fatos firmes.</p>';
    }
    return h+'</div></div>';
  }
  function draw(){
    var tabs=[["caminho","Caminho"],["mapa","Mapa"],["porvir","Por vir"]];
    box.innerHTML='<p class="muted small-t num">'+firm+' firmes · '+(cnt[1]+cnt[2]+cnt[3])+' em treino · '+cnt[0]+' na fila</p>'+
      '<div class="tdtabs" role="tablist">'+tabs.map(function(x){return '<button type="button" role="tab" aria-selected="'+(view===x[0])+'" class="'+(view===x[0]?'on':'')+'" data-v="'+x[0]+'">'+x[1]+'</button>'}).join("")+'</div>'+
      '<div class="tdpane">'+(view==="caminho"?caminho():view==="mapa"?mapa():porVir())+'</div>';
    $$("[data-v]",box).forEach(function(b){b.onclick=function(){view=b.getAttribute("data-v");draw()}});
    $$("[data-fid]",box).forEach(function(b){b.onclick=function(){sel=b.getAttribute("data-fid");draw()}});
  }
  draw();
}
function bindTurboPanel(id,t,today){
  $$("[data-tdop]").forEach(function(b){b.onclick=function(){turboOpen(id,b.getAttribute("data-tdop"),t,today)}});
}
/* ---------- Trilha Turbo no Histórico e na Atenção ----------
   Histórico: as contas de cada dia entram na página do dia. Lê turbo_log (migracoes/2026-11-18-turbo-historico.sql), gravado sempre, sem depender
   do consentimento. Sem a tabela, o Histórico segue só com as folhas.
   Atenção: fatos teimosos, fatos mais demorados e o que está em treino agora. */
var TURBO_ESTADO=["Na fila","Novo","Aprendendo","Consolidando","Firme","Firme há mais tempo"];
var TURBO_OP={"+":"soma","-":"sub","×":"mult","÷":"div"};
function turboTempo(ms,meta){
  if(ms==null)return "";
  return ' <span class="muted small-t">'+FC.fmtSec(ms)+'</span>'+(meta&&ms>meta*1.5?' <span class="tag warn">lenta</span>':'');
}
function turboConta(fid,ans,ok){
  var f=FC.turbo.porId(fid);if(!f)return esc(fid);
  return '<span class="num">'+esc(f.eq)+' = '+(ok?'<b>'+f.res+'</b> <span class="turbo-ok" aria-label="acertou">✓</span>':'<s>'+(ans==null?"–":ans)+'</s> <b>'+f.res+'</b>'+(ans==null?' <span class="muted small-t">(não sei)</span>':''))+'</span>';
}
/* Meta de tempo até o primeiro toque, em ms: a mesma conta do motor (metaDe), com a idade e os fatos já firmes do aluno. Sem dados, null. */
async function turboMeta(id){
  try{
    var r=await Promise.all([sb.from("turbo_students").select("age").eq("student_id",id).maybeSingle(),
      sb.from("turbo_facts").select("fact_id,state,lat_ms").eq("student_id",id).gte("state",4)]);
    if(r[0].error||r[1].error)return null;
    var fatos={};(r[1].data||[]).forEach(function(f){fatos[f.fact_id]={s:f.state,lat:f.lat_ms}});
    return FC.turbo.metaDe({idade:(r[0].data&&r[0].data.age)||8,fatos:fatos});
  }catch(e){return null}
}
/* Devolve {dia: {rows:[contas na ordem em que ele fez], ok:acertos}} ou null se não houver registro da Turbo. */
async function loadTurboLog(id){
  if(!FC.turbo||TURBO_OK===false)return null;
  try{
    var r=await sb.from("turbo_log").select("id,study_day,fact_id,kind,ok,answer,t1_ms").eq("student_id",id).order("id",{ascending:false}).limit(1000);
    if(r.error)return null;
    var by={meta:await turboMeta(id)};   /* by.meta: meta de tempo em ms (ou null); as demais chaves são datas */
    r.data.slice().reverse().forEach(function(x){var d=by[x.study_day]||(by[x.study_day]={rows:[],ok:0});d.rows.push(x);if(x.ok)d.ok++});
    return by;
  }catch(e){return null}
}
function turboAtencao(t){
  if(!t||!FC.turbo)return "";
  var T=FC.turbo,sum=t.sum||{};
  function chips(ids){return ids.map(function(id){var f=T.porId(id);return f?'<span class="tag num">'+esc(f.eq)+'</span>':""}).join(" ")}
  var stub=sum.stubborn||[],slow=(sum.slowest||[]).filter(function(id){return stub.indexOf(id)<0});
  return '<div class="panel" id="turboAt"><div class="eyebrow">Trilha Turbo</div>'+
    (stub.length?'<div class="gap"><b>Fatos teimosos</b><p class="muted small-t">Ele já tinha aprendido e voltou a errar. A Turbo traz de volta com uma dica.</p><div class="tp-chips">'+chips(stub)+'</div></div>':'')+
    (slow.length?'<div class="gap"><b>Fatos mais demorados</b><p class="muted small-t">Os que ele ainda leva mais tempo para responder.</p><div class="tp-chips">'+chips(slow)+'</div></div>':'')+
    (!stub.length&&!slow.length?'<p class="muted gap">Nenhum fato da Turbo pede atenção agora.</p>':'')+
    '<div id="turboNow"></div></div>';
}
/* O que ele treina agora na Turbo (novas, aprendendo, consolidando), por operação. Fica fechado: é consulta, não alerta. */
async function loadTurboNow(id){
  var box=$("#turboNow");if(!box)return;
  var r;try{r=await sb.from("turbo_facts").select("fact_id,state,due").eq("student_id",id).gte("state",1).lte("state",3).order("due",{ascending:true})}catch(e){return}
  if(r.error||!r.data||!r.data.length)return;
  var T=FC.turbo,cat=T.catalogo(),now={};
  r.data.forEach(function(x){var op=TURBO_OP[x.fact_id.charAt(0)];if(op)(now[op]=now[op]||[]).push(x)});
  var html=T.ORDEM.filter(function(o){return now[o]}).map(function(o){
    var l=now[o],shown=l.slice(0,24).map(function(x){var f=T.porId(x.fact_id);return f?'<span class="tag num">'+esc(f.eq)+' <small class="muted">· '+esc(TURBO_ESTADO[x.state].toLowerCase())+'</small></span>':""}).join(" ");
    return '<div class="gap"><b>'+esc(cat[o].nome)+'</b> <span class="muted small-t">· '+l.length+' em treino</span><div class="tp-chips">'+shown+(l.length>24?' <span class="muted small-t">+'+(l.length-24)+'</span>':'')+'</div></div>';
  }).join("");
  box.innerHTML='<details class="gap"><summary>Fatos em treino agora ('+r.data.length+')</summary>'+html+'</details>';
}
/* Configuração no cadastro e no programa: pular o jogo de nivelamento e escolher quais operações podem abrir. */
function turboFields(s){
  if(TURBO_OK===false||!FC.turbo)return "";
  var T=FC.turbo,cfg=s&&s._turbo,unl=(cfg&&cfg.unlocked)||["soma"],feito=!!(cfg&&cfg.placement),pula=!!(cfg&&cfg.skip_placement);
  var ops=T.ORDEM.map(function(o){
    return '<label class="chk"><input type="checkbox" name="tops" value="'+o+'"'+(o==="soma"||unl.indexOf(o)>=0?" checked":"")+(o==="soma"?" disabled":"")+'><span>'+esc(T.catalogo()[o].nome)+'</span></label>'}).join("");
  return '<div class="adv-sec" id="pTurbo"><h4>Trilha Turbo: nivelamento e operações que podem abrir</h4><div class="adv-body">'+
    '<label class="consent-chk"><input type="checkbox" id="pTurboSkip"'+(pula?" checked":"")+(feito?" disabled":"")+'><span>Pular o jogo de nivelamento da primeira entrada</span></label>'+
    '<small>'+(feito?"O nivelamento já foi feito.":"O jogo leva uns 5 minutos e descobre por onde a criança começa na Turbo. Se pular, ela começa do primeiro fato.")+'</small>'+
    '<fieldset class="field"><legend>Operações que a Turbo pode abrir</legend><div class="chks">'+ops+'</div>'+
    '<small>A soma é sempre liberada. Cada operação só abre quando a base dela está firme (85% dos fatos). Subtração, multiplicação e divisão ainda estão em teste.</small></fieldset></div></div>';
}
function readTurbo(){
  var box=$("#pTurbo");if(!box)return null;
  var skip=$("#pTurboSkip"),unl=["soma"].concat($$('input[name="tops"]:checked',box).map(function(c){return c.value}).filter(function(o){return o!=="soma"}));
  return{unlocked:unl,skip:skip&&!skip.disabled?skip.checked:null};
}
async function saveTurbo(id,t){
  if(!t)return true;
  try{
    var ex=await sb.from("turbo_students").select("student_id").eq("student_id",id).maybeSingle();
    if(ex.error)return false;
    var patch={unlocked:t.unlocked};if(t.skip!=null)patch.skip_placement=t.skip;
    var r=ex.data?await sb.from("turbo_students").update(patch).eq("student_id",id):await sb.from("turbo_students").insert(Object.assign({student_id:id},patch));
    return !r.error;
  }catch(e){return false}
}

/* Endereços da área dos pais: #/ (lista), #/novo, #/cadastrado, #/aluno/ID/ABA e #/aluno/ID/historico/AAAA-MM-DD (um dia do Histórico). */
var PAI_TABS=["resumo","album","amigos","historico","dificuldades","programa","acesso"],VIEW_TABS=["resumo","album","historico","dificuldades"];   // as abas que o admin vê ao olhar como responsável
function route(path){
  if(!U.user)return;
  var m=/^\/aluno\/([A-Za-z0-9_-]{1,64})(?:\/([a-z]+)(?:\/(\d{4}-\d\d-\d\d))?)?$/.exec(path);
  if(path==="/novo")return showForm();
  if(path==="/planos")return showPlans();
  if(path==="/perfil")return showProfile();
  if(m){
    var tab=m[2];
    if(PAI_TABS.indexOf(tab)>=0){FC.tabState.pai=tab;try{sessionStorage.setItem("fc_tab_pai",tab)}catch(e){}}
    var day=FC.tabState.pai==="historico"&&m[3]?m[3]:null;
    if(U.detail===m[1]&&FC.$('.shell[data-scope="pai"]')){
      FC.gotoTab(FC.tabState.pai,true);
      if(U.hist&&U.hist.id===m[1]&&U.hist.day!==day){U.hist.day=day;U.hist.render()}
      return;
    }
    return detail(m[1],day);
  }
  dash();   // "/", "/cadastrado" e qualquer endereço desconhecido
}
function start(){
  if(/[?&]pagamento=ok/.test(location.search)){   // volta do Asaas: sempre cai na tela principal, com o aviso de pagamento
    PAYRET=true;
    try{history.replaceState(null,"",location.pathname)}catch(e){}   // tira o ?pagamento=ok e o #/perfil antigo do endereço
  }
  var p=FC.nav.path();
  if(p!=="/")FC.nav.seed("/");   // entrou por um endereço de dentro do app: o voltar leva para a lista
  route(p);
}
FC.adultApp=async function(){
  FC.nav.handler=route;
  sb.auth.onAuthStateChange(function(ev){
    if(ev==="SIGNED_OUT"){U.user=null;U.mailAsked=false;showAuth("login")}
    if(ev==="PASSWORD_RECOVERY")showNewPassword();
  });
  var recovery=/type=recovery/.test(location.hash);
  var r=await sb.auth.getSession();
  if(recovery&&r.data.session){U.user=r.data.session.user;return showNewPassword()}
  if(r.data.session){U.user=r.data.session.user;return start()}
  /* Botões da página de apresentação (landing.html): ?cadastro=1 abre direto em Cadastrar; ?entrar=1, em Entrar. O parâmetro sai do endereço. */
  var deLp=/[?&](cadastro|entrar)=/.exec(location.search);
  if(deLp)try{var ul=new URL(location.href);ul.searchParams.delete("cadastro");ul.searchParams.delete("entrar");history.replaceState(null,"",ul.pathname+ul.search+ul.hash)}catch(e){}
  showAuth(deLp&&deLp[1]==="cadastro"?"reg":"login");
};

/* ---------- e-mail ainda não confirmado ----------
   Quem se cadastra entra normalmente (opção "Allow unverified email sign-ins" do Supabase). Enquanto não confirma, aparece um aviso fixo
   no topo, um pop-up ao entrar e o cadastro de aluno fica bloqueado. A trava de verdade está no banco (migracoes/2026-11-27-email-confirmado.sql). */
function emailPendente(){return !!(U.user&&U.user.email&&!U.user.email_confirmed_at)}
function mailBarHtml(){
  if(!emailPendente())return "";
  return '<div class="mailbar" role="status"><span>Confirme seu e-mail: enviamos um link para <b>'+esc(U.user.email)+'</b>.</span><button type="button" class="link" id="mbResend">Reenviar e-mail</button></div>';
}
var RESEND_AT=0;
async function resendConfirm(btn){
  var wait=Math.ceil((RESEND_AT+60000-Date.now())/1000);
  if(wait>0)return FC.toast("Espere "+wait+" segundos para reenviar.",true);
  if(btn)btn.disabled=true;
  try{
    var r=await sb.auth.resend({type:"signup",email:U.user.email,options:{emailRedirectTo:location.origin+"/"}});
    if(r.error)throw r.error;
    RESEND_AT=Date.now();FC.toast("Enviamos de novo. Olhe também a caixa de spam.");
  }catch(e){FC.toast(FC.err(e),true)}
  if(btn)btn.disabled=false;
}
/* "Já confirmei": pergunta ao servidor se o e-mail já aparece como confirmado */
async function refreshEmail(){
  try{var g=await sb.auth.getUser();if(g.data&&g.data.user)U.user=g.data.user}catch(e){}
  return !emailPendente();
}
/* Janela que pede a confirmação. aoConfirmar roda quando o servidor passa a mostrar o e-mail como confirmado. */
function mailOverlay(titulo,texto,fechar,aoConfirmar){
  var ov=FC.overlay('<h2>'+esc(titulo)+'</h2><p>'+texto+'</p><p class="muted small-t">Não achou a mensagem? Olhe a caixa de spam. Digitou o e-mail errado? Toque em Sair e crie a conta de novo com o e-mail certo.</p>'+
    '<p class="msg bad" id="mpMsg" role="alert"></p><div class="actions"><button type="button" class="btn" id="mpDone">Já confirmei</button><button type="button" class="btn ghost" id="mpResend">Reenviar e-mail</button></div>',{button:fechar});
  $("#mpResend",ov.el).onclick=function(){resendConfirm(this)};
  $("#mpDone",ov.el).onclick=async function(){
    var b=this;b.disabled=true;
    var ok=await refreshEmail();b.disabled=false;
    if(!ok){$("#mpMsg",ov.el).textContent="Ainda não aparece como confirmado. Abra o link do e-mail e toque aqui de novo.";return}
    ov.close();FC.toast("E-mail confirmado! Obrigado.");aoConfirmar();
  };
  return ov;
}
/* Pop-up ao entrar: uma vez por acesso, até o e-mail ser confirmado. */
function mailPopup(){
  if(!emailPendente()||U.mailAsked)return;
  U.mailAsked=true;
  mailOverlay("Confirme seu e-mail","Enviamos um link para <b>"+esc(U.user.email)+"</b>. Enquanto você não confirmar, o cadastro de alunos fica bloqueado. O resto você já pode usar.","Lembrar depois",dash);
}
/* Trava do botão "Cadastrar aluno": devolve true (e explica) se o e-mail ainda não foi confirmado. */
function bloqueioEmail(){
  if(!emailPendente())return false;
  mailOverlay("Confirme seu e-mail primeiro","Para cadastrar um aluno, confirme o e-mail <b>"+esc(U.user.email)+"</b>. É só abrir o link que enviamos.","Voltar",showForm);
  return true;
}
function topbar(extra){
  var name=U.profile?esc(U.profile.name||"")+(U.profile.role==="professor"?" · professor(a)":" · responsável"):"";
  return '<header class="appbar"><img src="icons/icon-192.png" alt=""><div class="grow"><b>Folhinha <span class="vipw">VIP</span></b><small>'+(extra||"Painel para pais e professores")+'</small></div>'+
    (U.user?'<div class="who"><span class="who-name">'+name+'</span>'+(U.partner?'<a class="iconbtn" id="parBtn" href="/parceiro" title="Área do parceiro" aria-label="Área do parceiro">'+FC.icon("chart")+'</a>':'')+(U.admin?'<a class="iconbtn" id="admBtn" href="/adm" title="Área administrativa" aria-label="Área administrativa">'+FC.icon("shield")+'</a>':'')+'<button type="button" class="iconbtn" id="profileBtn" aria-label="Meu perfil" title="Meu perfil">'+FC.icon("user")+'</button><button class="btn ghost small" id="logout">Sair</button></div>':'')+'</header>'+mailBarHtml();
}
function bindTop(){var b=$("#logout");if(b)b.onclick=function(){sb.auth.signOut()};var pf=$("#profileBtn");if(pf)pf.onclick=showProfile;var mr=$("#mbResend");if(mr)mr.onclick=function(){resendConfirm(mr)}}
function errScreen(e,retry){
  FC.render(topbar()+'<div class="panel center"><h1>Não deu para carregar</h1><p class="muted">'+esc(FC.err(e))+'</p><p><button class="btn" id="retry">Tentar de novo</button></p></div>');
  bindTop();$("#retry").onclick=retry||dash;
}

/* ---------- autorização dos dados de estudo (uma vez, vale para todos os alunos do responsável) ---------- */
/* Pop-up com as duas respostas. Devolve true (autorizou), false (não autorizou) ou null (fechou sem responder). */
function askConsent(later){
  return new Promise(function(resolve){
    var ov=FC.overlay('<h2>Dados de estudo dos seus alunos</h2>'+
      '<p>Podemos guardar os dados de estudo das crianças que você cadastrar (tempo e acertos em cada conta, folhas feitas e uso do aplicativo) para melhorar o sistema?</p>'+
      '<p class="muted small-t">Uma resposta só vale para todas as crianças, as de hoje e as futuras. Os dados ficam sem o nome do aluno, só o administrador do sistema os vê, e você muda a resposta quando quiser em Meu perfil.</p>'+
      '<div class="actions"><button type="button" class="btn" id="cYes">Autorizo</button><button type="button" class="btn ghost" id="cNo">Não autorizo</button></div>',
      {button:later||"Decidir depois",onClose:function(){resolve(null)}});
    $("#cYes",ov.el).onclick=function(){resolve(true);ov.close()};
    $("#cNo",ov.el).onclick=function(){resolve(false);ov.close()};
  });
}
async function saveConsent(v){
  var r=await sb.rpc("set_data_consent",{p_value:v});
  if(r.error){FC.toast(FC.err(r.error),true);return false}
  if(U.profile)U.profile.data_consent=v;
  return true;
}
/* Conta antiga ou que ainda não respondeu: pergunta uma vez por visita ao painel */
async function offerConsent(){
  if(!U.profile||U.profile.data_consent!=null||U.consentAsked)return;
  U.consentAsked=true;
  var v=await askConsent("Decidir depois");
  if(v!==null&&await saveConsent(v))FC.toast(v?"Autorização registrada.":"Certo, não guardaremos os dados de estudo.");
}

/* ---------- entrar / cadastrar ---------- */
function showAuth(tab,msg,ok){
  FC.nav.reset();
  U.profile=null;U.admin=false;U.partner=false;
  FC.render(topbar()+'<div class="panel authbox"><div class="tabs"><button class="tab'+(tab==="login"?" on":"")+'" data-t="login">Entrar</button>'+
    '<button class="tab'+(tab==="reg"?" on":"")+'" data-t="reg">Cadastrar</button></div>'+
    '<form id="authForm" class="form" novalidate>'+
    (tab==="reg"?'<label class="field">Seu nome<input id="fName" maxlength="60" autocomplete="name" required></label>'+
      '<fieldset class="field"><legend>Você é</legend><label class="radio"><input type="radio" name="role" value="pai" checked> Pai ou mãe</label>'+
      '<label class="radio"><input type="radio" name="role" value="professor"> Professor(a)</label></fieldset>':'')+
    '<label class="field">E-mail<input id="fEmail" type="email" autocomplete="email" required></label>'+
    '<label class="field">Senha<input id="fPass" type="password" autocomplete="'+(tab==="reg"?"new-password":"current-password")+'" required><small>Mínimo de 8 caracteres</small></label>'+
    (cupomPendente()?'<p class="small-t ok-t">Cupom <b>'+esc(cupomPendente())+'</b> guardado: ele é aplicado assim que você entrar.</p>':'')+
    '<p class="msg'+(ok?" good":" bad")+'" id="authMsg" role="alert">'+esc(msg||"")+'</p>'+
    '<button class="btn" type="submit" id="authBtn">'+(tab==="reg"?"Criar conta":"Entrar")+'</button>'+
    (tab==="login"?'<button type="button" class="link" id="forgot">Esqueci minha senha</button>':'')+'</form></div>'+
    '<p class="foot-note">Aluno? Abra o link que seu pai ou professor enviou.</p><p class="foot-note"><a href="/conheca">Conheça a Folhinha VIP</a></p>');
  $$(".tab").forEach(function(b){b.onclick=function(){showAuth(b.getAttribute("data-t"))}});
  var msgEl=$("#authMsg");
  function say(t,good){msgEl.textContent=t;msgEl.className="msg "+(good?"good":"bad")}
  $("#authForm").onsubmit=async function(e){
    e.preventDefault();
    var email=$("#fEmail").value.trim(),pass=$("#fPass").value;
    if(!email||!pass)return say("Preencha e-mail e senha.");
    if(pass.length<8)return say("A senha precisa ter pelo menos 8 caracteres.");
    var btn=$("#authBtn");btn.disabled=true;
    try{
      if(tab==="reg"){
        var name=$("#fName").value.trim();if(!name){btn.disabled=false;return say("Digite seu nome.")}
        var role=$('input[name="role"]:checked').value;
        /* A autorização dos dados de estudo não é pedida aqui: o pop-up aparece no primeiro acesso (offerConsent). */
        btn.textContent="Criando a conta…";
        var r=await sb.auth.signUp({email:email,password:pass,options:{data:Object.assign({name:name,role:role},cupomPendente()?{cupom_link:cupomPendente()}:{},parceiroPendente()?{partner:parceiroPendente()}:{})}});
        if(r.error)throw r.error;
        try{localStorage.removeItem("fc_parceiro");localStorage.removeItem("fc_parceiro_em")}catch(e){}
        if(r.data.session){U.user=r.data.session.user;return dash()}
        /* Com "Allow unverified email sign-ins" ligada, o login já funciona sem confirmar; desligada, ele falha e vale a tela de confirmação. */
        var l2=await sb.auth.signInWithPassword({email:email,password:pass});
        if(!l2.error){U.user=l2.data.user;return dash()}
        return showConfirmEmail(email);
      }
      var l=await sb.auth.signInWithPassword({email:email,password:pass});
      if(l.error)throw l.error;U.user=l.data.user;dash();
    }catch(err){btn.disabled=false;btn.textContent=tab==="reg"?"Criar conta":"Entrar";say(FC.err(err))}
  };
  var fg=$("#forgot");
  if(fg)fg.onclick=async function(){
    var email=$("#fEmail").value.trim();
    if(!email)return say("Digite seu e-mail e toque de novo em “Esqueci minha senha”.");
    var r=await sb.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});
    if(r.error)return say(FC.err(r.error));
    say("Se este e-mail tiver cadastro, enviamos um link para criar uma nova senha.",true);
  };
}
/* Logo depois de criar a conta: avisa para confirmar o e-mail, em vez de deixar o formulário parado. */
function showConfirmEmail(email){
  FC.nav.reset();
  FC.render(topbar()+'<div class="panel authbox center"><h1>Confirme seu e-mail</h1>'+
    '<p>Sua conta foi criada. Enviamos um link de confirmação para <b>'+esc(email)+'</b>.</p>'+
    '<p class="muted small-t">Abra o e-mail, toque no link e depois entre com seu e-mail e senha.'+(cupomPendente()?' O cupom <b>'+esc(cupomPendente())+'</b> fica guardado na sua conta, mesmo se você confirmar em outro navegador.':'')+' Se não achar a mensagem, olhe também a caixa de spam.</p>'+
    '<div class="actions"><button type="button" class="btn" id="goLogin">Ir para o login</button></div></div>');
  $("#goLogin").onclick=function(){showAuth("login")};
}
function showNewPassword(msg){
  FC.nav.reset();
  FC.render(topbar("Nova senha")+'<div class="panel authbox"><form id="npForm" class="form"><h1>Crie uma nova senha</h1>'+
    '<label class="field">Nova senha<input id="np" type="password" autocomplete="new-password" required><small>Mínimo de 8 caracteres</small></label>'+
    '<p class="msg bad" id="npMsg" role="alert">'+esc(msg||"")+'</p><button class="btn" type="submit">Salvar senha</button></form></div>');
  $("#npForm").onsubmit=async function(e){
    e.preventDefault();var p=$("#np").value;
    if(p.length<8){$("#npMsg").textContent="A senha precisa ter pelo menos 8 caracteres.";return}
    var r=await sb.auth.updateUser({password:p});
    if(r.error){$("#npMsg").textContent=FC.err(r.error);return}
    history.replaceState(null,"",location.pathname);FC.toast("Senha alterada.");dash();
  };
}

/* ---------- lista de alunos ---------- */
function todayDone(s,sheets){var t=FC.today();return sheets.filter(function(x){return x.student_id===s.id&&x.study_day===t}).length}

async function dash(){
  FC.render('<p class="loading">Carregando…</p>');
  var prof,students,sheets,tdays=null;
  try{
    if(!U.user){var g=await sb.auth.getUser();if(g.error||!g.data.user)return showAuth("login");U.user=g.data.user}
    if(cupomPendente())return showPlans();   // chegou por um link de cupom: vai direto aos Planos com o cupom aplicado
    loadAdmin();loadPartner();
    /* "Meus alunos" = os alunos em que esta conta é responsável. Filtrar por guardians é necessário porque o administrador também enxerga os alunos dos outros (ver como responsável). */
    var mine=(await q(sb.from("guardians").select("student_id").eq("user_id",U.user.id))).map(function(g){return g.student_id});
    var res=await Promise.all([
      q(sb.from("profiles").select("name,role,data_consent,data_consent_at").eq("id",U.user.id).maybeSingle()),
      mine.length?q(sb.from("students").select("*").in("id",mine).order("created_at")):[],
      mine.length?q(sb.from("sheets").select("student_id,study_day").in("student_id",mine).eq("status","done").gte("study_day",FC.addDays(FC.today(),-60))):[]]);
    prof=res[0];students=res[1];sheets=res[2];
    await Promise.all([ensurePub(),loadPlan()]);
    if(FC.turbo){try{var tdr=await sb.from("turbo_days").select("student_id,status,attempts").in("student_id",mine).eq("study_day",FC.today());if(!tdr.error)tdays=tdr.data||[]}catch(e){}}   // a linha da Turbo é um extra: se falhar, a lista abre igual
  }catch(e){return errScreen(e,dash)}
  U.profile=prof||{name:"",role:"pai"};
  /* Cartão de cada aluno: o dia de hoje em destaque (folhas e Turbo), o nível e quanto falta para subir; QR Code e app da criança no rodapé. */
  var today=FC.today(),cards=students.map(function(s){
    var L=FC.LEVELS[s.level_idx],sk=FC.streakNow(s,today),need=(PUB&&PUB.stamps_needed)||5,got=Math.min(s.stamps,need),pct=Math.round(100*got/need);
    var kind=FC.dayKind(s,today),done=todayDone(s,sheets),quota=quotaOf(s),hoje;
    if(today<s.start_date)hoje='<span class="tag">Começa em '+FC.dm(s.start_date)+'</span>';
    else if(kind==="rest")hoje='<span class="tag">Hoje é descanso</span>';
    else if(done>=quota)hoje='<span class="tag ok">Fez as '+quota+' folhas de hoje</span>';
    else if(done>0)hoje='<span class="tag warn">Hoje: '+done+' de '+quota+' folhas</span>';
    else hoje='<span class="tag">'+(kind==="free"?"Dia livre: nenhuma folha ainda":"Ainda não estudou hoje")+'</span>';
    if(tdays&&kind!=="rest"&&today>=s.start_date&&!studentFree(s)){   // no Grátis a Turbo é trancada: a etiqueta não aparece
      var tr=tdays.filter(function(x){return x.student_id===s.id})[0];
      hoje+=tr&&tr.status==="done"?'<span class="tag ok">Turbo feita</span>':tr&&tr.attempts>0?'<span class="tag warn">Turbo em andamento</span>':'<span class="tag">Turbo ainda não feita</span>';
    }
    var nextL=FC.LEVELS[s.level_idx+1];
    return '<div class="cardwrap"><button type="button" class="card" data-id="'+s.id+'"><div class="card-top"><b class="card-name">'+esc(s.name)+'</b><span class="lvlchip">Nível '+L.id+'</span></div>'+
      '<div class="card-lv">'+esc(L.name)+'</div><div class="muted small-t">'+esc(anoLine(s,L,today,true))+'</div>'+
      '<div class="card-today">'+hoje+'</div>'+
      '<div class="split small-t card-stamps"><span>Carimbos'+(nextL?' para o nível '+esc(nextL.id):'')+'</span><b class="num">'+got+' de '+need+'</b></div>'+
      '<div class="bar"><i style="width:'+pct+'%"></i></div>'+
      (sk>0?'<div class="small-t muted">'+sk+' dia'+(sk===1?"":"s")+' seguido'+(sk===1?"":"s")+' de estudo</div>':'')+
      (s.albums_done_at?'<div class="tag ok card-done">Álbuns completos: liberar mais?</div>':'')+'</button>'+
      '<div class="card-foot"><button type="button" class="card-qr" data-qr="'+s.id+'" title="Mostrar o QR Code do aluno" aria-label="Mostrar o QR Code de '+esc(s.name)+'">'+FC.icon("qr")+'<span>QR Code</span></button>'+
      '<button type="button" class="card-share" data-share="'+s.id+'" title="Compartilhar o link do aluno" aria-label="Compartilhar o link de '+esc(s.name)+'">'+FC.icon("share")+'</button>'+
      '<a class="card-open" href="'+esc(linkFor(s.link_code))+'" target="_blank" rel="noopener" title="Abrir o app da criança em outra aba" aria-label="Abrir o app de '+esc(s.name)+' em outra aba">'+FC.icon("external")+'<span>App da criança</span></a></div></div>';
  }).join("");
  FC.render(topbar()+'<div class="section-head"><h1>Meus alunos</h1><div class="actions"><button class="btn" id="newStudent">Cadastrar aluno</button></div></div>'+
    trialBanner()+FC.onboarding.boxHtml()+(students.length?'<div class="cards">'+cards+'</div>':'<div class="panel center"><h2>Nenhum aluno ainda</h2><p class="muted">Cadastre o primeiro aluno, informe o nível dele e monte o programa de estudos. O sistema gera um link para ele entrar.</p></div>')+
    '<details class="panel"><summary>Tenho um convite de outro adulto</summary><form id="invForm" class="form inline"><label class="field grow">Código do convite<input id="invCode" maxlength="12" autocomplete="off" placeholder="Ex.: 3F9A1C20"></label><button class="btn" type="submit">Entrar no aluno</button></form><p class="msg bad" id="invMsg" role="alert"></p></details>'+FC.installBox()+FC.onboarding.footerHtml());
  U.detail=null;FC.nav.at("/");
  bindTop();FC.refreshInstall();var consentP=offerConsent();var ts=$("#trialSub");if(ts)ts.onclick=showPlans;
  var obCtx={user:U.user,name:U.profile.name,students:students,sheets:sheets};   // checklist e passeio guiado (onboarding.js)
  $("#newStudent").onclick=function(){
    if(bloqueioEmail())return;
    /* Limite de alunos do plano: explica antes de abrir o formulário (o banco recusa do mesmo jeito) */
    if(PLAN&&PLAN.students>=PLAN.max_students){
      var ov=FC.overlay('<h2>Limite de alunos do plano</h2><p class="muted">'+(PLAN.vip?'Seu plano permite '+PLAN.max_students+' aluno'+(PLAN.max_students===1?'':'s')+'.':'No plano Grátis você cadastra 1 criança. No VIP, a família cadastra até '+planLim("alunos_vip",4)+'.')+'</p>'+
        '<div class="actions"><button class="btn" id="ovPlans">Ver planos</button></div>',{button:"Fechar"});
      $("#ovPlans",ov.el).onclick=function(){ov.close();showPlans()};return;
    }
    showForm(null);
  };
  $$(".card").forEach(function(c){c.onclick=function(){openStudent(c.getAttribute("data-id"))}});
  $$("[data-qr]").forEach(function(b){b.onclick=function(){
    var s=students.filter(function(x){return x.id===b.getAttribute("data-qr")})[0];if(s)showQr(s.name,linkFor(s.link_code));
  }});
  $$("[data-share]").forEach(function(b){b.onclick=function(){
    var s=students.filter(function(x){return x.id===b.getAttribute("data-share")})[0];if(s)shareStudent(s.name,linkFor(s.link_code));
  }});
  /* Primeiro a janela de autorização; só depois o checklist e o passeio guiado. */
  consentP.catch(function(){}).then(function(){paidReturn();mailPopup();FC.onboarding.mount(obCtx)});
  $("#invForm").onsubmit=async function(e){
    e.preventDefault();var code=$("#invCode").value.trim();if(!code)return;
    var r=await sb.rpc("redeem_invite",{p_code:code});
    if(r.error){$("#invMsg").textContent=FC.err(r.error);return}
    FC.toast("Agora você acompanha "+r.data.name+".");dash();
  };
}

/* ---------- formulário do programa (cadastro e edição) ---------- */
/* Tempo aproximado de estudo por dia: de (folhas × tempo do dia de ouro) a (folhas × meta do nível), em minutos. */
function studyMinutes(levelIdx,perDay){
  var L=FC.LEVELS[levelIdx]||FC.LEVELS[0],fast=((PUB&&PUB.ouro_tempo)||80)/100;
  var lo=Math.max(1,Math.round(perDay*L.target*fast/60));
  return{L:L,lo:lo,hi:Math.max(lo,Math.round(perDay*L.target/60))};
}
function studyTimeText(levelIdx,perDay){
  var m=studyMinutes(levelIdx,perDay),L=m.L,lo=m.lo,hi=m.hi;
  return 'Tempo aproximado: '+(lo===hi?'<b>cerca de '+lo+' minuto'+(lo===1?'':'s')+'</b>':'de <b>'+lo+' a '+hi+' minutos</b>')+' de estudo por dia, no nível '+L.id+' (meta de '+FC.fmtTime(L.target)+' por folha). Muda conforme o nível dele.';
}
/* Nível escolhido no formulário: o do campo da seção "Nível e limite" ou, se ficou em "Início do ano", o primeiro nível do ano escolhido. -1 = ainda sem ano. */
function chosenLevel(){
  var lv=FC.$("#pLevel"),ano=FC.$("#pAno");if(!lv)return -1;
  if(lv.value!=="")return Number(lv.value);
  return ano&&ano.value!==""?FC.primeiroNivelDoAno(Number(ano.value)):-1;
}
/* Dias da semana por extenso: "de segunda a sexta", "no fim de semana" ou a lista. */
function diasTxt(a){
  var k=a.slice().sort(function(x,y){return x-y}),j=k.join();
  if(j==="1,2,3,4,5")return "de segunda a sexta";
  if(j==="0,6")return "no fim de semana";
  if(k.length===7)return "todos os dias";
  return k.map(function(i){return FC.DOW[i]}).join(", ");
}
/* Linha-resumo da rotina: o que o padrão (ou a escolha da seção "Dias e folhas") significa na prática. */
function resumoHtml(lv,per,sd,fd){
  var m=studyMinutes(Math.max(0,lv),per);
  return 'Estuda <b>'+diasTxt(sd)+'</b>, <b>'+per+' folhas</b> por dia (cerca de '+(m.lo===m.hi?m.lo+' min':m.lo+' a '+m.hi+' min')+'). '+
    (fd.length?'<b>'+(fd.slice().sort(function(x,y){return x-y}).join()==="0,6"?"Fim de semana livre":"Dias livres: "+fd.slice().sort(function(x,y){return x-y}).map(function(i){return FC.DOW[i]}).join(", "))+'</b>: joga se quiser, sem zerar os dias seguidos. ':'Sem dias livres. ')+
    '<button type="button" class="linkbtn" id="pMudar">Mudar</button>';
}
function checkedVals(name){return FC.$$('input[name="'+name+'"]:checked').map(function(c){return Number(c.value)})}
function refreshProgramInfo(){
  var h=FC.$("#pTime"),per=FC.$("#pPer"),lv=chosenLevel(),r=FC.$("#pResumo");
  if(!per)return;
  if(h&&lv>=0)h.innerHTML=studyTimeText(lv,Number(per.value));
  if(r){
    r.innerHTML=resumoHtml(lv,Number(per.value),checkedVals("days"),checkedVals("free"));
    var b=FC.$("#pMudar");if(b)b.onclick=function(){openAdvanced(true)};
  }
}
document.addEventListener("change",function(e){
  var t=e.target;if(!t)return;
  /* um dia é de estudo OU livre: marcar em uma lista desmarca na outra */
  if((t.name==="days"||t.name==="free")&&t.checked){
    var o=FC.$('input[name="'+(t.name==="days"?"free":"days")+'"][value="'+t.value+'"]');if(o)o.checked=false;
  }
  if(t.id==="pPer"||t.id==="pLevel"||t.id==="pAno"||t.name==="days"||t.name==="free")refreshProgramInfo();
});
var PF_FREE=false,PF_ORIG=0;   /* o formulário aberto é de um aluno do plano Grátis? e quantos álbuns ele já tinha */
function albunsTxt(){var n=planLim("albuns_gratis",1);return n+" álbum"+(n===1?"":"s")}
function programFields(s){
  PF_FREE=s?studentFree(s):!!(PLAN&&!PLAN.vip);PF_ORIG=s&&s.sticker_themes?s.sticker_themes.length:0;
  var v=s||{name:"",level_idx:0,start_date:FC.today(),study_days:[1,2,3,4,5],sheets_per_day:3,sticker_themes:["bandeiras"]};
  var lv=s?"":'<option value="" selected>Início do ano escolhido (recomendado)</option>',lastG=null;
  FC.LEVELS.forEach(function(l,i){
    if(l.group!==lastG){if(lastG!==null)lv+="</optgroup>";lv+='<optgroup label="'+esc(l.group)+'">';lastG=l.group}
    lv+='<option value="'+i+'"'+(s&&i===v.level_idx?" selected":"")+'>'+l.id+" · "+esc(l.name)+'</option>';
  });
  lv+="</optgroup>";
  var fr=(v.free_days||(s?[]:[0,6])).filter(function(d){return v.study_days.indexOf(d)<0});
  var days=FC.DOW.map(function(d,i){return '<label class="chk"><input type="checkbox" name="days" value="'+i+'"'+(v.study_days.indexOf(i)>=0?" checked":"")+'><span>'+d+'</span></label>'}).join("");
  var free=FC.DOW.map(function(d,i){return '<label class="chk"><input type="checkbox" name="free" value="'+i+'"'+(fr.indexOf(i)>=0?" checked":"")+'><span>'+d+'</span></label>'}).join("");
  var chosen=v.sticker_themes||[v.sticker_theme||"dinossauros"];
  var anoNow=s?FC.anoAluno(s,FC.today(),PUB)||s.ano_escolar:null,ao='<option value=""'+(anoNow?"":" selected")+' disabled>Escolha o ano</option>',anosOk=FC.anosComGrade();
  for(var a=1;a<=9;a++)if(anosOk.indexOf(a)>=0||anoNow===a)ao+='<option value="'+a+'"'+(anoNow===a?" selected":"")+'>'+a+'º ano</option>';
  var pad=(PUB&&PUB.teto_anos_padrao!=null)?PUB.teto_anos_padrao:1,tt=v.teto_anos==null?"":String(v.teto_anos);
  var to='<option value=""'+(tt===""?" selected":"")+'>Padrão: até '+pad+' ano'+(pad===1?"":"s")+' à frente</option>';
  [[0,"Só o conteúdo do ano dele"],[1,"Até 1 ano à frente"],[2,"Até 2 anos à frente"],[3,"Até 3 anos à frente"],[99,"Sem limite"]].forEach(function(o){
    to+='<option value="'+o[0]+'"'+(tt===String(o[0])?" selected":"")+'>'+o[1]+'</option>'});
  var per="";for(var i=MIN_SHEETS;i<=10;i++)per+='<option value="'+i+'"'+(i===v.sheets_per_day?" selected":"")+'>'+i+'</option>';
  var lv0=s?v.level_idx:Math.max(0,FC.primeiroNivelDoAno(anosOk[0]));
  var tetoNome=tt===""?"até "+pad+" ano"+(pad===1?"":"s")+" à frente":tt==="0"?"só o ano dele":tt==="99"?"sem limite":"até "+tt+" ano"+(tt==="1"?"":"s")+" à frente";
  /* Em seções: aluno, rotina, álbuns, nível, Turbo e dados. O que quase não muda fica fechado na seção Avançado, já com o padrão certo. */
  return '<label class="field">Nome do aluno<input id="pName" maxlength="40" value="'+esc(v.name)+'" required></label>'+
    '<label class="field">Ano escolar<select id="pAno" required>'+ao+'</select><small>'+(s?'O ano é atualizado sozinho na virada do ano, sem mexer no nível dele.':'Ele começa pelo início desse ano e avança mais rápido se for dominando o conteúdo. O ano é atualizado sozinho na virada do ano.')+'</small></label>'+
    '<h3 class="pf-sec">Rotina de estudo</h3>'+
    '<p class="resumo" id="pResumo">'+resumoHtml(lv0,v.sheets_per_day,v.study_days,fr)+'</p>'+
    '<h3 class="pf-sec">Álbuns de figurinhas</h3>'+
    '<fieldset class="field" id="pThemes"><legend class="sr">Álbuns liberados para a criança</legend>'+
      '<div class="alb-pick"><div class="alb-sum" id="pThemeSum"></div>'+
      '<button type="button" class="btn ghost small" id="thOpen">Ver álbuns</button></div>'+
      '<small id="pThemeHint"></small>'+(PF_FREE?'<small class="plan-note">No plano Grátis a criança tem '+albunsTxt()+'. Com o VIP, todos os álbuns.</small>':'')+
      '<div id="thStore" hidden>'+FC.THEMES.map(function(t){return '<input type="checkbox" name="themes" value="'+t.id+'"'+(chosen.indexOf(t.id)>=0?" checked":"")+'>'}).join("")+'</div></fieldset>'+

    '<div id="pAvancado" hidden><div class="adv-body">'+
    '<div class="adv-sec" id="pAdv"><h4>Dias de estudo, dias livres e folhas por dia</h4><div class="adv-body">'+
      '<div class="two"><label class="field">Folhas por dia<select id="pPer">'+per+'</select><small>Mínimo: '+MIN_SHEETS+' folhas por dia.'+(PF_FREE?' No plano Grátis valem '+planLim("folhas_gratis",2)+' por dia; o programa completo volta com o VIP.':'')+'</small></label>'+
      '<label class="field">Começa a estudar em<input id="pStart" type="date" value="'+v.start_date+'" required></label></div>'+
      '<small id="pTime">'+studyTimeText(lv0,v.sheets_per_day)+'</small>'+
      '<fieldset class="field"><legend>Dias de estudo</legend><div class="chks">'+days+'</div><small id="pDaysHint">Têm a cota de folhas e contam para os dias seguidos. Mínimo: '+MIN_DAYS+' dias por semana.</small></fieldset>'+
      '<fieldset class="field"><legend>Dias livres</legend><div class="chks">'+free+'</div><small>Nesses dias a criança pode jogar, com a mesma cota, mas não precisa: faltar não zera os dias seguidos. Carimbo e figurinhas valem normalmente.</small></fieldset>'+
    '</div></div>'+
    '<div class="adv-sec" id="pNivel"><h4>'+(s?'Nível '+esc(FC.lv(v.level_idx))+' · pode avançar '+esc(tetoNome):'Nível inicial e limite de avanço')+'</h4><div class="adv-body">'+
      '<label class="field">Nível em que ele está<select id="pLevel">'+lv+'</select><small>'+(s?'Só mude para corrigir o ponto em que ele está. Ao mudar, os carimbos do nível voltam a zero.':'Deixe em "Início do ano" na maioria dos casos. Só escolha outro nível se souber que ele já domina o conteúdo anterior.')+'</small></label>'+
      '<label class="field">Quanto ele pode avançar<select id="pTeto">'+to+'</select><small>Limite de conteúdo à frente do ano escolar. Só vale se o ano for informado.</small></label>'+
      rulesBox()+
    '</div></div>'+
    (s&&PF_FREE?'':turboFields(s))+    '</div></div>'+
    '<h3 class="pf-sec">Dados de estudo</h3>'+
    (s?'<fieldset class="field consent" id="pConsentBox"><legend class="sr">Dados de estudo</legend>'+
      '<label class="consent-chk"><input type="checkbox" id="pConsent"'+(s.consent_at?" checked":"")+'><span>Guardar os dados de estudo deste aluno (tempo e acertos em cada conta, folhas feitas e uso do aplicativo) para melhorar o sistema.</span></label>'+
      '<small>Os dados ficam sem o nome do aluno e só o administrador do sistema os vê.'+(s.consent_at?' Autorizado em '+esc(new Date(s.consent_at).toLocaleDateString("pt-BR"))+'.':'')+' A autorização geral fica em Meu perfil.</small></fieldset>':
      '<p class="small-t muted">Este aluno segue a sua autorização geral dos dados de estudo'+(U.profile&&U.profile.data_consent===true?' (autorizado)':U.profile&&U.profile.data_consent===false?' (não autorizado)':'')+'. Para mudar, abra Meu perfil.</p>');
}
function rulesBox(){
  var P=PUB||{},n=P.normal_acertos||80,need=P.stamps_needed||5,sj=P.salto_por_semana!=null?P.salto_por_semana:2;
  return '<div class="rule-box"><b>Como o aluno avança</b><ul>'+
    '<li>Cada dia em que ele acerta <b>'+n+'% ou mais</b> das contas de primeira, com tempo médio por folha dentro da meta do nível, vale <b>1 carimbo</b>. O carimbo sai ao fechar a última folha do dia.</li>'+
    '<li>Com <b>'+need+' carimbos</b> ele sobe de nível.</li>'+
    '<li><b>Dia de ouro:</b> '+(P.ouro_acertos||95)+'% ou mais de acertos de primeira e tempo médio até '+(P.ouro_tempo||80)+'% da meta valem <b>'+(P.ouro_carimbos||2)+' carimbos</b>.</li>'+
    (sj>0?'<li><b>Dia de salto:</b> no 1º dia de um nível, '+(P.salto_acertos||98)+'% ou mais e tempo médio até '+(P.salto_tempo||60)+'% da meta fazem ele <b>subir direto</b> (no máximo '+sj+' por semana). Se for mal no nível novo, o app oferece a ele voltar e treinar mais; ele decide.</li>':'')+
    '<li>O aluno só avança até o <b>limite de anos à frente</b> definido acima. Ao chegar nele, continua praticando e você pode liberar mais.</li>'+
    '<li>As contas que ele erra voltam nas próximas folhas, até 4 por folha, e continuam voltando no nível seguinte até ele acertar 2 vezes seguidas.</li>'+
    '<li>Cada <b>carimbo</b> vale <b>1 figurinha</b>.</li>'+
    '<li>Fechar <b>todas as folhas do dia</b>, com ou sem carimbo, vale mais <b>1 figurinha</b> (perseverança). A cota precisa fechar no mesmo dia.</li>'+
    '<li>Dias de estudo seguidos com a cota fechada dão figurinhas extras <b>a cada 5 dias</b> (5 figurinhas) e <b>a cada mês completo, 30 dias</b> (10 figurinhas). Faltar a um dia de estudo zera a sequência.</li></ul></div>';
}
/* Resumo dos álbuns liberados na tela do programa (a escolha fica na tela "Ver álbuns", para não poluir o formulário). */
function themeSummary(){
  var on=$$('#thStore input[name="themes"]:checked').map(function(c){return c.value}),box=$("#pThemeSum"),h=$("#pThemeHint");
  if(!box)return;
  box.innerHTML=on.length?'<div class="alb-thumbs">'+on.slice(0,6).map(function(id){return FC.themeCapa(id)}).join("")+(on.length>6?'<span class="muted">+'+(on.length-6)+'</span>':"")+'</div>'+
      '<p class="small-t"><b>'+on.length+(on.length>1?" álbuns liberados":" álbum liberado")+'</b>: '+on.map(function(id){return esc(FC.theme(id).name)}).join(", ")+'.</p>':'<p class="small-t bad">Nenhum álbum liberado.</p>';
  var over=PF_FREE&&on.length>planLim("albuns_gratis",1)&&on.length>PF_ORIG;
  if(h&&over){h.textContent="No plano Grátis a criança tem "+albunsTxt()+": deixe só "+(planLim("albuns_gratis",1)===1?"um marcado":"esses marcados")+".";h.className="bad";return}
  if(h){h.textContent=on.length===0?"Marque pelo menos 1 álbum.":on.length>deskLimit()?"A criança escolhe "+deskLimit()+" para começar na mesa; os outros esperam na gaveta.":"";h.className=on.length===0?"bad":""}
}
/* Detalhes do álbum: descrição, o que aparece nas cartas e uma amostra fixa de cartas comuns. Nunca mostra o álbum inteiro nem as raras. */
function albumDetail(id){
  var th=FC.theme(id),cells=FC.sampleSlots(th.id).map(function(sl){return FC.stickerHtml(th.id,sl)}).join("");
  FC.overlay('<h2>'+esc(th.name)+'</h2><div class="album-head">'+FC.themeCapa(th.id)+'<p class="grow">'+esc(th.desc)+'</p></div>'+
    '<h3 class="gap">O que aparece em cada carta</h3><ul class="plain">'+FC.cardFields(th.id).map(function(f){return '<li>'+esc(f)+'</li>'}).join("")+'</ul>'+
    '<h3 class="gap">Algumas cartas de exemplo</h3><div class="album sample">'+cells+'</div>'+
    '<p class="muted small-t gap">O álbum tem '+FC.ALBUM_SIZE+' figurinhas. Estas são só uma amostra: a criança descobre as outras, inclusive as raras, ao ganhar as figurinhas.</p>',{wide:true});
}
/* Tela "Ver álbuns": grade de capas para marcar os álbuns liberados (quantos quiser, pelo menos 1). Só vale ao tocar em Pronto. */
function openAlbums(){
  var cur=$$('#thStore input[name="themes"]:checked').map(function(c){return c.value});
  var ov=FC.overlay('<h2>Álbuns da criança</h2><p class="muted small-t">Marque os álbuns que a criança poderá conquistar, quantos quiser (pelo menos 1). Ela escolhe qual fica na mesa (só um por vez) e os outros esperam na gaveta. Toque em Detalhes para entender cada álbum.</p>'+
    (FC.THEMES.length>THEME_SEARCH_FROM?'<div class="theme-filter"><input type="search" id="thQ" placeholder="Buscar álbum" aria-label="Buscar álbum"><select id="thCat" aria-label="Categoria"><option value="">Todas as categorias</option>'+
      FC.THEMES.map(function(t){return FC.catOf(t.id)}).filter(function(c,i,a){return a.indexOf(c)===i}).map(function(c){return '<option>'+esc(c)+'</option>'}).join("")+'</select></div>':"")+
    '<div class="album-grid" id="thGrid">'+FC.THEMES.map(function(t){
      return '<div class="alb-opt" data-name="'+esc(t.name.toLowerCase())+'" data-cat="'+esc(FC.catOf(t.id))+'"><input type="checkbox" class="thx" value="'+t.id+'" id="thx_'+t.id+'"'+(cur.indexOf(t.id)>=0?" checked":"")+'>'+
        '<label class="alb-capa" for="thx_'+t.id+'">'+FC.themeCapa(t.id)+'<span class="alb-check" aria-hidden="true">✓</span></label>'+
        '<label class="alb-name" for="thx_'+t.id+'">'+esc(t.name)+'</label><button type="button" class="btn ghost small" data-view="'+t.id+'">Detalhes</button></div>'}).join("")+'</div>'+
    '<div class="alb-tools"><button type="button" class="btn ghost small" id="thAll">Marcar todos</button><button type="button" class="btn ghost small" id="thNone">Desmarcar todos</button></div>'+
    '<p class="small-t" id="thxHint"></p><div class="actions"><button type="button" class="btn" id="thDone">Pronto</button></div>',{wide:true,button:"Cancelar"});
  var el=ov.el;
  function marked(){return $$("input.thx:checked",el)}
  function hint(){var n=marked().length,h=$("#thxHint",el);h.textContent=n===0?"Marque pelo menos 1 álbum.":n+(n>1?" álbuns marcados.":" álbum marcado.");h.className="small-t"+(n===0?" bad":"")}
  $$("input.thx",el).forEach(function(c){c.addEventListener("change",hint)});
  function shown(){return $$("#thGrid .alb-opt",el).filter(function(o){return !o.hidden})}
  function setAll(on){shown().forEach(function(o){o.querySelector("input").checked=on});hint()}
  $("#thAll",el).onclick=function(){setAll(true)};$("#thNone",el).onclick=function(){setAll(false)};
  function filt(){
    var s=($("#thQ",el)?$("#thQ",el).value:"").trim().toLowerCase(),c=$("#thCat",el)?$("#thCat",el).value:"";
    $$("#thGrid .alb-opt",el).forEach(function(o){o.hidden=!!((s&&o.getAttribute("data-name").indexOf(s)<0)||(c&&o.getAttribute("data-cat")!==c))});
  }
  if($("#thQ",el)){$("#thQ",el).oninput=filt;$("#thCat",el).onchange=filt}
  $$("[data-view]",el).forEach(function(b){b.onclick=function(){albumDetail(b.getAttribute("data-view"))}});
  $("#thDone",el).onclick=function(){
    var ids=marked().map(function(c){return c.value});
    if(!ids.length){hint();return}
    $$('#thStore input[name="themes"]').forEach(function(c){c.checked=ids.indexOf(c.value)>=0});
    themeSummary();ov.close();
    var st=$("#thStore");if(st)st.dispatchEvent(new Event("change",{bubbles:true}));   // conta como alteração do formulário
  };
  hint();
}
/* "Avançado": os campos ficam escondidos no formulário e abrem numa janela própria. O bloco é movido (não copiado) para a janela
   e volta ao formulário ao fechar, então os valores e as leituras por id continuam valendo. */
function advButton(){return '<button type="button" class="btn ghost small" id="pAdvBtn">Avançado</button>'}
function openAdvanced(toDays){
  var box=$("#pAvancado");if(!box||box.dataset.open)return;
  var home=box.parentNode,next=box.nextSibling,changed=false;
  var ov=FC.overlay('<h2>Avançado</h2><div id="advHost"></div>',{wide:true,button:"Fechar",onClose:function(){
    box.hidden=true;delete box.dataset.open;home.insertBefore(box,next);
    var f=$("#edForm");if(changed&&f)f.dispatchEvent(new Event("change",{bubbles:true}));   // marca "alterações não salvas" na edição
    refreshProgramInfo();
  }});
  box.hidden=false;box.dataset.open="1";$("#advHost",ov.el).appendChild(box);
  ov.el.addEventListener("input",function(){changed=true});ov.el.addEventListener("change",function(){changed=true});
  if(toDays){var d=$("#pAdv");if(d)d.scrollIntoView({block:"start"})}
}
function bindProgram(){
  themeSummary();
  var ab=$("#pAdvBtn");if(ab)ab.onclick=function(){openAdvanced()};
  if($("#thOpen"))$("#thOpen").onclick=openAlbums;
  function upd(){
    var n=$$('input[name="days"]:checked').length;
    $("#pDaysHint").textContent=n<MIN_DAYS?"Marque pelo menos "+MIN_DAYS+" dias de estudo por semana.":"Têm a cota de folhas e contam para os dias seguidos. Mínimo: "+MIN_DAYS+" dias por semana.";
    $("#pDaysHint").className=n<MIN_DAYS?"bad":"";
  }
  $$('input[name="days"]').forEach(function(c){c.onchange=upd});
  upd();refreshProgramInfo();
}
function readProgram(){
  var days=$$('input[name="days"]:checked').map(function(c){return Number(c.value)}),name=$("#pName").value.trim();
  if(!name)return{error:"Digite o nome do aluno."};
  if(days.length<MIN_DAYS)return{error:"Marque pelo menos "+MIN_DAYS+" dias de estudo por semana."};
  if(Number($("#pPer").value)<MIN_SHEETS)return{error:"O mínimo é de "+MIN_SHEETS+" folhas por dia."};
  if(!$("#pStart").value)return{error:"Informe a data de início."};
  var themes=$$('input[name="themes"]:checked').map(function(c){return c.value});
  if(!themes.length)return{error:"Marque pelo menos um álbum de figurinhas."};
  if(PF_FREE&&themes.length>planLim("albuns_gratis",1)&&themes.length>PF_ORIG)return{error:"No plano Grátis a criança tem "+albunsTxt()+". Com o VIP, todos os álbuns ficam liberados."};
  var consent=$("#pConsent")?$("#pConsent").checked:undefined;   // só existe na edição: no cadastro vale a autorização do perfil
  var anoV=$("#pAno").value,tetoV=$("#pTeto").value;
  if(anoV==="")return{error:"Escolha o ano escolar."};
  var lvl=chosenLevel();
  if(lvl<0)return{error:"A grade ainda não tem o "+anoV+"º ano. Escolha outro ano."};
  return{v:{name:name,level_idx:lvl,start_date:$("#pStart").value,study_days:days,free_days:checkedVals("free").filter(function(d){return days.indexOf(d)<0}),
    sheets_per_day:Number($("#pPer").value),sticker_themes:themes,sticker_theme:themes[0],
    ano_escolar:anoV===""?null:Number(anoV),teto_anos:tetoV===""?null:Number(tetoV),consent:consent},turbo:readTurbo()};
}

async function showForm(){
  if(emailPendente()){await dash();bloqueioEmail();return}   // entrou direto por #/novo sem confirmar o e-mail
  await ensurePub();
  FC.render(topbar("Novo aluno")+'<div class="panel"><form id="stForm" class="form" novalidate><div class="split"><h1>Cadastrar aluno</h1>'+advButton()+'</div>'+programFields(null)+
    '<p class="msg bad" id="fMsg" role="alert"></p><div class="actions"><button class="btn" type="submit" id="fBtn">Cadastrar e gerar link</button><button class="btn ghost" type="button" id="fBack">Voltar</button></div></form></div>');
  FC.nav.at("/novo");
  bindTop();bindProgram();$("#fBack").onclick=function(){if(!FC.nav.up("/"))dash()};
  $("#stForm").onsubmit=async function(e){
    e.preventDefault();var r=readProgram();
    if(r.error){$("#fMsg").textContent=r.error;return}
    $("#fBtn").disabled=true;
    var res=await sb.rpc("create_student",{p_name:r.v.name,p_level:r.v.level_idx,p_start:r.v.start_date,p_days:r.v.study_days,
      p_per_day:r.v.sheets_per_day,p_close:0,p_goal:0,p_reward:"",p_repeat:"reforco",p_stamps:5,p_theme:r.v.sticker_theme,p_themes:r.v.sticker_themes,p_ano:r.v.ano_escolar,p_teto:r.v.teto_anos,p_free:r.v.free_days});
    if(res.error){$("#fBtn").disabled=false;$("#fMsg").textContent=FC.err(res.error);return}
    if(r.turbo&&!(await saveTurbo(res.data.id,r.turbo)))FC.toast("Aluno cadastrado, mas não deu para salvar a opção da Turbo. Ajuste na aba Programa.",true);
    created(r.v.name,res.data.link_code,res.data.id);
  };
}
/* QR Code do link do aluno: o aluno aponta a câmera do celular e abre a página dele. */
/* Desenha o QR Code (SVG) numa imagem PNG de fundo branco, para compartilhar como figura. */
function qrPng(svg){
  return new Promise(function(res){
    try{
      var img=new Image(),u=URL.createObjectURL(new Blob([svg],{type:"image/svg+xml"}));
      img.onload=function(){
        var c=document.createElement("canvas");c.width=c.height=720;var x=c.getContext("2d");
        x.fillStyle="#fff";x.fillRect(0,0,720,720);x.drawImage(img,0,0,720,720);URL.revokeObjectURL(u);
        try{c.toBlob(function(b){res(b)},"image/png")}catch(e){res(null)}
      };
      img.onerror=function(){res(null)};img.src=u;
    }catch(e){res(null)}
  });
}
function qrSvg(name,link){
  try{var qr=qrcode(0,"M");qr.addData(link);qr.make();return qr.createSvgTag({cellSize:6,margin:4,alt:"QR Code do link de "+name,title:"QR Code"})}
  catch(e){return ""}
}
function showQr(name,link){
  FC.onboarding.mark(U.user&&U.user.id,"shared");
  var svg=qrSvg(name,link);
  FC.overlay('<h2>QR Code de '+esc(name)+'</h2>'+(svg?'<div class="qr-box">'+svg+'</div>':'<p class="msg bad">Não deu para gerar o QR Code. Use o link.</p>')+
    '<p class="muted small-t">O aluno aponta a câmera do celular para o QR Code e abre a página dele (depois digita o PIN). Quem tiver este QR Code chega à página do aluno, então mostre só a quem deve usar.</p>'+
    '<div class="linkrow"><input id="qrLnk" readonly value="'+esc(link)+'" aria-label="Link do aluno"><button class="btn small" id="qrCp">Copiar link</button></div>',{button:"Fechar"});
  $("#qrCp").onclick=function(){FC.copy(link,$("#qrLnk"))};
}
/* Compartilhar o link do aluno pelo celular (WhatsApp, e-mail, redes sociais...): manda a figura do QR Code junto, quando o aparelho aceita arquivos. Sem compartilhamento nativo, copia o link. */
async function shareStudent(name,link){
  FC.onboarding.mark(U.user&&U.user.id,"shared");
  var text="Link da Folhinha VIP de "+name+": "+link;
  if(!navigator.share){FC.copy(link);return}
  var data={title:"Folhinha VIP: "+name,text:text},svg=qrSvg(name,link);
  if(svg){
    var b=await qrPng(svg),file=null;
    if(b)try{file=new File([b],"qrcode-"+name.replace(/[^A-Za-z0-9]+/g,"-")+".png",{type:"image/png"})}catch(e){}
    if(file&&navigator.canShare&&navigator.canShare({files:[file]}))data.files=[file];
  }
  try{await navigator.share(data)}
  catch(e){if(e&&e.name==="AbortError")return;   // a pessoa fechou a janela de compartilhar
    try{await navigator.share({title:data.title,text:text})}catch(x){if(!x||x.name!=="AbortError")FC.copy(link)}}
}
function openStudent(id){FC.tabState.pai="resumo";try{sessionStorage.setItem("fc_tab_pai","resumo")}catch(e){}detail(id)}
function linkFor(code){return location.origin+location.pathname+"?aluno="+FC.fmtCode(code)}
function created(name,code,id){
  var link=linkFor(code);
  FC.render(topbar("Aluno cadastrado")+'<div class="panel"><h1>'+esc(name)+' foi cadastrado</h1>'+
    '<p>Envie este link para o aluno. Ele abre no aparelho dele e cria um PIN de 4 números no primeiro acesso. Depois o aparelho continua conectado.</p>'+
    '<div class="linkrow"><input id="lnk" readonly value="'+esc(link)+'" aria-label="Link do aluno"><button class="btn" id="cp">Copiar link</button></div>'+
    '<p class="muted small-t">Guarde o link: é a porta de entrada do aluno. Se o link vazar, gere outro na página do aluno.</p>'+
    '<div class="actions"><button class="btn" id="go">Abrir página do aluno</button><button class="btn ghost" id="all">Ver todos os alunos</button></div></div>');
  bindTop();$("#cp").onclick=function(){FC.onboarding.mark(U.user&&U.user.id,"shared");FC.copy(link,$("#lnk"))};
  FC.nav.at("/cadastrado",true);   // troca a entrada do formulário: voltar não reabre o formulário já enviado
  $("#go").onclick=function(){openStudent(id)};$("#all").onclick=function(){if(!FC.nav.up("/"))dash()};
}

/* ---------- página do aluno ---------- */
async function detail(id,day){
  FC.render('<p class="loading">Carregando…</p>');
  var s,sheets,guards,profs,weak,awards,moves=[],stampBy={};
  try{
    var res=await Promise.all([
      q(sb.from("students").select("*").eq("id",id).single()),
      q(sb.from("sheets").select("id,study_day,level_idx,first_ok,total,secs,corrections,stamp,advanced,finished_at").eq("student_id",id).eq("status","done").order("finished_at",{ascending:false}).limit(300)),
      q(sb.from("guardians").select("user_id,role").eq("student_id",id)),
      q(sb.from("weak_items").select("pre,post,ans,misses,level_idx,extra").eq("student_id",id).order("misses",{ascending:false}).limit(12)),
      q(sb.from("awards").select("kind,theme,slot,source,period_end").eq("student_id",id).order("period_end"))]);
    s=res[0];sheets=res[1];guards=res[2];weak=res[3];awards=res[4];
    await Promise.all([ensurePub(),loadPlan()]);
    var mv=await sb.from("level_moves").select("day,from_idx,to_idx,kind").eq("student_id",id).order("at",{ascending:false}).limit(8);
    if(!mv.error)moves=mv.data||[];
    var ds=await sb.from("day_stamps").select("*").eq("student_id",id).order("study_day",{ascending:false}).limit(400);   // motivo do carimbo de cada dia
    if(!ds.error)(ds.data||[]).forEach(function(r){stampBy[r.study_day]=r});
    profs=await q(sb.from("profiles").select("id,name,role").in("id",guards.map(function(g){return g.user_id})));
  }catch(e){return errScreen(e,function(){detail(id)})}
  var turbo=await turboLoad(id);s._turbo=turbo&&turbo.cfg;   // a Turbo nunca impede o painel de abrir
  var iAmOwner=guards.some(function(g){return g.user_id===U.user.id&&g.role==="owner"});
  /* Administrador vendo o aluno de outra família (link "Ver como responsável" no /adm): só leitura. O banco só entrega o aluno a quem é responsável ou admin,
     então quem aparece aqui sem ser responsável é o admin. Sem Programa, Acesso, Amigos nem botão que altere algo. */
  var viewAs=!guards.some(function(g){return g.user_id===U.user.id});
  if(viewAs)U.admin=true;
  var link=linkFor(s.link_code),today=FC.today(),L=FC.LEVELS[s.level_idx];
  var sk=FC.streakNow(s,today);
  var themeIds=s.sticker_themes&&s.sticker_themes.length?s.sticker_themes:[s.sticker_theme];
  var packsWaiting=awards.filter(function(a){return a.kind==="pacote"}).length;
  /* Os pais veem só a capa de cada álbum liberado e as figurinhas que a criança já conquistou: nunca as que ainda faltam
     (a criança pode pegar o celular do adulto e descobrir figurinhas antes de ganhar). */
  var doneNotice=s.albums_done_at&&!viewAs?'<div class="panel offer"><b>'+esc(s.name)+' completou todos os álbuns!</b><p class="small-t">Ele não vai mais receber figurinhas, porque todos os álbuns liberados estão completos. Quer liberar outro álbum?</p><div class="actions"><button class="btn small" data-more="1">Liberar mais álbuns</button></div></div>':"";
  /* Capas com "3 de 52"; tocar na capa abre o álbum (capa pequena + só as figurinhas já conquistadas).
     Sem as abas Mesa e Gaveta da criança: os pais veem todos os álbuns numa lista só, separados por onde estão só quando há mais de um lugar. */
  var gotBy={};
  themeIds.forEach(function(id){var seen={};gotBy[id]=awards.filter(function(a){if(a.kind!=="figurinha"||a.theme!==id||seen[a.slot])return false;seen[a.slot]=1;return true}).map(function(a){return{slot:a.slot,end:a.period_end}})});
  /* Repetidas: cada linha de awards com kind figurinha é uma cópia; cópia além da primeira de uma figurinha é repetida (as que a criança troca já mudaram de dono). */
  var dupBy={},dupTot=0;
  (function(){
    var c={};awards.forEach(function(a){if(a.kind==="figurinha"&&themeIds.indexOf(a.theme)>=0){var k=a.theme+"|"+a.slot;c[k]=(c[k]||0)+1}});
    Object.keys(c).forEach(function(k){if(c[k]>1){var p=k.split("|");(dupBy[p[0]]=dupBy[p[0]]||[]).push({slot:Number(p[1]),spare:c[k]-1});dupTot+=c[k]-1}});
    Object.keys(dupBy).forEach(function(t){dupBy[t].sort(function(a,b){return a.slot-b.slot})});
  })();
  function dupN(id){return (dupBy[id]||[]).reduce(function(n,x){return n+x.spare},0)}
  var fullIds=themeIds.filter(function(id){return gotBy[id].length>=FC.ALBUM_SIZE});
  var deskIds=(s.desk_themes&&s.desk_themes.length?s.desk_themes:themeIds.slice(0,2)).filter(function(id){return themeIds.indexOf(id)>=0&&fullIds.indexOf(id)<0});
  var drawerIds=themeIds.filter(function(id){return deskIds.indexOf(id)<0&&fullIds.indexOf(id)<0});
  var figs=themeIds.reduce(function(n,id){return n+gotBy[id].length},0),albFree=studentFree(s);
  var AL={open:null,dup:false};
  function cap(id){return '<button type="button" class="cover-card" data-aopen="'+id+'" aria-label="'+esc(FC.theme(id).name)+', '+gotBy[id].length+' de '+FC.ALBUM_SIZE+'">'+FC.themeCapa(id)+'<span class="cover-badge num">'+gotBy[id].length+' de '+FC.ALBUM_SIZE+'</span></button>'}
  function grid(list){return '<div class="cover-grid">'+list.map(cap).join("")+'</div>'}
  function albPaneHtml(){
    if(AL.open&&AL.dup){   // as repetidas de um álbum, cada figurinha com o número de cópias a mais
      var rid=AL.open,rn=dupN(rid);
      return '<div class="pagehead"><button type="button" class="link crumb" data-aback>'+FC.icon("back")+'Todos os álbuns</button></div>'+
        '<div class="album-head gap"><div class="album-mini">'+FC.themeCapa(rid)+'</div><div class="album-info"><h2>'+esc(FC.theme(rid).name)+'</h2>'+
        '<div class="split"><span class="muted small-t">Repetidas neste álbum</span><b class="num">'+rn+'</b></div>'+
        '<p class="muted small-t">São as cópias que '+esc(s.name)+' tem além da primeira de cada figurinha. Ele pode trocá-las com os amigos (plano VIP).</p></div></div>'+
        '<div class="album gap">'+(dupBy[rid]||[]).map(function(x){return FC.stickerHtml(rid,x.slot,{noflip:true,badge:x.spare})}).join("")+'</div>';
    }
    if(AL.open){
      var id=AL.open,th=FC.theme(id),got=gotBy[id];
      return '<div class="pagehead"><button type="button" class="link crumb" data-aback>'+FC.icon("back")+'Todos os álbuns</button></div>'+
        '<div class="album-head gap"><div class="album-mini">'+FC.themeCapa(id)+'</div><div class="album-info">'+
        '<h2>'+esc(th.name)+'</h2><div class="split"><span class="muted small-t">Figurinhas conquistadas</span><b class="num">'+got.length+' de '+FC.ALBUM_SIZE+(got.length>=FC.ALBUM_SIZE?' ✔':'')+'</b></div>'+
        '<div class="bar"><i style="width:'+Math.round(got.length/FC.ALBUM_SIZE*100)+'%"></i></div>'+
        '<p class="muted small-t">'+esc(th.desc)+'</p></div></div>'+
        (got.length?'<p class="muted small-t gap">Aqui aparecem só as figurinhas que a criança já conquistou. Toque em uma figurinha para ver o verso.</p><div class="gap">'+FC.albumHtml(id,got,{adult:true,only:true})+'</div>':'<p class="muted small-t gap">A criança ainda não conquistou nenhuma figurinha deste álbum.</p>');
    }
    var withDup=themeIds.filter(function(id){return dupN(id)>0});
    var dupHtml='<div class="eyebrow gap">Figurinhas repetidas'+(dupTot?' ('+dupTot+')':'')+'</div>'+(withDup.length?
      '<p class="muted small-t">Toque no álbum para ver quais figurinhas estão repetidas.</p><div class="cover-grid">'+withDup.map(function(id){var n=dupN(id);
        return '<button type="button" class="cover-card" data-adup="'+id+'" aria-label="'+esc(FC.theme(id).name)+', '+n+(n>1?' repetidas':' repetida')+'">'+FC.themeCapa(id)+'<span class="cover-badge num">'+n+(n>1?' repetidas':' repetida')+'</span></button>'}).join("")+'</div>':
      '<p class="muted small-t">'+esc(s.name)+' ainda não tem figurinhas repetidas. Elas aparecem aqui quando ele abre uma figurinha que já tinha.</p>');
    var grupos=[["Na mesa",deskIds],["Na gaveta",drawerIds],["Completos",fullIds]].filter(function(g){return g[1].length});
    var lista=grupos.length>1?grupos.map(function(g){return '<div class="eyebrow gap">'+g[0]+' ('+g[1].length+')</div>'+grid(g[1])}).join(""):grid(themeIds);
    return '<div class="split"><div class="eyebrow">Álbuns'+(themeIds.length>1?' ('+themeIds.length+')':'')+'</div>'+
      (albFree||viewAs?'':'<button type="button" class="link small-t" data-more="1">Escolher álbuns</button>')+'</div>'+
      '<p class="small-t alb-sum"><b>'+figs+'</b> figurinha'+(figs===1?'':'s')+' conquistada'+(figs===1?'':'s')+
      (dupTot?' · <b>'+dupTot+'</b> repetida'+(dupTot===1?'':'s'):'')+(packsWaiting?' <span class="tag warn">'+packsWaiting+' figurinha'+(packsWaiting>1?'s':'')+' para abrir</span>':'')+'</p>'+
      lista+dupHtml+(drawerIds.length?'<p class="muted small-t gap">A mesa tem os álbuns que a criança está colando agora; a gaveta guarda os outros. Ela mesma escolhe o que fica na mesa.</p>':'');
  }
  var rewardPanel=doneNotice+'<div class="panel"><div id="albPane">'+albPaneHtml()+'</div></div>';

  /* figurinhas ganhas, por origem (cada uma ainda fechada ou já aberta) */
  var by={carimbo:0,perseveranca:0,marco:0,turbo:0,boas_vindas:0},byTot=0;   // "troca" é figurinha recebida de um amigo, não ganha por mérito
  awards.forEach(function(a){if(a.source&&by[a.source]!=null){by[a.source]++;byTot++}});
  var ORIGEM=[["carimbo","pelo carimbo do dia"],["perseveranca","por fechar todas as folhas do dia"],["marco","pelos marcos de dias seguidos"],["turbo","pela Trilha Turbo"],["boas_vindas","de boas-vindas"]];
  var packsHtml='<div class="panel"><div class="split"><div class="eyebrow">Figurinhas ganhas</div><b class="num">'+byTot+'</b></div>'+
    (byTot?'<ul class="plain gap packs-by">'+ORIGEM.filter(function(o){return by[o[0]]}).map(function(o){return '<li><b class="num">'+by[o[0]]+'</b> '+o[1]+'</li>'}).join("")+'</ul>':'<p class="muted small-t gap">Ele ainda não ganhou nenhuma figurinha.</p>')+
    '<p class="muted small-t gap">Cada figurinha ganha fica esperando até a criança abrir.</p></div>';

  /* ---------- Histórico: um cartão por dia; tocar abre a página do dia, com as folhas, as contas erradas e a Turbo ---------- */
  var byDay={},moveBy={},oldest=sheets.length>=300?sheets[sheets.length-1].study_day:s.start_date;   // antes disso as folhas não foram baixadas
  sheets.forEach(function(x){
    var d=byDay[x.study_day]||(byDay[x.study_day]={sheets:[],ok:0,tot:0,secs:0,stamp:false,adv:false});
    d.sheets.unshift(x);d.ok+=x.first_ok;d.tot+=x.total;d.secs+=Number(x.secs)||0;if(x.stamp)d.stamp=true;if(x.advanced)d.adv=true;
  });
  moves.forEach(function(m){(moveBy[m.day]=moveBy[m.day]||[]).push(m)});
  var H=U.hist={id:id,day:day||null,span:30,tlog:null,cache:{},render:renderHist};
  function pl(n,um,varios){return n+" "+(n===1?um:varios)}
  function dayTags(d){
    var x=byDay[d],t=H.tlog&&H.tlog[d],mv=moveBy[d]||[],h="";
    if(mv.length)h+=mv.map(function(m){var b=FC.LEVELS[m.to_idx];return '<span class="tag '+(m.kind==="voltou"?"warn":"ok")+'">'+(m.kind==="salto"?"pulou para o nível ":m.kind==="voltou"?"voltou para o nível ":"subiu para o nível ")+esc(b?b.id:"?")+'</span>'}).join("");
    else if(x&&x.adv)h+='<span class="tag ok">subiu de nível</span>';
    if(x&&d<today&&s.study_days.indexOf(FC.dow(d))>=0&&x.sheets.length<quotaOf(s))h+='<span class="tag warn">'+(quotaOf(s)-x.sheets.length===1?"faltou 1 folha":"faltaram "+(quotaOf(s)-x.sheets.length)+" folhas")+'</span>';
    if(t)h+='<span class="tag">Turbo: '+t.ok+' de '+t.rows.length+'</span>';
    return h;
  }
  /* Carimbo do dia: a bola carimbada (ganhou) ou só o lugar tracejado (não ganhou). */
  function dayWon(d){var r=stampBy[d],x=byDay[d];return r?!!r.stamp:!!(x&&x.stamp)}
  function stampBall(d,sz){
    var won=dayWon(d),r=stampBy[d],x=byDay[d],mv=moveBy[d]||[];
    var ouro=won&&!!r&&r.why==="ouro";
    var up=won&&!ouro&&(mv.some(function(m){return m.kind!=="voltou"})||!!(x&&x.adv)||!!(r&&r.why==="salto"));
    return '<span class="stamp dball'+(won?" on":"")+(ouro?" gold":up?" gold lvl":"")+'" style="--sz:'+sz+'px" role="img" aria-label="'+(ouro?"Dia de ouro":up?"Subiu de nível":won?"Ganhou o carimbo do dia":"Sem carimbo neste dia")+'">'+(won?FC.icon(ouro?"star":up?"up":"check"):"")+'</span>';
  }
  /* Por que ganhou ou não ganhou o carimbo: texto montado com o que ficou gravado no banco (limites e números do próprio dia). */
  function stampWhy(d){
    var r=stampBy[d],x=byDay[d],nome=esc(s.name);
    if(!r){
      if(x&&x.stamp)return '<p>'+nome+' ganhou o carimbo deste dia.</p><p class="muted small-t">O detalhe do cálculo deste dia não ficou guardado.</p>';
      if(x)return '<p>'+nome+' não ganhou o carimbo deste dia.</p><p class="muted small-t">O detalhe do cálculo deste dia não ficou guardado.</p>';
      return '<p>'+nome+' não estudou neste dia, então não há carimbo.</p>';
    }
    var meta=FC.fmtTime(r.target),med=FC.fmtTime(Number(r.avg_secs)),nv=esc(FC.lv(r.level_idx));
    var ac=r.day_ok+' de '+r.day_total+' contas de primeira ('+r.day_pct+'%)';
    var nota=r.estimated?'<p class="muted small-t">Este dia é anterior ao registro do motivo. A explicação foi recalculada a partir das folhas feitas, com os limites de hoje.</p>':'';
    var base='<p class="muted small-t">Regra do carimbo: fechar todas as folhas do dia, acertar de primeira pelo menos <b>'+r.min_pct+'%</b> das contas e ter tempo médio por folha dentro da meta do nível (<b>'+meta+'</b> no nível '+nv+').</p>';
    if(r.stamp){
      var t=r.why==="salto"?
          '<p><b>Ganhou o carimbo, e ainda pulou de nível.</b> Foi o primeiro dia dele no nível '+nv+', e ele fechou as '+r.done+' folhas do dia acertando '+ac+' (o mínimo para pular é '+r.salto_pct+'%), com tempo médio de '+med+' por folha (o máximo para pular é '+FC.fmtTime(r.target*r.salto_tempo/100)+', '+r.salto_tempo+'% da meta).</p>'
        :r.why==="ouro"?
          '<p><b>Ganhou o carimbo, e foi dia de ouro: valeu '+r.gained+' carimbos.</b> Ele fechou as '+r.done+' folhas do dia acertando '+ac+' (para o ouro, o mínimo é '+r.ouro_pct+'%), com tempo médio de '+med+' por folha (para o ouro, o máximo é '+FC.fmtTime(r.target*r.ouro_tempo/100)+', '+r.ouro_tempo+'% da meta).</p>'
        :'<p><b>Ganhou o carimbo.</b> Ele fechou as '+r.done+' folhas do dia, acertou '+ac+' e teve tempo médio de '+med+' por folha, dentro da meta de '+meta+'.</p>';
      return t+base+nota;
    }
    if(r.why==="incompleto"){
      var falta=r.quota-r.done;
      return '<p><b>Sem carimbo neste dia.</b> '+nome+' fez '+pl(r.done,"folha","folhas")+' de '+r.quota+', então '+(falta===1?"faltou 1 folha":"faltaram "+falta+" folhas")+' para fechar o dia.</p>'+
        '<p class="muted small-t">O carimbo só é dado quando a última folha do dia é entregue, e só vale se ele também alcançar o mínimo de acertos e o tempo de cada folha. Enquanto o dia não fecha, ele não é avaliado.</p>'+base+nota;
    }
    var fa=r.why!=="tempo",ft=r.why!=="acertos";
    var lista='<ul class="plain">'+
      '<li>'+(fa?'Acertos: <b>'+r.day_pct+'%</b> de primeira ('+r.day_ok+' de '+r.day_total+'). Faltou chegar a '+r.min_pct+'%.':'Acertos: <b>'+r.day_pct+'%</b> de primeira. Esta parte estava boa (mínimo de '+r.min_pct+'%).')+'</li>'+
      '<li>'+(ft?'Tempo: média de <b>'+med+'</b> por folha. A meta do nível '+nv+' é de '+meta+'.':'Tempo: média de <b>'+med+'</b> por folha, dentro da meta de '+meta+'. Esta parte estava boa.')+'</li></ul>';
    return '<p><b>Sem carimbo neste dia.</b> '+nome+' fechou as '+r.done+' folhas, mas '+(r.why==="acertos_tempo"?"não alcançou nem os acertos nem o tempo":r.why==="acertos"?"não alcançou o mínimo de acertos":"passou do tempo")+' que o carimbo pede.</p>'+lista+
      '<p class="muted small-t">Fechar o dia, mesmo sem carimbo, vale a figurinha da perseverança. Amanhã tem outra chance, e as contas erradas voltam nas próximas folhas.</p>'+nota;
  }
  function weekOf(d){return FC.addDays(d,-((FC.dow(d)+6)%7))}
  function histList(){
    var from=FC.addDays(today,-(H.span-1)),more=from>oldest;if(!more)from=oldest;
    var st={dias:0,previstos:0,folhas:0,ok:0,tot:0,faltas:0,parciais:0},list="",wk=null,thisWk=weekOf(today);
    for(var d=today;d>=from;d=FC.addDays(d,-1)){
      var x=byDay[d],t=H.tlog&&H.tlog[d],study=d>=s.start_date&&s.study_days.indexOf(FC.dow(d))>=0,past=d<today;
      if(study&&(past||x))st.previstos++;
      if(x){st.dias++;st.folhas+=x.sheets.length;st.ok+=x.ok;st.tot+=x.tot;if(study&&past&&x.sheets.length<quotaOf(s))st.parciais++}
      else if(study&&past&&!t)st.faltas++;
      if(!x&&!t&&!(study&&past))continue;
      var w=weekOf(d);
      if(w!==wk){wk=w;list+='<div class="eyebrow hweek">'+(w===thisWk?"Esta semana":w===FC.addDays(thisWk,-7)?"Semana passada":"Semana de "+FC.dm(w))+'</div>'}
      var dia='<span class="hday-d"><b>'+FC.DOW[FC.dow(d)]+'</b><small class="num">'+FC.dm(d)+'</small></span>';
      if(!x&&!t){list+='<div class="hday off">'+dia+'<span class="hday-m"><span class="muted">Não estudou</span></span>'+stampBall(d,30)+'</div>';continue}
      var pct=x&&x.tot?Math.round(100*x.ok/x.tot):null;
      list+='<button type="button" class="hday" data-day="'+d+'" aria-label="Abrir o dia '+esc(FC.dayLabel(d))+'">'+dia+
        '<span class="hday-m"><b>'+(x?pl(x.sheets.length,"folha","folhas")+' <span class="muted small-t num hday-t"><i class="hday-dot">· </i>'+FC.fmtTime(x.secs)+'</span>':'Só a Trilha Turbo')+'</b><span class="hday-tags">'+dayTags(d)+'</span></span>'+
        (pct!=null?'<span class="hday-pct '+(pct>=80?"ok":"warn")+'"><b class="num">'+pct+'%</b><small>de primeira</small></span>':'')+stampBall(d,34)+FC.icon("back","hday-go")+'</button>';
    }
    var stats='<div class="stats fit">'+
      '<div class="panel stat"><div class="eyebrow">Dias com estudo</div><div class="v">'+st.dias+' <small>de '+st.previstos+'</small></div><small>dias previstos no programa</small></div>'+
      '<div class="panel stat"><div class="eyebrow">Folhas feitas</div><div class="v">'+st.folhas+'</div></div>'+
      '<div class="panel stat"><div class="eyebrow">Acertos de primeira</div><div class="v">'+(st.tot?Math.round(100*st.ok/st.tot)+"%":"–")+'</div></div>'+
      '<div class="panel stat"><div class="eyebrow">Faltas</div><div class="v">'+st.faltas+'</div>'+(st.parciais?'<small>e '+pl(st.parciais,"dia incompleto","dias incompletos")+'</small>':'')+'</div></div>';
    return '<div class="eyebrow">'+(more?"Últimos "+H.span+" dias":"Desde o começo")+'</div>'+stats+
      '<div class="panel hdays"><div class="split"><b>Dia a dia</b><span class="muted small-t">Toque em um dia para ver as folhas e as contas</span></div>'+
      (list||'<p class="muted gap">Nenhum dia de estudo ainda.</p>')+
      (more?'<div class="actions gap"><button type="button" class="btn ghost small" id="histMore">Mostrar dias mais antigos</button></div>':'')+'</div>';
  }
  function histDay(d){
    var x=byDay[d],t=H.tlog&&H.tlog[d],turboOn=!!FC.turbo&&TURBO_OK!==false&&!free;
    var pct=x&&x.tot?Math.round(100*x.ok/x.tot):null;
    var head='<div class="pagehead"><button type="button" class="link crumb" data-hback>'+FC.icon("back")+'Todos os dias</button></div>'+
      '<div class="pagehead"><h2 class="hd-title">'+esc(FC.dayLabel(d))+'</h2><span class="hday-tags">'+dayTags(d).replace(/<span class="tag">Turbo:[^<]*<\/span>/,"")+'</span></div>';
    if(!x&&!t)return head+'<div class="panel"><p class="muted">'+(H.tlog===null&&turboOn?"Carregando…":"Nenhum registro de estudo neste dia.")+'</p></div>';
    var won=dayWon(d);
    var sr=stampBy[d],ouro=!!(sr&&sr.stamp&&sr.why==="ouro");
    var carimbo='<div class="panel dstamp-panel">'+stampBall(d,52)+'<div class="dstamp-t"><div class="eyebrow">Carimbo do dia</div><b>'+(ouro?"Dia de ouro: ganhou "+sr.gained+" carimbos":won?"Ganhou o carimbo":"Sem carimbo neste dia")+'</b></div>'+
      '<button type="button" class="iconbtn" data-why="'+d+'" aria-label="Por que '+(won?"ganhou":"não ganhou")+' o carimbo neste dia?">'+FC.icon("help")+'</button></div>';
    var stats='<div class="stats fit">'+
      '<div class="panel stat"><div class="eyebrow">Folhas</div><div class="v">'+(x?x.sheets.length:0)+'</div></div>'+
      '<div class="panel stat"><div class="eyebrow">Acertos de primeira</div><div class="v">'+(x?x.ok+' <small>de '+x.tot+'</small>':"–")+'</div>'+(pct!=null?'<span class="tag '+(pct>=80?"ok":"warn")+'">'+pct+'%</span>':'')+'</div>'+
      '<div class="panel stat"><div class="eyebrow">Tempo nas folhas</div><div class="v">'+(x?FC.fmtTime(x.secs):"–")+'</div></div>'+
      (turboOn?'<div class="panel stat"><div class="eyebrow">Trilha Turbo</div><div class="v">'+(t?t.ok+' <small>de '+t.rows.length+'</small>':"–")+'</div><small>'+(t?"contas certas":H.tlog===null?"carregando…":"não fez neste dia")+'</small></div>':'')+'</div>';
    var folhas=x?'<div class="panel"><b>Folhas do dia</b>'+x.sheets.map(function(sh,i){
      var er=sh.total-sh.first_ok;
      return '<div class="hsheet" data-sid="'+sh.id+'"><div class="split"><span><b>Folha '+(i+1)+'</b> <span class="muted small-t">· nível '+esc(FC.lv(sh.level_idx))+' · '+FC.fmtTime(sh.secs)+'</span></span>'+
        '<span class="hday-tags">'+(sh.advanced?'<span class="tag ok">subiu de nível</span>':sh.stamp?'<span class="tag ok">carimbo do dia</span>':'')+(er?'<span class="tag bad">'+pl(er,"erro","erros")+'</span>':'<span class="tag ok">tudo certo</span>')+'</span></div>'+
        '<div class="hs-err"></div><details class="hs-full"><summary>Ver a folha inteira</summary><div class="hs-body"><p class="muted small-t">Carregando…</p></div></details></div>';
    }).join("")+'</div>':'';
    var turbo="";
    if(t){
      var bad=t.rows.filter(function(r){return !r.ok}),li=function(r){return '<li>'+turboConta(r.fact_id,r.answer,r.ok)+turboTempo(r.t1_ms,meta)+(r.kind==="nivelamento"?' <span class="muted small-t">· nivelamento</span>':'')+'</li>'};
      var meta=H.tlog&&H.tlog.meta;
      turbo='<div class="panel"><div class="split"><b>Trilha Turbo</b>'+(bad.length?'<span class="tag bad">'+pl(bad.length,"erro","erros")+'</span>':'<span class="tag ok">tudo certo</span>')+'</div>'+
        (meta?'<p class="small-t"><b>Meta de tempo por conta:</b> até '+FC.fmtSec(meta)+' para começar a responder.</p>':'')+
        '<p class="muted small-t">'+t.ok+' de '+t.rows.length+' contas certas ('+Math.round(100*t.ok/t.rows.length)+'%).'+(bad.length?' A resposta dele aparece riscada.':'')+' O tempo ao lado de cada conta é até o primeiro toque.</p>'+
        (bad.length?'<ul class="errlist cols">'+bad.map(li).join("")+'</ul>':'')+
        '<details class="hs-full"><summary>Ver todas as '+t.rows.length+' contas, na ordem em que ele fez</summary><ul class="errlist cols">'+t.rows.map(li).join("")+'</ul></details></div>';
    }
    return head+carimbo+stats+folhas+turbo;
  }
  /* Contas e respostas das folhas do dia: baixa uma vez por dia aberto. */
  async function fillDay(d){
    var x=byDay[d];if(!x)return;
    var data=H.cache[d];
    if(!data){
      var r=await sb.from("sheets").select("id,problems,answers,level_idx,study_day,first_ok,secs").eq("student_id",id).eq("status","done").eq("study_day",d);
      if(r.error){$$("#histBox .hs-body").forEach(function(b){b.innerHTML='<p class="msg bad">'+esc(FC.err(r.error))+'</p>'});return}
      data=H.cache[d]={};r.data.forEach(function(sh){data[sh.id]=sh});
    }
    if(H.day!==d)return;
    $$("#histBox .hsheet").forEach(function(el){
      var sh=data[el.getAttribute("data-sid")];if(!sh)return;
      var bad=[];(sh.problems||[]).forEach(function(p,i){var a=(sh.answers||[])[i];if(p&&a&&a.ok!==true)bad.push({n:i+1,p:p,a:a})});
      $(".hs-err",el).innerHTML=bad.length?'<ul class="errlist cols">'+bad.map(function(b){
        var plain=!(b.p.extra&&(b.p.extra.fig||b.p.extra.opts));
        return '<li>'+(plain?esc(String(b.p.pre||"").replace(/\s*=\s*$/,""))+' = <s>'+esc(b.a.v===""||b.a.v==null?"–":b.a.v)+'</s> <b>'+esc(FC.answerText(b.p,b.p.a))+'</b>':'conta '+b.n+' <span class="muted small-t">(com figura)</span>')+'</li>'}).join("")+'</ul>':'';
      $(".hs-body",el).innerHTML=sheetHtml(sh);
    });
  }
  function renderHist(){
    var box=$("#histBox");if(!box)return;
    box.innerHTML=H.day?histDay(H.day):histList();
    $$("[data-day]",box).forEach(function(b){b.onclick=function(){H.day=b.getAttribute("data-day");renderHist();window.scrollTo(0,0);FC.nav.at("/aluno/"+id+"/historico/"+H.day)}});
    var bk=$("[data-hback]",box);
    if(bk)bk.onclick=function(){if(FC.nav.up("/aluno/"+id+"/historico"))return;H.day=null;renderHist();window.scrollTo(0,0);FC.nav.at("/aluno/"+id+"/historico")};
    var mo=$("#histMore",box);if(mo)mo.onclick=function(){H.span+=30;renderHist()};
    $$("[data-why]",box).forEach(function(b){b.onclick=function(){
      var d=b.getAttribute("data-why");
      FC.overlay('<div class="dstamp-why"><div class="dstamp-top">'+stampBall(d,64)+'<div><div class="eyebrow">'+esc(FC.dayLabel(d))+'</div><h2>'+(dayWon(d)?"Por que ganhou o carimbo":"Por que não ganhou o carimbo")+'</h2></div></div>'+stampWhy(d)+'</div>',{button:"Entendi"});
    }});
    if(H.day)fillDay(H.day);
  }
  var names=guards.map(function(g){
    var p=profs.filter(function(x){return x.id===g.user_id})[0];
    return '<li>'+esc(p?p.name||"Sem nome":"Adulto")+' <span class="muted">· '+(p&&p.role==="professor"?"professor(a)":"responsável")+(g.role==="owner"?" · cadastrou o aluno":"")+(g.user_id===U.user.id?" · você":"")+'</span></li>';
  }).join("");
  var need=s.stamps_needed||(PUB&&PUB.stamps_needed)||5,stamps=FC.stampSet(need,s.stamps);
  var anoNow=FC.anoAluno(s,today,PUB),notices="";
  /* limite de avanço atingido: carimbos completos e o próximo nível é de um ano além do teto */
  var tetoPad=(PUB&&PUB.teto_anos_padrao!=null)?PUB.teto_anos_padrao:1,tetoVal=s.teto_anos!=null?s.teto_anos:tetoPad,nextL=FC.LEVELS[s.level_idx+1];
  var atTeto=anoNow&&nextL&&s.stamps>=need&&nextL.ano>anoNow+tetoVal;
  if(atTeto)notices+='<div class="panel offer"><b>O aluno chegou ao limite do plano</b><p class="small-t">Ele completou os carimbos do nível '+L.id+' e o próximo nível é do '+FC.ordAno(nextL.ano)+', além do limite definido (até '+tetoVal+' ano'+(tetoVal===1?"":"s")+' à frente do '+FC.ordAno(anoNow)+'). Ele continua praticando e ganhando figurinhas.</p><div class="actions"><button class="btn small" id="liberar">Liberar mais 1 ano</button></div></div>';
  /* perto do limite: faltam poucos níveis (até 3) dentro do limite atual; sugere liberar mais um ano (o professor decide) */
  if(anoNow&&!atTeto){
    var maxAno=anoNow+tetoVal,firstBeyond=-1;
    for(var qi=0;qi<FC.LEVELS.length;qi++)if(FC.LEVELS[qi].ano>maxAno){firstBeyond=qi;break}
    var left=firstBeyond>=0?firstBeyond-1-s.level_idx:-1;
    if(firstBeyond>=0&&left>=0&&left<=3)notices+='<div class="panel offer"><b>O aluno está chegando ao limite do plano</b><p class="small-t">'+(left===0?'Falta só terminar o nível '+L.id+' para chegar':'Faltam '+left+' nível'+(left===1?'':'s')+' depois deste para ele chegar')+' ao limite definido (até '+tetoVal+' ano'+(tetoVal===1?"":"s")+' à frente do '+FC.ordAno(anoNow)+'). Se ele está indo bem, você pode liberar mais um ano à frente (até '+(tetoVal+1)+'), e ele continua avançando sem parar. Quando chegar ao limite, ele faz folhas de revisão.</p><div class="actions"><button class="btn small" id="liberar">Liberar mais 1 ano</button></div></div>';
  }
  if(s.reached_by_jump&&s.dry_days>=((PUB&&PUB.dias_sem_carimbo_voltar)||2))notices+='<div class="panel offer"><b>Nível difícil depois do salto</b><p class="small-t">Depois de pular para o nível '+L.id+', o aluno passou '+s.dry_days+' dias de estudo sem ganhar carimbo. O app ofereceu a ele voltar ao nível anterior e treinar mais; ele escolhe. Você também pode trocar o nível na aba Programa.</p></div>';
  if(s.ano_escolar&&s.ano_ref&&FC.anoLetivo(today,PUB)>s.ano_ref)notices+='<div class="panel offer"><b>O ano escolar foi atualizado</b><p class="small-t">Na virada do ano, o ano escolar passou automaticamente para o <b>'+FC.ordAno(anoNow)+'</b>. O nível do aluno não mudou. Confira se está certo; para corrigir, use a aba Programa.</p><div class="actions"><button class="btn small" id="anoOk">Está certo</button></div></div>';
  if(viewAs)notices=notices.replace(/<div class="actions">.*?<\/div>/g,"");   // "Liberar mais 1 ano" e "Está certo" gravam no aluno: o admin só lê
  var weakHtml='<div class="panel"><div class="eyebrow gap">Contas em reforço</div>'+(weak.length?
    '<ul class="plain miss">'+weak.map(function(w){
      return '<li><span class="q">'+esc(w.pre)+(w.extra&&w.extra.fig?' <span class="muted small-t">(com figura)</span>':'')+' <b>'+esc(FC.answerText({extra:w.extra},w.ans))+'</b>'+esc(w.post)+'</span> <span class="muted small-t">nível '+esc(FC.lv(w.level_idx))+' · errou '+w.misses+' vez'+(w.misses>1?'es':'')+'</span></li>'}).join("")+'</ul>':
    '<p class="muted">Nenhuma conta em reforço agora.</p>')+
    '<p class="muted small-t gap">'+"Estas contas voltam nas próximas folhas, inclusive no nível seguinte, até ele acertar 2 vezes seguidas."+'</p></div>';

  var todayKind=FC.dayKind(s,today),isStudyToday=todayKind!=="rest";
  var todaySheets=sheets.filter(function(x){return x.study_day===today}),tdOk=0,tdTot=0;
  todaySheets.forEach(function(x){tdOk+=x.first_ok;tdTot+=x.total});
  var tdPct=tdTot?Math.round(100*tdOk/tdTot):null;
  var nx=FC.nextMarco(sk);
  var stats='<div class="stats">'+
    '<div class="panel stat"><div class="eyebrow">Hoje</div><div class="v">'+todaySheets.length+' <small>de '+(isStudyToday?quotaOf(s):0)+' folhas</small></div>'+
      (tdPct!=null?'<span class="tag '+(tdPct>=80?'ok':'warn')+'">'+tdPct+'% de acerto de primeira</span>':'<small>'+(isStudyToday?(todayKind==='free'?'dia livre, ainda sem folhas':'ainda sem folhas hoje'):'hoje é descanso')+'</small>')+'</div>'+
    '<div class="panel stat"><div class="eyebrow">Nível</div><div class="v">'+L.id+' <small>de '+FC.LEVELS.length+'</small></div><small>'+esc(L.name)+'</small><small class="ano-line">'+esc(anoLine(s,L,today,true))+'</small></div>'+
    '<div class="panel stat"><div class="eyebrow">Carimbos</div><div class="v">'+Math.min(s.stamps,need)+' <small>de '+need+'</small></div><div class="stamps">'+stamps+'</div><small>com '+need+' ele sobe de nível</small></div>'+
    '<div class="panel stat"><div class="eyebrow">Dias seguidos</div><div class="v">'+sk+' <small>dia'+(sk===1?"":"s")+'</small></div><small>próximo marco: '+nx.at+' dias ('+nx.packs+' figurinhas)</small><small>melhor: '+s.best_streak+'</small></div></div>';
  var free=studentFree(s);
  var planNote=free?'<div class="panel plan-banner plan-free"><div class="grow"><b>Plano Grátis</b><p class="small-t">'+esc(s.name)+' faz '+quotaOf(s)+' folhas por dia, com 1 álbum. Trocas com amigos, Trilha Turbo e a aba Atenção são do VIP.</p></div><button type="button" class="btn small" data-plans>Ver planos</button></div>':'';
  var resumo=planNote+doneNotice+notices+stats+(free?'':turboPanel(turbo,s,today))+   // no Grátis a Turbo é trancada: o quadro não aparece
    
    '<details class="panel rule how"><summary><b>Como o aluno avança</b></summary><p class="small-t">Cada dia com '+((PUB&&PUB.normal_acertos)||80)+'% ou mais de acertos de primeira e tempo médio dentro da meta vale 1 carimbo e 1 figurinha. Dia de ouro vale '+((PUB&&PUB.ouro_carimbos)||2)+' carimbos, e um dia de salto faz o aluno subir direto de nível. Fechar todas as folhas do dia, com ou sem carimbo, vale mais 1 figurinha. Com '+need+' carimbos ele sobe de nível sozinho; a mudança aparece no Histórico. Fechar todas as folhas de um dia de estudo soma 1 dia seguido; faltar a um dia de estudo zera a contagem. Para mudar o nível agora, use a aba Programa.</p></details>';
  var historico='<div id="histBox"></div>';
  /* Atenção: tudo o que pede ajuda fica aqui (assuntos com mais erro, contas em reforço, contas demoradas e fatos da Turbo). A aba inteira é do VIP. */
  var apoio='<div class="grid"><div class="col">'+weakHtml+'</div><div class="col"><div class="panel" id="slowBox"><div class="eyebrow gap">Contas mais demoradas</div><p class="muted">Carregando…</p></div></div></div>';
  var dificuldades=free?vipLock("Onde a criança está com dificuldade","Com o VIP você vê, assunto por assunto, onde a criança erra mais, as contas que ela está reforçando, as que mais demoram e o que vale treinar em casa."):'<div class="panel"><div class="split"><div class="eyebrow">Assuntos que pedem atenção</div>'+
    '<label class="field inline dif-per"><span class="sr">Período</span><select id="difPer"><option value="7">Últimos 7 dias</option><option value="30" selected>Últimos 30 dias</option><option value="0">Tudo</option></select></label></div>'+
    '<div id="difBox"><p class="loading">Carregando…</p></div></div>'+apoio+turboAtencao(turbo);
  var programa='<div class="panel form-narrow"><form id="edForm" class="form" novalidate><div class="split"><div class="eyebrow">Programa de estudos</div>'+advButton()+'</div>'+programFields(s)+
    '<p class="msg bad" id="fMsg" role="alert"></p><div class="actions save-bar" id="saveBar"><button class="btn" id="fBtn" type="submit">Salvar programa</button><span class="small-t save-note" id="saveNote" hidden>Alterações ainda não salvas</span></div></form></div>';
  /* Acesso: como a criança entra e quem acompanha (à esquerda); amigos e trocas (à direita); apagar o aluno no fim, separado. */
  var acesso='<div class="grid"><div class="col"><div class="panel"><div class="eyebrow">Como '+esc(s.name)+' entra no app</div>'+
    '<p class="small-t gap">Abra este link no aparelho da criança ou mostre o QR Code para ela apontar a câmera. No primeiro acesso ela cria um PIN de 4 números.</p>'+
    '<div class="linkrow gap"><input id="lnk" readonly value="'+esc(link)+'" aria-label="Link do aluno"><button class="btn small" id="cp">Copiar</button></div>'+
    '<div class="actions gap"><button type="button" class="btn ghost small" id="qrBtn">'+FC.icon("qr")+' QR Code</button></div>'+
    '<div class="acc-fix gap"><div class="acc-row"><span class="grow"><b>Esqueceu o PIN?</b><br><span class="muted small-t">A criança sai do app e cria um PIN novo no mesmo link.</span></span><button class="btn ghost small" id="rstPin">Redefinir PIN</button></div>'+
    '<div class="acc-row"><span class="grow"><b>O link foi parar com outra pessoa?</b><br><span class="muted small-t">O link antigo para de funcionar e você envia o novo para a criança.</span></span><button class="btn ghost small" id="newLink">Gerar novo link</button></div></div></div>'+
    '<div class="panel"><div class="eyebrow">Adultos que acompanham</div><ul class="plain gap">'+names+'</ul>'+
    (iAmOwner?'<div class="actions gap"><button class="btn ghost small" id="invite">Convidar outro adulto</button></div><div id="inviteOut"></div>':'')+'</div></div>'+
    '</div>'+
    (iAmOwner?'<details class="panel danger-zone"><summary>Apagar o aluno</summary><p class="muted small-t gap">Apagar o aluno remove todo o histórico, as figurinhas. Isso não tem volta.</p><div class="actions gap"><button class="btn danger small" id="del">Apagar '+esc(s.name)+' e todo o histórico</button></div></details>':'<p class="muted small-t">Só quem cadastrou o aluno pode apagá-lo.</p>');
  /* Amigos: o álbum do adulto com a criança (à esquerda); os amigos dela, com convite e código, e as trocas (à direita). */
  var amigos='<div class="grid"><div class="col">'+(free?vipLock("Amigos e trocas","No VIP a criança faz amigos pelo código e troca figurinhas repetidas com eles. As amizades que já existem continuam guardadas."):'')+
    '<div class="panel" id="mirBox"><div class="eyebrow gap">Seu álbum com '+esc(s.name)+'</div><p class="muted">Carregando…</p></div></div>'+
    '<div class="col"><div class="panel" id="frBox"><div class="eyebrow gap">Amigos de '+esc(s.name)+'</div><p class="muted">Carregando…</p></div><div class="panel" id="trAdBox"><div class="eyebrow gap">Trocas de figurinhas</div><p class="muted">Carregando…</p></div></div></div>';
  var head=topbar(viewAs?"Visão do responsável (administrador)":"Aluno")+'<div class="pagehead"><button type="button" class="link crumb" id="back">'+FC.icon("back")+(viewAs?'Voltar à administração':'Todos os alunos')+'</button></div>'+
    (viewAs?'<div class="panel offer" role="status"><b>Você está vendo como responsável, só para leitura.</b><p class="small-t">É a tela que os pais de '+esc(s.name)+' veem. Nada aqui altera o aluno. Para saber onde ele trava, abra a aba Atenção (assuntos com mais erro, contas demoradas, Turbo) e o Histórico (cada dia, folha e conta errada).</p></div>':'')+
    '<div class="pagehead"><h1>'+esc(s.name)+'</h1><span class="lvlchip">Nível '+L.id+'</span></div>';
  FC.render(FC.tabsShell({scope:"pai",head:head,tabs:[
    {id:"resumo",label:"Resumo",icon:"resumo",html:resumo},
    {id:"album",label:"Álbum",icon:"album",html:rewardPanel+packsHtml},
    {id:"amigos",label:"Amigos",icon:"friends",html:amigos},
    {id:"historico",label:"Histórico",icon:"history",html:historico},
    {id:"dificuldades",label:"Atenção",icon:"progress",html:dificuldades},
    {id:"programa",label:"Programa",icon:"program",html:programa},
    {id:"acesso",label:"Acesso",icon:"key",html:acesso}].filter(function(t){return !viewAs||VIEW_TABS.indexOf(t.id)>=0})}));
  U.detail=id;
  if(FC.tabState.pai!=="historico")H.day=null;
  FC.nav.at("/aluno/"+id+"/"+FC.tabState.pai+(H.day?"/"+H.day:""));
  FC.bindTabs("pai",function(tab){if(tab==="historico"&&H.day){H.day=null;renderHist()}},function(tab){return "/aluno/"+id+"/"+tab});   // tocar na aba Histórico volta para a lista de dias
  renderHist();
  loadTurboLog(id).then(function(by){if(U.hist!==H)return;H.tlog=by||{};renderHist()});
  bindTop();if(!viewAs)bindProgram();bindLocks();
  $("#back").onclick=function(){if(viewAs)location.href="/adm";else if(!FC.nav.up("/"))dash()};
  var lib=$("#liberar");
  if(lib)lib.onclick=async function(){
    lib.disabled=true;
    var r=await sb.from("students").update({teto_anos:Math.min(99,tetoVal+1)}).eq("id",id);
    if(r.error){lib.disabled=false;return FC.toast(FC.err(r.error),true)}
    FC.toast("Limite liberado: mais 1 ano à frente.");detail(id);
  };
  function bindAlb(){
    var box=$("#albPane");if(!box)return;
    function redraw(){box.innerHTML=albPaneHtml();bindAlb()}
    $$("[data-aopen]",box).forEach(function(b){b.onclick=function(){AL.open=b.getAttribute("data-aopen");AL.dup=false;redraw();window.scrollTo(0,0)}});
    $$("[data-adup]",box).forEach(function(b){b.onclick=function(){AL.open=b.getAttribute("data-adup");AL.dup=true;redraw();window.scrollTo(0,0)}});
    $$("[data-aback]",box).forEach(function(b){b.onclick=function(){AL.open=null;AL.dup=false;redraw();window.scrollTo(0,0)}});
    bindMore(box);
  }
  function bindMore(root){$$("[data-more]",root).forEach(function(b){b.onclick=function(){
    FC.tabState.pai="programa";try{sessionStorage.setItem("fc_tab_pai","programa")}catch(e){}
    detail(id).then(function(){var el=$("#pThemes");if(el)el.scrollIntoView({behavior:"smooth",block:"center"})});
  }})}
  bindAlb();bindMore(document);
  var anoOk=$("#anoOk");
  if(anoOk)anoOk.onclick=async function(){
    anoOk.disabled=true;
    var r=await sb.from("students").update({ano_escolar:anoNow}).eq("id",id);
    if(r.error){anoOk.disabled=false;return FC.toast(FC.err(r.error),true)}
    FC.toast("Ano escolar confirmado.");detail(id);
  };
  bindTurboPanel(id,turbo,today);loadSlow(id);loadTurboNow(id);loadMirror(id,s.name,free);loadFriends(id,s.name,free);loadTrades(id);loadAnalise(id);
  if(viewAs)return;   // daqui para baixo é só Acesso e Programa, que o admin não vê
  $("#cp").onclick=function(){FC.copy(link,$("#lnk"))};
  $("#qrBtn").onclick=function(){showQr(s.name,link)};
  FC.confirmClick($("#rstPin"),"Toque de novo para confirmar",async function(){
    var r=await sb.rpc("reset_pin",{p_student:id});
    FC.toast(r.error?FC.err(r.error):"PIN redefinido. O aluno cria um novo no link.",!!r.error);
  });
  FC.confirmClick($("#newLink"),"Toque de novo para confirmar",async function(){
    var r=await sb.rpc("regenerate_link",{p_student:id});
    if(r.error)return FC.toast(FC.err(r.error),true);
    FC.toast("Novo link gerado. O antigo parou de funcionar.");detail(id);
  });
  var inv=$("#invite");
  if(inv)inv.onclick=async function(){
    var r=await sb.rpc("create_invite",{p_student:id});
    if(r.error)return FC.toast(FC.err(r.error),true);
    $("#inviteOut").innerHTML='<p>Código do convite: <b class="code">'+esc(r.data)+'</b></p><p class="muted small-t">Vale por 7 dias e uma única vez. O outro adulto cadastra-se, toca em “Tenho um convite” e digita o código.</p>';
  };
  var del=$("#del");
  if(del)FC.confirmClick(del,"Toque de novo: isso não tem volta",async function(){
    var r=await sb.rpc("delete_student",{p_student:id});
    if(r.error)return FC.toast(FC.err(r.error),true);
    FC.toast("Aluno apagado.");if(!FC.nav.up("/"))dash();
  });
  /* Mudou algo no programa? a barra de salvar gruda no pé da tela e avisa que falta salvar */
  function dirty(){$("#saveBar").classList.add("on");$("#saveNote").hidden=false}
  $("#edForm").addEventListener("input",dirty);$("#edForm").addEventListener("change",dirty);
  $("#edForm").onsubmit=async function(e){
    e.preventDefault();var r=readProgram();
    if(r.error){$("#fMsg").textContent=r.error;return}
    var patch=r.v;if(patch.level_idx!==s.level_idx){patch.stamps=0;patch.reached_by_jump=false;patch.dry_days=0}
    var cons=patch.consent;delete patch.consent;   // autorização dos dados de estudo: grava a data (o banco carimba) ou retira
    if(cons===true&&!s.consent_at)patch.consent_at=new Date().toISOString();else if(cons===false&&s.consent_at)patch.consent_at=null;
    $("#fBtn").disabled=true;
    var res=await sb.from("students").update(patch).eq("id",id);
    if(res.error){$("#fBtn").disabled=false;$("#fMsg").textContent=FC.err(res.error);return}
    var turboOk=await saveTurbo(id,r.turbo);
    FC.toast(turboOk?"Programa salvo.":"Programa salvo, mas não deu para salvar a opção da Turbo.",!turboOk);detail(id);
  };
}

/* ---------- folhas feitas e dificuldades ---------- */
var SEM_TXT={vermelho:"Dificuldade",amarelo:"Atenção",verde:"Tranquilo",poucos:"Poucos dados"};
function contaTxt(p){
  var pre=String(p.pre||"").replace(/\s*=\s*$/,"");
  return p.extra&&(p.extra.fig||p.extra.opts)?pre+' <span class="muted small-t">(com figura)</span>':esc(pre)+(p.post?" "+esc(p.post):"");
}
function respTxt(c){
  var cnt={};c.resp.forEach(function(v){cnt[v]=(cnt[v]||0)+1});
  var ks=Object.keys(cnt).sort(function(a,b){return cnt[b]-cnt[a]}).slice(0,3);
  return ks.length?"respondeu "+ks.map(esc).join(", "):"sem resposta";
}
/* Baixa as últimas folhas com as contas e respostas para a análise por assunto da aba Atenção. */
async function loadAnalise(id){
  var box=$("#difBox");
  var r=await sb.from("sheets").select("id,level_idx,study_day,problems,answers,first_ok,total").eq("student_id",id).eq("status","done").order("finished_at",{ascending:false}).limit(150);
  if(r.error){if(box)box.innerHTML='<p class="msg bad">'+esc(FC.err(r.error))+'</p>';return}
  U.an={id:id,sheets:r.data};
  if($("#difPer"))$("#difPer").onchange=renderDif;
  renderDif();
}
function renderDif(){
  var box=$("#difBox");if(!box||!U.an)return;
  var per=Number($("#difPer")?$("#difPer").value:30),from=per?FC.addDays(FC.today(),-per):"";
  var list=U.an.sheets.filter(function(sh){return !from||sh.study_day>=from});
  if(!list.length){box.innerHTML='<p class="muted">Nenhuma folha feita '+(per?'nos últimos '+per+' dias':'ainda')+'.</p>';return}
  var rows=FC.analisar(list,{target:function(i){return FC.LEVELS[i].target},hab:function(i){return FC.LEVELS[i].hab||[]}});
  var n=0,e=0;rows.forEach(function(r){n+=r.n;e+=r.erros});
  function card(r){
    var L=FC.LEVELS[r.level];
    return '<div class="dif-card sem-'+r.semaforo+'"><div class="dif-head"><b>Nível '+esc(L.id)+' · '+esc(L.name)+'</b><span class="tag sem">'+SEM_TXT[r.semaforo]+'</span></div>'+
      '<p>Errou de primeira <b>'+r.erros+' de '+r.n+'</b> contas ('+Math.round(r.taxa)+'%), em '+r.folhas+' folha'+(r.folhas>1?'s':'')+'.</p>'+
      (r.devagar?'<p class="small-t">Está devagar: leva em média '+FC.fmtSec(r.msMedio)+' por conta (esperado até '+FC.fmtSec(r.esperadoMs)+').</p>':'')+
      (r.numericos>=3&&r.porUm*2>=r.numericos?'<p class="small-t">Em '+r.porUm+' dos '+r.numericos+' erros a resposta ficou a <b>1 de distância</b> da certa.</p>':'')+
      (r.semResposta?'<p class="small-t">'+r.semResposta+' conta'+(r.semResposta>1?'s':'')+' ficou sem resposta.</p>':'')+
      (r.contas.length?'<details><summary>Contas que mais errou ('+r.contas.length+')</summary><ul class="errlist">'+r.contas.slice(0,8).map(function(c){
        return '<li>'+contaTxt(c.p)+' = <b>'+esc(FC.answerText(c.p,c.p.a))+'</b> <span class="muted small-t">· errou '+c.erros+' de '+c.vezes+' vez'+(c.vezes>1?'es':'')+' · '+respTxt(c)+'</span></li>'}).join("")+'</ul></details>':'')+
      (r.hab.length?'<div class="hab-chips">'+r.hab.map(function(c){var h=FC.HAB&&FC.HAB[c];return '<span class="chip" title="'+esc(h?h[2]:c)+'">'+esc(c)+(h?' · '+esc(h[1]):'')+'</span>'}).join("")+'</div>':'')+'</div>';
  }
  var alerta=rows.filter(function(r){return r.semaforo==="vermelho"||r.semaforo==="amarelo"}),bem=rows.filter(function(r){return r.semaforo==="verde"}),poucos=rows.filter(function(r){return r.semaforo==="poucos"});
  var hab=FC.analisarHab(rows).filter(function(h){return h.semaforo!=="poucos"});
  box.innerHTML='<p class="muted">'+list.length+' folha'+(list.length>1?'s':'')+' · acertou de primeira '+Math.round(100-(n?e*100/n:0))+'% das contas.</p>'+
    (alerta.length?alerta.map(card).join(""):bem.length?'<div class="dif-card sem-verde"><b>Nenhum assunto pede atenção neste período</b><p>Ele errou de primeira menos de 20% das contas em todos os assuntos que estudou.</p></div>':'<p class="muted">Ainda não há contas suficientes em nenhum assunto neste período.</p>')+
    (bem.length?'<details class="gap"><summary>Assuntos em que ele vai bem ('+bem.length+')</summary><ul class="plain gap">'+bem.map(function(r){var L=FC.LEVELS[r.level];return '<li>Nível '+esc(L.id)+' · '+esc(L.name)+' <span class="muted small-t">· errou '+r.erros+' de '+r.n+' ('+Math.round(r.taxa)+'%)</span>'+(r.devagar?' <span class="tag warn">devagar</span>':'')+'</li>'}).join("")+'</ul></details>':'')+
    (hab.length?'<details class="gap"><summary>Por habilidade da BNCC ('+hab.length+')</summary><div class="tablewrap"><table class="hab"><thead><tr><th>Habilidade</th><th>Erros de primeira</th><th></th></tr></thead><tbody>'+hab.map(function(h){
      var d=FC.HAB&&FC.HAB[h.cod];
      return '<tr><td><b>'+esc(h.cod)+'</b>'+(d?'<br><span class="muted small-t" title="'+esc(d[2])+'">'+esc(d[1])+'</span>':'')+'</td><td>'+h.erros+' de '+h.n+' ('+Math.round(h.taxa)+'%)</td><td><span class="tag sem sem-'+h.semaforo+'">'+SEM_TXT[h.semaforo]+'</span></td></tr>'}).join("")+'</tbody></table></div>'+
      '<p class="muted small-t">Cada conta conta em todas as habilidades do nível dela; por isso os números são aproximados quando um nível treina mais de uma habilidade.</p></details>':'')+
    (poucos.length?'<details class="gap"><summary>Assuntos com poucos dados ('+poucos.length+')</summary><ul class="plain">'+poucos.map(function(r){var L=FC.LEVELS[r.level];return '<li>Nível '+esc(L.id)+' · '+esc(L.name)+' <span class="muted small-t">· '+r.erros+' de '+r.n+' contas erradas</span></li>'}).join("")+'</ul></details>':'')+
    '<p class="muted small-t gap">Dificuldade: errou de primeira 40% ou mais das contas. Atenção: de 20% a 40%. Só entra assunto com pelo menos 5 contas feitas.</p>';
}
/* Contas em que o aluno mais demora, nas últimas 20 folhas: média do tempo na conta contra o tempo esperado do nível. */
/* Amigos do aluno: o adulto vê com quem ele é amigo e pode desfazer qualquer amizade. */
async function loadFriends(id,sname,free){
  var box=$("#frBox");if(!box)return;
  var r=await sb.rpc("adult_friends",{p_student:id});
  if(r.error){box.innerHTML='<div class="eyebrow gap">Amigos</div><p class="muted">Não deu para carregar.</p>';return}
  var d=r.data,rows=d.friends.map(function(x){
    if(x.mirror)return '<li class="fr-row"><span class="grow"><b>'+esc(x.name)+'</b> <span class="muted small-t">· responsável (para desfazer, desligue em "Seu álbum")</span></span></li>';
    var st=x.status==="aceita"?"amigo":(x.sent?"convite enviado, esperando resposta":"convidou o aluno, esperando resposta");
    return '<li class="fr-row"><span class="grow"><b>'+esc(x.name)+'</b> <span class="muted small-t">· '+st+'</span></span><button class="btn ghost small" data-unf="'+x.id+'">'+(x.status==="aceita"?"Desfazer":"Remover")+'</button></li>'}).join("");
  var n=esc(sname);
  box.innerHTML='<div class="eyebrow gap">Amigos de '+n+'</div>'+(rows?'<ul class="plain">'+rows+'</ul>':'<p class="muted">Ainda sem amigos.</p>')+
    '<div class="gap"><div class="eyebrow">Código de amigo de '+n+'</div><div class="fr-code" id="frCode">'+esc(FC.fmtCode(d.code))+'</div>'+
    '<p class="muted small-t">Passe este código para os pais de outra criança, para ela convidar '+n+'. Os amigos veem só o nível, os carimbos e as figurinhas.</p>'+
    '<button type="button" class="btn ghost small" id="frCopy">Copiar código</button></div>'+
    '<form class="fr-add gap" id="frForm" novalidate><label class="field"><span>Fazer um amigo para '+n+'</span><input id="frIn" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Código do amigo (ABC-DEF)"></label>'+
    '<div class="actions"><button class="btn" type="submit"'+(free?' disabled':'')+'>Enviar convite</button></div>'+
    '<p class="muted small-t">O convite fica esperando a outra criança aceitar. Os dois precisam estar no VIP.</p></form>';
  $("#frCopy").onclick=function(){var i=document.createElement("input");var fc=FC.fmtCode(d.code);i.value=fc;FC.copy(fc,i,"código")};
  $("#frForm").onsubmit=async function(e){
    e.preventDefault();var c=$("#frIn").value.trim();if(!c)return;
    var x=await sb.rpc("adult_friend_invite",{p_student:id,p_code:c});
    if(x.error)return FC.toast(FC.err(x.error),true);
    FC.toast(x.data.state==="aceito"?"Agora "+sname+" e "+x.data.name+" são amigos!":"Convite enviado para "+x.data.name+".");loadFriends(id,sname,free);
  };
  $$("[data-unf]",box).forEach(function(b){FC.confirmClick(b,"Toque de novo para confirmar",async function(){
    var x=await sb.rpc("adult_friend_remove",{p_student:id,p_id:b.getAttribute("data-unf")});
    if(x.error)return FC.toast(FC.err(x.error),true);
    FC.toast("Pronto.");loadFriends(id,sname,free);
  })});
}
/* Álbum do adulto: o responsável vira amigo da criança e ganha, do mesmo álbum, a mesma quantidade de figurinhas que ela abre
   (migracoes/2026-11-21-album-do-adulto.sql). Ao ligar, recebe de uma vez o que a criança já abriu. As trocas entre os dois
   acontecem no álbum do responsável, que abre na tela do app do aluno em modo responsável. */
async function loadMirror(id,sname,free){
  var box=$("#mirBox");if(!box)return;
  var n=esc(sname),head='<div class="eyebrow gap">Seu álbum com '+n+'</div>';
  var r=await sb.rpc("adult_mirror_info",{p_student:id});
  if(r.error){box.innerHTML=head+'<p class="muted">Não deu para carregar.</p>';return}
  var d=r.data;
  function nameField(){return '<label class="field"><span>Como '+n+' vai ver você no app</span><input id="mirName" maxlength="40" autocomplete="off" value="'+esc(d.name||d.default_name||"")+'"></label>'}
  function failIt(e,btn){btn.disabled=false;FC.toast(FC.err(e),true)}
  if(!d.exists&&!d.vip){
    box.innerHTML=head+'<p class="small-t">Você pode virar amigo de '+n+' no app: cada figurinha que ele abrir, você também ganha uma, do mesmo álbum. Isso faz parte do plano VIP.</p>'+
      '<div class="actions gap"><button type="button" class="btn small" data-plans>Ver planos</button></div>';
    bindLocks();return;
  }
  if(!d.exists||!d.active){
    box.innerHTML=head+(d.exists?'<p class="small-t">Você deixou de ser amigo de '+n+'. O seu álbum continua guardado, com as figurinhas que você já ganhou.</p>':
      '<p class="small-t">Vire amigo de '+n+' no app. Cada figurinha que '+n+' abrir, você também ganha uma, <b>do mesmo álbum</b>. Como o sorteio é separado, os dois terão figurinhas repetidas e podem trocar entre si, sem esperar '+n+' fazer outros amigos.</p>')+
      '<p class="small-t gap">Ao ligar, você já recebe a mesma quantidade de figurinhas que '+n+' abriu até agora, álbum por álbum.</p>'+
      '<form id="mirForm" class="form gap" novalidate>'+nameField()+'<div class="actions"><button class="btn" type="submit" id="mirOn"'+(d.vip?'':' disabled')+'>'+(d.exists?"Voltar a ser amigo de ":"Quero ser amigo de ")+n+'</button>'+
      (d.exists?'<button type="button" class="btn ghost" id="mirOpen">Abrir meu álbum</button>':'')+'</div></form>'+
      (d.vip?'':'<p class="small-t muted gap">O plano VIP acabou. Renove para voltar a ser amigo de '+n+'.</p><div class="actions"><button type="button" class="btn small" data-plans>Ver planos</button></div>');
    $("#mirForm").onsubmit=async function(e){
      e.preventDefault();var b=$("#mirOn");b.disabled=true;
      var x=await sb.rpc("adult_mirror_enable",{p_student:id,p_name:$("#mirName").value});
      if(x.error)return failIt(x.error,b);
      FC.toast(x.data.delivered>0?"Pronto! Você recebeu "+x.data.delivered+" figurinha"+(x.data.delivered>1?"s":"")+" para abrir.":"Pronto! Vocês agora são amigos.");
      loadMirror(id,sname,free);loadFriends(id,sname,free);
    };
  }else{
    box.innerHTML=head+'<p class="small-t">Você é amigo de <b>'+n+'</b> no app como <b>'+esc(d.name)+'</b>.</p>'+
      '<div class="stats gap"><div class="panel stat"><div class="eyebrow">Figurinhas para abrir</div><div class="v">'+d.packs+'</div></div><div class="panel stat"><div class="eyebrow">Figurinhas no seu álbum</div><div class="v">'+d.stickers+'</div></div></div>'+
      '<p class="small-t muted gap">A cada figurinha que '+n+' abre, você recebe uma do mesmo álbum. As trocas entre vocês são por valor: comum vale 1, rara 4 e ultrarrara 12.</p>'+
      (d.vip?'':'<p class="small-t gap">O seu plano VIP acabou: o que você já ganhou fica guardado, mas novas figurinhas e trocas voltam quando você renovar.</p><div class="actions"><button type="button" class="btn small" data-plans>Ver planos</button></div>')+
      '<div class="actions gap"><button type="button" class="btn" id="mirOpen">Abrir meu álbum</button><button type="button" class="btn ghost small" id="mirOff">Deixar de ser amigo</button></div>';
    FC.confirmClick($("#mirOff"),"Toque de novo para confirmar",async function(){
      var x=await sb.rpc("adult_mirror_disable",{p_student:id});
      if(x.error)return FC.toast(FC.err(x.error),true);
      FC.toast("Pronto. Seu álbum continua guardado.");loadMirror(id,sname,free);loadFriends(id,sname,free);
    });
  }
  bindLocks();
  var op=$("#mirOpen");
  if(op)op.onclick=async function(){
    op.disabled=true;
    var x=await sb.rpc("adult_mirror_enter",{p_student:id});
    if(x.error)return failIt(x.error,op);
    var code=FC.normCode(x.data.code);
    try{localStorage.setItem("fc_tok_"+code,x.data.token)}catch(e){op.disabled=false;FC.toast("Este navegador não deixa guardar o acesso ao álbum.",true);return}
    location.href="?aluno="+encodeURIComponent(code);
  };
}
/* Trocas do aluno: só leitura. Mostra as feitas, as recusadas e as que estão esperando resposta. */
async function loadTrades(id){
  var box=$("#trAdBox");if(!box)return;
  var r=await sb.rpc("adult_trades",{p_student:id});
  if(r.error){box.innerHTML='<div class="eyebrow gap">Trocas de figurinhas</div><p class="muted">Não deu para carregar.</p>';return}
  /* Cada troca vira um cartão com as figurinhas de verdade (o que saiu e o que chegou). Pendentes primeiro, depois as feitas e as recusadas. */
  var list=r.data||[],total=list.length;
  function side(titulo,l,recv){
    return '<div class="trade-side"><div class="eyebrow">'+titulo+'</div><div class="album trade-album">'+(l||[]).map(function(y){
      /* Mudou de álbum na troca (conversão por número): mostra a de origem, a seta e a carta em que ela virou. */
      if(y.to&&y.to!==y.theme)return '<div class="tr-cp"><div class="tr-from">'+FC.stickerHtml(y.theme,y.slot,{noflip:true})+'<span class="small-t muted">Do álbum '+esc(FC.theme(y.theme).name)+'</span></div>'+
        '<span class="tr-cp-arrow" aria-hidden="true">→</span>'+
        '<div class="tr-to">'+FC.stickerHtml(y.to,y.slot,{noflip:true})+'<span class="small-t"><b>Vira nº '+(y.slot+1)+'</b><br>no álbum '+esc(FC.theme(y.to).name)+'</span></div></div>';
      return FC.stickerHtml(recv?(y.to||y.theme):y.theme,y.slot,{noflip:true})}).join("")+'</div></div>';
  }
  function card(x){
    var feita=x.status==="aceita",pend=x.status==="pendente",rec=x.status==="recusada";
    var tag=feita?'<span class="tag ok">Trocou</span>':pend?'<span class="tag warn">'+(x.sent?"Esperando resposta":"Pedido recebido")+'</span>':'<span class="tag bad">'+(x.sent?"Recusado":"Recusou")+'</span>';
    var quem=feita?'Troca com <b>'+esc(x.friend)+'</b>':x.sent?'Pedido para <b>'+esc(x.friend)+'</b>':'Pedido de <b>'+esc(x.friend)+'</b>';
    return '<div class="panel trade-card"><div class="split"><span>'+quem+' <span class="muted small-t">· '+FC.dm(String(x.at).slice(0,10))+'</span></span>'+tag+'</div>'+
      '<div class="trade-sides">'+side(feita?"Saiu":"Oferecia",x.gave,false)+'<span class="trade-arrow" aria-hidden="true">'+FC.icon("swap")+'</span>'+side(feita?"Chegou":"Queria",x.got,true)+'</div></div>';
  }
  function group(titulo,fn){var l=list.filter(fn);return l.length?'<div class="eyebrow gap">'+titulo+' ('+l.length+')</div>'+l.map(card).join(""):""}
  var feitas=list.filter(function(x){return x.status==="aceita"}).length;
  box.innerHTML='<div class="eyebrow gap">Trocas de figurinhas</div>'+(total?
    '<p class="small-t alb-sum"><b>'+feitas+'</b> troca'+(feitas===1?'':'s')+' feita'+(feitas===1?'':'s')+(total>feitas?' · '+(total-feitas)+' pedido'+(total-feitas===1?'':'s')+' (esperando ou recusado)':'')+'</p>'+
    group("Esperando resposta",function(x){return x.status==="pendente"})+group("Trocas feitas",function(x){return x.status==="aceita"})+group("Pedidos recusados",function(x){return x.status==="recusada"})+
    '<p class="muted small-t gap">Últimas 50. Só para consulta.</p>':'<p class="muted">Ainda sem trocas.</p>');
}
async function loadSlow(id){
  var box=$("#slowBox");if(!box)return;
  var r=await sb.from("sheets").select("level_idx,problems,answers").eq("student_id",id).eq("status","done").order("finished_at",{ascending:false}).limit(20);
  if(r.error){box.innerHTML='<div class="eyebrow gap">Contas mais demoradas</div><p class="msg bad">'+esc(FC.err(r.error))+'</p>';return}
  var g={};
  r.data.forEach(function(sh){
    var exp=FC.LEVELS[sh.level_idx].target/10*1000;
    (sh.answers||[]).forEach(function(a,i){
      var p=sh.problems[i];if(!p||!a||!(a.ms>0))return;
      var k=sh.level_idx+"|"+p.pre+"|"+(p.post||"")+"|"+(p.extra?JSON.stringify(p.extra):""),x=g[k]||(g[k]={p:p,exp:exp,sum:0,n:0,lv:sh.level_idx});
      x.sum+=a.ms;x.n++;
    });
  });
  var rows=Object.keys(g).map(function(k){var x=g[k];x.avg=x.sum/x.n;x.ratio=x.avg/x.exp;return x})
    .filter(function(x){return x.ratio>1}).sort(function(a,b){return b.ratio-a.ratio}).slice(0,8);
  var any=Object.keys(g).length;
  box.innerHTML='<div class="eyebrow gap">Contas mais demoradas</div>'+(rows.length?
    '<ul class="plain miss">'+rows.map(function(x){
      return '<li><span class="q">'+esc(x.p.pre)+(x.p.extra&&x.p.extra.fig?' <span class="muted small-t">(com figura)</span>':'')+' <b>'+esc(FC.answerText(x.p,x.p.a))+'</b>'+esc(x.p.post||"")+'</span> <span class="muted small-t">nível '+esc(FC.lv(x.lv))+' · média '+FC.fmtSec(x.avg)+' (esperado '+FC.fmtSec(x.exp)+')'+(x.n>1?' · '+x.n+' vezes':'')+'</span></li>'}).join("")+'</ul>':
    '<p class="muted">'+(any?'Nenhuma conta ficou acima do tempo esperado nas últimas folhas.':'Ainda não há tempos por conta. Eles aparecem nas próximas folhas.')+'</p>')+
    '<p class="muted small-t gap">O tempo de cada conta conta enquanto a caixa de resposta dela está selecionada, só na primeira tentativa.</p>';
}

/* Folha inteira, conta por conta, para a página do dia no Histórico. */
function sheetHtml(sh){
  var ans=sh.answers||[];
  var exp=FC.LEVELS[sh.level_idx].target/10*1000,msAll=ans.map(function(a){return a&&a.ms>0?a.ms:0}).filter(function(x){return x>0});
  var avg=msAll.length?msAll.reduce(function(a,b){return a+b},0)/msAll.length:0;
  var li=(sh.problems||[]).map(function(p,i){
    var a=ans[i]||{},ok=a.ok,ms=a.ms||0;
    var rich=!!p.extra;
    return '<li class="'+(ok?"ok":"bad")+'">'+(rich?FC.itemStatic(p,a.v):'<span class="q">'+esc(p.pre)+' '+esc(a.v===""||a.v==null?"–":a.v)+(p.post?" "+esc(p.post):"")+'</span>')+' '+
      (ok?'<span class="tag ok">certa de primeira</span>':'<span class="tag bad">errou · resposta certa: '+esc(FC.answerText(p,p.a))+(rich&&a.v!==""&&a.v!=null?' · marcou: '+esc(FC.answerText(p,a.v)):'')+'</span>')+
      (ms>0?' <span class="muted small-t">'+FC.fmtSec(ms)+'</span>':'')+(ms>exp*1.5?' <span class="tag warn">lenta</span>':'')+
      (a.tries>1?' <span class="muted small-t">('+a.tries+' tentativas)</span>':'')+'</li>';
  }).join("");
  return (avg?'<p class="muted small-t">Tempo médio por conta: '+FC.fmtSec(avg)+' (esperado até '+FC.fmtSec(exp)+').</p>':'')+'<ol class="sv">'+li+'</ol>';
}
})();
