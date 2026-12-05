/* Painel do parceiro de venda (/parceiro). Especificação: planos/PARCEIROS.md; banco: migracoes/2026-12-02-parceiros.sql.
   A trava de verdade é no banco: partner_dashboard() só devolve as linhas do próprio parceiro, e só o mínimo de cada cliente
   (primeiro nome + inicial, data, plano e situação). Esta tela só mostra o que o banco liberar. */
(function(){
"use strict";
var FC=window.FC,$=FC.$,$$=FC.$$,esc=FC.esc,sb=FC.sb;

/* RASCUNHO dos termos: o professor (e, de preferência, um advogado) precisa revisar antes de publicar. */
var TERMOS=[
  "Eu indico a Folhinha VIP por conta própria, como pessoa independente. Não há vínculo de emprego, sociedade ou representação entre mim e a Folhinha VIP.",
  "Recebo comissão sobre cada pagamento confirmado de uma conta que se cadastrou pelo meu link, enquanto essa conta continuar pagando. A porcentagem e a carência estão escritas neste painel; mudanças valem só para pagamentos futuros e serão avisadas por e-mail.",
  "A indicação é minha quando a pessoa cria a conta no mesmo aparelho e navegador em que abriu o meu link, em até 60 dias. Se antes de criar a conta ela abrir o link de outro parceiro, vale o último link aberto. Depois que a conta é criada, a indicação não muda mais. Quem já tinha conta antes de abrir o meu link não conta como indicação.",
  "A comissão é calculada sobre o valor líquido recebido (valor pago menos a taxa do meio de pagamento). Fica em carência até o fim do prazo de arrependimento e só então é liberada para pagamento.",
  "Se um pagamento for estornado ou houver chargeback, a comissão correspondente é cancelada. Se ela já tiver sido paga, o valor é descontado do próximo acerto.",
  "O pagamento é feito por Pix, em acerto registrado pela Folhinha VIP, com data e comprovante visíveis neste painel. Eu sou responsável pelos meus impostos sobre o que receber.",
  "Não vou me indicar nem criar contas falsas para ganhar comissão, não vou prometer ganhos ou resultados pedagógicos que a Folhinha VIP não prometa, nem enviar mensagens em massa não solicitadas (spam).",
  "Os dados dos clientes que este painel mostra (primeiro nome, data de cadastro, plano e situação) são confidenciais. Não vou divulgá-los nem tentar identificar as famílias ou as crianças.",
  "A Folhinha VIP pode pausar ou encerrar a parceria, e eu também. Enquanto a parceria estiver pausada ou depois de encerrada, novos cadastros e novos pagamentos não geram comissão. Comissões já geradas e liberadas continuam a ser pagas, descontados eventuais estornos."
];

function brl(v){return "R$ "+Number(v||0).toFixed(2).replace(".",",")}
function day(s){if(!s)return "—";var p=String(s).slice(0,10).split("-");return p[2]+"/"+p[1]+"/"+p[0]}
function stat(n,label){return '<div class="adm-stat"><b>'+esc(n)+'</b><span>'+esc(label)+'</span></div>'}
function bar(email){
  return '<header class="appbar"><img src="icons/icon-192.png" alt=""><div class="grow"><b>Folhinha <span class="vipw">VIP</span></b><small>Parceiros</small></div>'+
    (email?'<div class="who"><span class="who-name">'+esc(email)+'</span><button class="btn ghost small" id="logout">Sair</button></div>':'')+'</header>';
}
function bindBar(){var b=$("#logout");if(b)b.onclick=async function(){await sb.auth.signOut();login()}}
var SIT={assinante:'<span class="tag ok">assinante</span>',teste:'<span class="tag">em teste</span>',cancelado:'<span class="tag bad">cancelado</span>',gratis:'<span class="tag">grátis</span>'};
var COM={pendente:function(c){return '<span class="tag warn">em carência até '+day(c.libera_em)+'</span>'},liberada:function(){return '<span class="tag ok">liberada</span>'},
  paga:function(){return '<span class="tag ok">paga</span>'},cancelada:function(){return '<span class="tag bad">cancelada (estorno)</span>'},
  estornada:function(){return '<span class="tag bad">estornada (desconta no próximo acerto)</span>'}};
function table(head,rows){
  return '<div class="adm-wrap"><table class="adm-table"><thead><tr>'+head.map(function(h){return '<th>'+esc(h)+'</th>'}).join("")+'</tr></thead><tbody>'+
    (rows.length?rows.join(""):'<tr><td colspan="'+head.length+'" class="muted">Nada por aqui ainda.</td></tr>')+'</tbody></table></div>';
}

FC.partnerApp=async function(){
  document.title="Parceiros · Folhinha VIP";document.body.classList.add("sobrio");
  var m=document.createElement("meta");m.name="robots";m.content="noindex,nofollow";document.head.appendChild(m);
  var r=await sb.auth.getSession();
  if(!r.data.session)return login();
  load(r.data.session.user);
};

function login(msg){
  FC.render(bar()+'<div class="panel authbox"><form id="ptForm" class="form" novalidate><h1>Área do parceiro</h1>'+
    '<label class="field">E-mail<input id="pEmail" type="email" autocomplete="email" required></label>'+
    '<label class="field">Senha<input id="pPass" type="password" autocomplete="current-password" required></label>'+
    '<p class="msg bad" id="pMsg" role="alert">'+esc(msg||"")+'</p><button class="btn" type="submit" id="pBtn">Entrar</button>'+
    '<p class="small-t muted">Primeiro acesso? <button type="button" class="link" id="pNew">Criar meu acesso</button></p></form></div>');
  $("#pNew").onclick=function(){signup()};
  $("#ptForm").onsubmit=async function(e){
    e.preventDefault();
    var email=$("#pEmail").value.trim(),pass=$("#pPass").value;
    if(!email||!pass){$("#pMsg").textContent="Preencha e-mail e senha.";return}
    $("#pBtn").disabled=true;
    var l=await sb.auth.signInWithPassword({email:email,password:pass});
    if(l.error){$("#pBtn").disabled=false;$("#pMsg").textContent=FC.err(l.error);return}
    load(l.data.user);
  };
}

/* Primeiro acesso: o parceiro cria a senha com o MESMO e-mail que a Folhinha VIP cadastrou. O banco liga a conta ao parceiro quando o e-mail está confirmado. */
function signup(msg){
  FC.render(bar()+'<div class="panel authbox"><form id="ptNew" class="form" novalidate><h1>Criar meu acesso</h1>'+
    '<p class="small-t muted">Use o mesmo e-mail que a Folhinha VIP cadastrou para você.</p>'+
    '<label class="field">Nome<input id="nName" autocomplete="name" maxlength="60" required></label>'+
    '<label class="field">E-mail<input id="nEmail" type="email" autocomplete="email" required></label>'+
    '<label class="field">Senha (mínimo 8 caracteres)<input id="nPass" type="password" autocomplete="new-password" required></label>'+
    '<p class="msg bad" id="nMsg" role="alert">'+esc(msg||"")+'</p><button class="btn" type="submit" id="nBtn">Criar acesso</button>'+
    '<p class="small-t muted"><button type="button" class="link" id="nBack">Já tenho acesso</button></p></form></div>');
  $("#nBack").onclick=function(){login()};
  $("#ptNew").onsubmit=async function(e){
    e.preventDefault();
    var name=$("#nName").value.trim(),email=$("#nEmail").value.trim(),pass=$("#nPass").value,say=function(t){$("#nMsg").textContent=t};
    if(!name||!email)return say("Preencha nome e e-mail.");
    if(pass.length<8)return say("A senha precisa ter pelo menos 8 caracteres.");
    $("#nBtn").disabled=true;
    var r=await sb.auth.signUp({email:email,password:pass,options:{data:{name:name,role:"pai"}}});
    if(r.error){$("#nBtn").disabled=false;return say(FC.err(r.error))}
    if(r.data.session)return load(r.data.session.user);
    var l=await sb.auth.signInWithPassword({email:email,password:pass});
    if(!l.error)return load(l.data.user);
    FC.render(bar()+'<div class="panel center"><h1>Confirme seu e-mail</h1><p class="muted">Enviamos um link para '+esc(email)+'. Depois de confirmar, volte a esta página e entre com e-mail e senha.</p>'+
      '<p><button class="btn" id="nOk">Ir para o login</button></p></div>');
    $("#nOk").onclick=function(){login()};
  };
}

async function load(user){
  FC.render(bar(user.email)+'<p class="loading">Carregando…</p>');bindBar();
  var r=await sb.rpc("partner_dashboard");
  if(r.error){
    var denied=/nao_e_parceiro/.test(r.error.message||"");
    FC.render(bar(user.email)+'<div class="panel center"><h1>'+(denied?"Conta sem acesso":"Não deu para carregar")+'</h1><p class="muted">'+
      (denied?"Este e-mail não está cadastrado como parceiro. Use o mesmo e-mail que a Folhinha VIP cadastrou ou fale com a gente.":esc(FC.err(r.error)))+'</p>'+(denied?"":'<p><button class="btn" id="retry">Tentar de novo</button></p>')+'</div>');
    bindBar();var rt=$("#retry");if(rt)rt.onclick=function(){load(user)};return;
  }
  var d=r.data;
  if(!d.termos_aceitos)return terms(user,d);
  show(user,d);
}

function regra(d){
  var g=d.regra;
  return '<div class="panel"><h2>Como funciona a sua comissão</h2><ul class="small-t">'+
    '<li>Você ganha <b>'+String(g.pct).replace(".",",")+'%</b> sobre o '+esc(g.base)+'.</li>'+
    '<li>Vale para '+esc(g.duracao)+'.</li>'+
    '<li>Cada comissão fica em carência por <b>'+g.carencia_dias+' dias</b> (prazo de arrependimento do cliente) e depois é liberada.</li>'+
    '<li>Se o pagamento for estornado, a comissão é cancelada (ou descontada do próximo acerto, se já tiver sido paga).</li>'+
    '<li>O pagamento é feito por Pix, e cada acerto aparece abaixo com data e comprovante.</li></ul></div>';
}

/* O que a Folhinha VIP definiu para os indicados e para o próprio parceiro (só leitura: quem decide e edita é a administração). */
function vantagens(d){
  var v=d.vantagens;if(!v)return "";
  var i=v.indicados,p=v.parceiro,k=p.tipo,val=Number(p.valor);
  var ind=[];
  ind.push(i.cupom?'<li><b>'+esc(i.cupom_texto)+'</b> (cupom '+esc(i.cupom)+'), aplicado automaticamente pelo seu link.</li>':'<li>Sem cupom de desconto pelo link.</li>');
  ind.push('<li><b>'+i.teste_dias+' dias</b> de teste VIP grátis'+(i.teste_dias>14?' (mais que os 14 dias normais)':'')+'.</li>');
  var eu=k==="nenhum"?"Nenhum privilégio de usuário definido.":
    (k==="vitalicio"?"VIP vitalício":k==="meses"?"VIP por "+val+" mês(es)":k==="percentual"?val+"% de desconto na sua assinatura":brl(val)+" de desconto na sua assinatura")+(p.concedido?" (já ativo na sua conta).":" (é ativado na sua conta no primeiro acesso).");
  return '<div class="panel"><h2>Vantagens</h2><h3>Para quem você indicar</h3><ul class="small-t">'+ind.join("")+'</ul>'+
    '<h3>Para você</h3><p class="small-t">'+esc(eu)+'</p>'+
    '<p class="small-t muted">Estas vantagens são definidas pela Folhinha VIP e podem mudar; mudanças valem só para quem se cadastrar depois.</p></div>';
}

function terms(user,d){
  FC.render(bar(user.email)+'<div class="section-head"><h1>Olá, '+esc(d.nome)+'</h1></div>'+regra(d)+vantagens(d)+
    '<div class="panel"><h2>Termos da parceria</h2><ol class="small-t">'+TERMOS.map(function(t){return '<li>'+esc(t)+'</li>'}).join("")+'</ol>'+
    '<label class="inline-chk"><input type="checkbox" id="tOk"> Li e aceito os termos.</label>'+
    '<p class="msg bad" id="tMsg" role="alert"></p><div class="actions"><button class="btn" id="tBtn" disabled>Aceitar e entrar no painel</button></div></div>');
  bindBar();
  $("#tOk").onchange=function(){$("#tBtn").disabled=!this.checked};
  $("#tBtn").onclick=async function(){
    this.disabled=true;
    var r=await sb.rpc("partner_accept_terms");
    if(r.error){this.disabled=false;$("#tMsg").textContent=FC.err(r.error);return}
    load(user);
  };
}

function show(user,d){
  var t=d.totais,link=location.origin+"/?p="+encodeURIComponent(d.codigo);
  var cli=d.clientes.map(function(c){
    return '<tr><td>'+esc(c.nome)+'</td><td>'+day(c.cadastro)+'</td><td>'+(c.plano?esc(c.plano):"—")+'</td><td>'+(SIT[c.situacao]||esc(c.situacao))+'</td><td>'+brl(c.comissao)+'</td></tr>'});
  var com=d.comissoes.map(function(c){
    return '<tr><td>'+day(c.data)+'</td><td>'+brl(c.liquido)+(c.liquido_confirmado?"":'<div class="muted small-t">valor estimado</div>')+'</td><td>'+String(c.pct).replace(".",",")+'%</td><td><b>'+brl(c.valor)+'</b></td><td>'+(COM[c.status]?COM[c.status](c):esc(c.status))+'</td></tr>'});
  var ac=d.acertos.map(function(a){return '<tr><td>'+day(a.data)+'</td><td><b>'+brl(a.valor)+'</b></td><td>'+esc(a.comprovante||"—")+'</td><td>'+esc(a.obs||"")+'</td></tr>'});
  FC.render(bar(user.email)+'<div class="section-head"><h1>Olá, '+esc(d.nome)+'</h1><div class="actions"><button class="btn ghost small" id="reload">Atualizar</button></div></div>'+
    (d.ativo?'':'<p class="msg bad">Sua parceria está pausada: novos cadastros e comissões não estão sendo contados.</p>')+
    '<div class="panel"><h2>Seu link de indicação</h2><p class="small-t muted">Quem criar a conta por este link fica ligado a você.</p>'+
    '<div class="actions"><input class="grow" id="pLink" readonly value="'+esc(link)+'"><button class="btn" id="pCopy">Copiar link</button></div></div>'+
    '<div class="adm-stats">'+stat(t.cadastros,"cadastros")+stat(t.assinantes,"assinantes")+stat(t.em_teste,"em teste")+stat(t.cancelados,"cancelados")+
      stat(brl(t.pendente),"em carência")+stat(brl(t.liberada),"liberada para receber")+stat(brl(t.paga),"já recebido")+
      (Number(t.a_descontar)>0?stat(brl(t.a_descontar),"a descontar (estornos)"):"")+'</div>'+
    regra(d)+vantagens(d)+
    '<div class="panel"><h2>Clientes que vieram por você</h2><p class="small-t muted">Por privacidade, mostramos só o primeiro nome com a inicial do sobrenome.</p>'+table(["Cliente","Cadastro","Plano","Situação","Comissão gerada"],cli)+'</div>'+
    '<div class="panel"><h2>Comissões</h2>'+table(["Data","Valor líquido","%","Comissão","Situação"],com)+'</div>'+
    '<div class="panel"><h2>Pagamentos recebidos</h2>'+table(["Data","Valor","Comprovante","Observação"],ac)+'</div>');
  bindBar();
  $("#reload").onclick=function(){load(user)};
  $("#pCopy").onclick=function(){FC.copy(link,$("#pLink"))};
}
})();
