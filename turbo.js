/* Trilha Turbo: motor do agendador. Puro: sem tela, sem banco, sem relógio. Especificação: turbo/ESPECIFICACAO.md. Testes: node testes/turbo.test.js
   O estado do aluno é um objeto simples (cabe em JSON). Os dias são números inteiros (dias de calendário); quem chama diz qual é o dia de hoje.
   Fluxo: iniciarSessao → (proximo → registrar)* → finalizarSessao. Todos os parâmetros são heurísticas editáveis em FC.turbo.P. */
(function(root){
"use strict";
var FC=root.FC=root.FC||{};
var P={
  GATE:.85,                       /* fatos firmes (provável ou maduro) que a base precisa ter para abrir a operação seguinte */
  META_6_8:2000,META_9_11:1500,   /* meta inicial do tempo até o primeiro toque, em ms, por faixa de idade */
  META_1ANO:3000,                 /* 1º ano: meta inicial mais folgada (decisão de 03/12/2026: as crianças do 1º ano levavam 2 a 3 s até nas contas mais fáceis) */
  META_MIN:1000,META_MAX:3000,PISO_FATOR:1.5,PISO_MARGEM:300,PISO_MIN_FATOS:10,
  TETO_TENT:40,TETO_SEG:300,      /* a sessão acaba em 40 tentativas ou 5 minutos */
  BLOCO_MIN:3,BLOCO_MAX:4,REPS_NOVO:3,REINSERCOES:4,APRENDENDO_MAX:8,
  CORRETAS_APRENDENDO:3,DIAS_APRENDENDO:2,SESSOES_BOAS:2,ACERTO_MIN:.8,
  REVISOES:[1,3,7,14,30],MADURO:21,
  APARELHO_MIN_SESSOES:0,         /* 0 = o aparelho não pesa na promoção: toda sessão conta, em qualquer aparelho (decisão de 24/11/2026; antes eram 5) */
  CHUTE_MS:500,CHUTE_FRAC:.5,CHUTE_MIN_TENT:8,
  NIVELAMENTO_MAX:12,NIVELAMENTO_LENTO_MS:8000,NIVELAMENTO_POR_DIA:15,
  T1_MIN:250                      /* abaixo disto o tempo até o primeiro toque é impossível (antecipou a resposta ou tocou antes da conta aparecer): não vale para promover */
};
var ORDEM=["soma","sub","mult","div"];

/* ---------- degraus de dificuldade e curva por ano escolar ----------
   Dentro de cada operação os fatos ficam em DEGRAUS, do mais fácil ao mais difícil (soma: resultado até 4, até 6, até 10 com 0/1/2,
   até 10, +10, dobros e +9, os demais). A criança só recebe fatos novos (e revisões) dos degraus abertos. O degrau seguinte abre
   quando uma fração dos fatos já abertos chegou a consolidando (estado 3).
   O ano escolar decide: em que degrau começa, que fração precisa para subir (curva mais suave nos anos iniciais) e o TETO do ano
   (o que se estuda naquele ano, pela BNCC). Passar do teto exige o conteúdo do ano firme (portão GATE), como uma operação nova.
   O ano vem da idade (idade = ano + 5, como o banco calcula). */
var NDEG={soma:7,sub:7,mult:7,div:7};
var DEGRAUS={
  soma:["Resultado até 4","Resultado até 6","Até 10 com 0, 1 e 2","Até 10","+10, +1 e +2 passando de 10","Dobros e +9","Os demais"],
  mult:["×0 e ×1","×2","×10","×5","×4 e ×3","×9 e ×6","×7 e ×8"]
};
DEGRAUS.sub=["Resultado e parte até 4","Até 6","Até 10 tirando 0, 1 e 2","Até 10","Tirar de 11 a 20 (fáceis)","Desfaz dobros e −9","Os demais"];
DEGRAUS.div=["÷1","÷2","÷10","÷5","÷4 e ÷3","÷9 e ÷6","÷7 e ÷8"];
/* curva: ini = degrau aberto no começo; frac = fração dos fatos abertos em consolidando ou acima para abrir o degrau seguinte */
/* bloco = fatos novos por sessão (mínimo e máximo): menor no 1º ano, para a novidade entrar devagar */
/* porDegrau: true = esgota um degrau antes do seguinte (1º e 2º ano); false = segue a ordem das estratégias (famílias) entre os degraus
   já abertos, o que traz contas um pouco mais difíceis mais cedo (3º ano em diante) */
var CURVA={1:{ini:0,frac:.9,bloco:[2,3],porDegrau:true},2:{ini:0,frac:.8,bloco:[3,4],porDegrau:true},3:{ini:1,frac:.7,bloco:[3,4],porDegrau:false},
  4:{ini:2,frac:.6,bloco:[3,4],porDegrau:false},5:{ini:3,frac:.5,bloco:[3,4],porDegrau:false}};
/* teto do ano (último degrau que faz parte do conteúdo daquele ano), por operação:
   1º ano: somas e subtrações até 10 (EF01MA06, EF01MA08). 2º: fatos até 20 (EF02MA05), ×2 a ×5 (EF02MA07), metade (EF02MA08).
   3º: tabuadas do 2, 3, 4, 5 e 10 e divisão por elas (EF03MA03, EF03MA07, EF03MA08). 4º e 5º: tudo (EF04MA06, EF04MA07). */
var TETO={1:{soma:3,sub:3,mult:0,div:0},2:{soma:6,sub:6,mult:4,div:1},3:{soma:6,sub:6,mult:4,div:4},4:{soma:6,sub:6,mult:6,div:6},5:{soma:6,sub:6,mult:6,div:6}};
function degSoma(x,y){var a=Math.min(x,y),b=Math.max(x,y),w=a+b;return w<=4?0:w<=6?1:w<=10&&a<=2?2:w<=10?3:b==10||a<=2?4:a==b||b==9?5:6}
var DEG_TAB=[0,1,2,3,4,4,5,5,6,6];
var REQ={sub:"soma",mult:"soma",div:"mult"};

/* ---------- catálogo de fatos ---------- */
var CAT=null,IDX=null;
function catalogo(){
  if(CAT)return CAT;
  var c={};
  (function(){
    var fam=function(x,y){return x==0?0:x<=2?1:x==y?2:y==10?3:x+y==10?4:y==9?5:y-x==1?6:7},facts=[];
    for(var x=0;x<=10;x++)for(var y=x;y<=10;y++)facts.push({id:"+:"+x+":"+y,op:"soma",eq:x+" + "+y,res:x+y,whole:x+y,fam:fam(x,y),cells:x==y?[[x,y]]:[[x,y],[y,x]],nums:[x,y]});
    facts.forEach(function(f){f.deg=degSoma(f.nums[0],f.nums[1])});
    c.soma={nome:"Soma",facts:facts,
      fams:["Somar zero","+1 e +2","Dobros","+10","Faz 10","+9","Quase-dobros","Os demais"],
      dicas:["Somar zero não muda o número.","Conte para a frente, 1 ou 2 passos.","Dobro: duas fileiras iguais.","10 + n: o 1 da dezena e o n da unidade.","Complete 10 primeiro e some o que sobrou.","Some 10 e tire 1.","Dobro do menor mais 1.","Decomponha em 10 e o que sobra."]};
  })();
  (function(){
    var fam=function(s,r){return s<=2?0:r==s?1:s==10?2:s+r==10?3:s==9?4:5},facts=[];
    for(var s=0;s<=10;s++)for(var r=0;r<=10;r++)facts.push({id:"-:"+s+":"+r,op:"sub",eq:(s+r)+" − "+s,res:r,whole:s+r,fam:fam(s,r),cells:[[s,r]],nums:[s,r]});
    facts.forEach(function(f){f.deg=degSoma(f.nums[0],f.nums[1])});
    c.sub={nome:"Subtração",facts:facts,
      fams:["Tirar 0, 1 ou 2","Desfaz o dobro","Tirar 10","Desfaz o faz 10","Tirar 9","Os demais"],
      dicas:["Volte 0, 1 ou 2 passos.","Se sobra o mesmo que se tira, o todo é o dobro.","Tire a dezena: sobra o resto.","Pense na soma: 10 − 4 → 4 + ? = 10.","Tire 10 e devolva 1.","Pense na soma que falta."]};
  })();
  (function(){
    var prio=[[0,1],[2],[10],[5],[4],[3],[9],[6],[7],[8]],facts=[];
    var idx=function(n){for(var i=0;i<prio.length;i++)if(prio[i].indexOf(n)>=0)return i;return -1};
    for(var x=0;x<=10;x++)for(var y=x;y<=10;y++)facts.push({id:"×:"+x+":"+y,op:"mult",eq:x+" × "+y,res:x*y,whole:x*y,fam:Math.min(idx(x),idx(y)),cells:x==y?[[x,y]]:[[x,y],[y,x]],nums:[x,y]});
    facts.forEach(function(f){f.deg=DEG_TAB[f.fam]});
    c.mult={nome:"Multiplicação",facts:facts,
      fams:["×0 e ×1","×2","×10","×5","×4","×3","×9","×6","×7","×8"],
      dicas:["Por 0 dá 0. Por 1 não muda.","Dobro.","Acrescente um zero.","Metade do ×10.","Dobro do dobro.","Dobro mais um grupo.","×10 menos um grupo.","×5 mais um grupo.","Separe em 5 + 2.","Dobro do ×4."]};
  })();
  (function(){
    var prio=[[1],[2],[10],[5],[4],[3],[9],[6],[7],[8]],facts=[];
    var idx=function(n){for(var i=0;i<prio.length;i++)if(prio[i].indexOf(n)>=0)return i;return -1};
    for(var d=1;d<=10;d++)for(var q=0;q<=10;q++)facts.push({id:"÷:"+d+":"+q,op:"div",eq:(d*q)+" ÷ "+d,res:q,whole:d*q,fam:idx(d),cells:[[d-1,q]],nums:[d,q]});
    facts.forEach(function(f){f.deg=DEG_TAB[f.fam]});
    c.div={nome:"Divisão",facts:facts,
      fams:["÷1","÷2","÷10","÷5","÷4","÷3","÷9","÷6","÷7","÷8"],
      dicas:["Dividir por 1 não muda.","Metade.","Tire o zero.","Dobre e tire o zero.","Metade da metade.","Pense: 3 × ? = o número.","Pense: 9 × ? = o número.","Pense: 6 × ? = o número.","Pense: 7 × ? = o número.","Pense: 8 × ? = o número."]};
  })();
  IDX={};
  ORDEM.forEach(function(o){c[o].facts.forEach(function(f,i){f.ordem=i;IDX[f.id]=f})});
  return CAT=c;
}
function porId(id){catalogo();return IDX[id]||null}

/* ---------- utilidades ---------- */
function rng(seed){return function(){seed|=0;seed=seed+0x6D2B79F5|0;var t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function embaralhar(a,rnd){a=a.slice();for(var i=a.length-1;i>0;i--){var j=Math.floor(rnd()*(i+1)),t=a[i];a[i]=a[j];a[j]=t}return a}
function mediana(v){if(!v.length)return null;v=v.slice().sort(function(a,b){return a-b});var m=v.length>>1;return v.length%2?v[m]:(v[m-1]+v[m])/2}

/* ---------- estado ---------- */
/* liberadas: operações abertas ao aluno nesta versão (primeiro corte: só a soma). O portão continua valendo para as demais. */
function novoAluno(o){
  o=o||{};
  return {idade:o.idade||7,ano:o.ano||null,liberadas:o.liberadas||["soma"],fatos:{},aparelhos:{},premios:{},nivelamento:null};
}
function fato(st,id){
  var f=st.fatos[id];
  if(!f)f=st.fatos[id]={s:0,n:0,diasOk:0,ultimoDiaOk:null,boas:0,rev:0,due:null,recent:[],stub:false,atingiu:false,lat:null};
  return f;
}
function estado(st,id){var f=st.fatos[id];return f?f.s:0}
/* ano escolar (1 a 5): o informado, ou o que sai da idade */
function anoDe(st){var a=st.ano||((st.idade||7)-5);return Math.max(1,Math.min(5,Math.round(a)))}
function tetoDe(st,op){return TETO[anoDe(st)][op]}
/* fração dos fatos da operação com degrau <= ate que estão em estado >= minS */
function fracDe(st,op,ate,minS){
  var n=0,ok=0;
  catalogo()[op].facts.forEach(function(f){if(f.deg<=ate){n++;if(estado(st,f.id)>=minS)ok++}});
  return n?ok/n:0;
}
/* último degrau aberto da operação para esta criança */
function degrauAberto(st,op){
  var cur=CURVA[anoDe(st)],teto=tetoDe(st,op),max=NDEG[op]-1,k=Math.min(cur.ini,teto);
  while(k<max){
    if(k+1>teto&&fracDe(st,op,teto,4)<P.GATE)break;   /* além do conteúdo do ano: só com o do ano firme */
    if(fracDe(st,op,k,3)<cur.frac)break;
    k++;
  }
  return k;
}

/* ---------- portões ---------- */
function portoes(st){
  var c=catalogo(),r={};
  /* o portão olha o conteúdo do ano (degraus até o teto): no 1º ano, a subtração abre com as somas até 10 firmes */
  ORDEM.forEach(function(o){
    var teto=tetoDe(st,o),fs=c[o].facts.filter(function(f){return f.deg<=teto}),firm=0;
    fs.forEach(function(f){if(estado(st,f.id)>=4)firm++});
    r[o]={firmes:firm,total:fs.length,pct:fs.length?firm/fs.length:0,teto:teto,degrau:degrauAberto(st,o)};
  });
  ORDEM.forEach(function(o){
    var req=REQ[o];
    r[o].requer=req||null;
    r[o].portaoAberto=!req||(!r[req].bloqueada&&r[req].pct>=P.GATE);
    r[o].liberada=st.liberadas.indexOf(o)>=0;
    r[o].bloqueada=!r[o].portaoAberto||!r[o].liberada;
  });
  return r;
}

/* ---------- meta de tempo (até o primeiro toque, em ms) ---------- */
function metaDe(st){
  var base=anoDe(st)===1?P.META_1ANO:st.idade<=8?P.META_6_8:P.META_9_11,c=catalogo(),lats=[];
  ORDEM.forEach(function(o){c[o].facts.forEach(function(f){var s=st.fatos[f.id];if(s&&s.s>=4&&s.lat!=null)lats.push(s.lat)})});
  if(lats.length<P.PISO_MIN_FATOS)return base;
  lats.sort(function(a,b){return a-b});
  var piso=mediana(lats.slice(0,5)),m=P.PISO_FATOR*piso+P.PISO_MARGEM;
  return Math.max(P.META_MIN,Math.min(P.META_MAX,m));
}

/* ---------- dica ---------- */
function dicaPara(f){
  if(f.stub)return "after";
  if(f.s<=2)return "before";
  if(f.s===3)return "demand";
  return "none";
}

/* ---------- sessão ---------- */
function proximoBloco(st,portoesAgora){
  /* Carga reduzida (pré-requisitos fracos na primeira entrada): 1 a 2 fatos novos por sessão. */
  var cb=CURVA[anoDe(st)].bloco,maxB=st.cargaReduzida?Math.min(2,cb[1]):cb[1],minB=st.cargaReduzida?1:cb[0];
  var c=catalogo(),pt=portoesAgora||portoes(st),aprendendo=0;
  /* só contam os fatos ativos (operação aberta e degrau aberto): os de degraus ainda fechados ficam em pausa */
  ORDEM.forEach(function(o){if(pt[o].bloqueada)return;c[o].facts.forEach(function(f){var e=estado(st,f.id);if((e===1||e===2)&&f.deg<=pt[o].degrau)aprendendo++})});
  if(aprendendo>=P.APRENDENDO_MAX)return [];
  /* primeiro o conteúdo do ano em todas as operações; só depois o que passa do teto */
  var porDeg=CURVA[anoDe(st)].porDegrau;
  for(var passo=0;passo<2;passo++)for(var i=0;i<ORDEM.length;i++){
    var o=ORDEM[i];if(pt[o].bloqueada)continue;
    var lim=passo===0?Math.min(pt[o].degrau,pt[o].teto):pt[o].degrau;
    var pool=c[o].facts.filter(function(f){return f.deg<=lim&&estado(st,f.id)===0}).sort(porDeg?function(a,b){return a.deg-b.deg||a.fam-b.fam||a.ordem-b.ordem}:function(a,b){return a.fam-b.fam||a.deg-b.deg||a.ordem-b.ordem});
    if(!pool.length)continue;
    pool.forEach(function(f){f._g=porDeg?f.deg*100+f.fam:f.fam});
    /* Uma família por vez, na ordem. Dentro dela, sem número repetido entre os fatos do bloco quando a família permite
       (em "Somar zero" ou "×0" todos os fatos têm o mesmo número, então completa até o mínimo mesmo assim).
       Só passa para a família seguinte se a atual tem menos fatos novos do que o mínimo do bloco. */
    var bloco=[],usados={},fams=[];
    pool.forEach(function(f){if(fams.indexOf(f._g)<0)fams.push(f._g)});   /* "família" aqui é família dentro do degrau */
    for(var k=0;k<fams.length&&bloco.length<minB;k++){
      var daFam=pool.filter(function(f){return f._g===fams[k]});
      daFam.forEach(function(f){
        if(bloco.length>=maxB)return;
        var meus=f.nums.filter(function(v,i){return f.nums.indexOf(v)===i});
        if(meus.some(function(v){return usados[v]}))return;
        bloco.push(f);meus.forEach(function(v){usados[v]=1});
      });
      daFam.forEach(function(f){if(bloco.length<minB&&bloco.indexOf(f)<0)bloco.push(f)});   // completa até o mínimo do bloco, sem nunca passar do máximo
    }
    return bloco;
  }
  return [];
}
function iniciarSessao(st,o){
  var dia=o.dia,rnd=o.rnd||Math.random,pt=portoes(st),c=catalogo();
  var vencidas=[];
  ORDEM.forEach(function(op){
    if(pt[op].bloqueada)return;
    c[op].facts.forEach(function(f){
      var s=st.fatos[f.id];
      /* fato de degrau ainda fechado (por exemplo 9 + 9 marcado pelo nivelamento no 1º ano) fica em pausa até o degrau abrir */
      if(s&&s.s>=1&&s.due!=null&&s.due<=dia&&f.deg<=pt[op].degrau)vencidas.push(f);
    });
  });
  vencidas.sort(function(a,b){var x=st.fatos[a.id],y=st.fatos[b.id];return (x.due-y.due)||((y.stub?1:0)-(x.stub?1:0))||(x.s-y.s)});
  var bloco=proximoBloco(st,pt);
  var vagas=Math.max(0,P.TETO_TENT-bloco.length*P.REPS_NOVO-P.REINSERCOES);
  var fila=[];
  /* quem entra é decidido pela prioridade acima; a ordem de apresentação é embaralhada, senão a criança adivinha a próxima conta (0+0, 0+1, 0+2…) */
  embaralhar(vencidas.slice(0,vagas),rnd).forEach(function(f){fila.push({id:f.id,tipo:"revisao"})});
  bloco.forEach(function(f){fila.push({id:f.id,tipo:"novo",rep:0})});
  for(var r=1;r<P.REPS_NOVO;r++)embaralhar(bloco,rnd).forEach(function(f){fila.push({id:f.id,tipo:"novo",rep:r})});
  var aparelho=o.aparelho||"desconhecido";
  return {dia:dia,aparelho:aparelho,aparelhoNovo:(st.aparelhos[aparelho]||0)<P.APARELHO_MIN_SESSOES,meta:metaDe(st),
    fila:fila,semTarefa:fila.length===0,bloco:bloco.map(function(f){return f.id}),att:{},ordemAtt:[],n:0,ms:0,reinseridos:{}};
}
/* Próximo item da fila (com a dica que deve aparecer), ou null quando acabou ou bateu o teto. */
function proximo(st,sess){
  if(sess.n>=P.TETO_TENT||sess.ms>=P.TETO_SEG*1000||!sess.fila.length)return null;
  var it=sess.fila.shift(),f=fato(st,it.id);
  return {id:it.id,tipo:it.tipo,rep:it.rep,dica:dicaPara(f)};
}
/* a: {id, tipo ('revisao'|'novo'|'reinsercao'), ok, resp (número digitado; nulo = "não sei"), t1 (ms até o primeiro toque), total (ms até confirmar), dica ('none'|'before'|'after'|'demand'), contou (bool)} */
function registrar(st,sess,a){
  var f=fato(st,a.id),dia=sess.dia,antes=f.s;
  if(f.s===0){f.s=1;f.due=dia}
  var rapido=a.t1!=null&&a.t1<P.T1_MIN;
  var reg={ok:!!a.ok,t1:a.t1==null||rapido?null:a.t1,rapido:rapido,dica:a.dica||"none",contou:!!a.contou,aparelho:sess.aparelho};
  (sess.log=sess.log||[]).push({fact:a.id,kind:a.tipo||"revisao",ok:reg.ok,answer:a.resp==null?null:a.resp,t1:a.t1==null?null:a.t1,total:a.total!=null?a.total:null,hint:reg.dica,counted:reg.contou,stateBefore:antes});
  f.recent.push(reg);if(f.recent.length>10)f.recent.shift();
  var lista=sess.att[a.id]||(sess.att[a.id]=[],sess.ordemAtt.push(a.id),sess.att[a.id]);
  lista.push(reg);
  sess.n++;sess.ms+=(a.total!=null?a.total:(a.t1||0));
  if(reg.ok){
    f.n++;
    if(f.ultimoDiaOk!==dia){f.diasOk++;f.ultimoDiaOk=dia}
    if(f.s===1)f.s=2;
    if(f.s===2&&f.n>=P.CORRETAS_APRENDENDO&&f.diasOk>=P.DIAS_APRENDENDO){f.s=3;f.atingiu=true;f.boas=0}
    var limpas=f.recent.filter(function(r){return r.ok&&r.t1!=null&&!r.contou&&r.dica!=="before"}).map(function(r){return r.t1});
    f.lat=limpas.length?mediana(limpas):f.lat;
  }else if(!sess.reinseridos[a.id]&&sess.fila.length+sess.n<P.TETO_TENT){
    sess.reinseridos[a.id]=true;sess.fila.push({id:a.id,tipo:"reinsercao"});
  }
}
function concluida(sess){return !sess.fila.length||sess.n>=P.TETO_TENT||sess.ms>=P.TETO_SEG*1000}
function ehChute(sess){
  if(sess.n<P.CHUTE_MIN_TENT)return false;
  var ruins=0,total=0;
  sess.ordemAtt.forEach(function(id){sess.att[id].forEach(function(a){total++;if(!a.ok&&(a.rapido||(a.t1!=null&&a.t1<P.CHUTE_MS)))ruins++})});
  return ruins/total>=P.CHUTE_FRAC;
}
function precisaRevisar(f,dia,s){
  if(s===3||s===2||s===1)f.due=dia+1;
  else if(s===4)f.due=dia+P.REVISOES[Math.min(f.rev,P.REVISOES.length-1)];
  else f.due=dia+P.MADURO;
}
function finalizarSessao(st,sess){
  var dia=sess.dia,promovidos=[],rebaixados=[],c=catalogo();
  sess.ordemAtt.forEach(function(id){
    var f=fato(st,id),atts=sess.att[id],antes=f.s;
    var errou=atts.some(function(a){return !a.ok});
    /* sessão "limpa": sem contar nos dedos, sem dica antes da tentativa e, em provável ou maduro, sem pedir dica (pedir dica é sinal de que o fato ainda não está maduro) */
    var limpa=atts.every(function(a){return !a.contou&&a.dica!=="before"&&!(f.s>=4&&a.dica==="demand")});
    var tempos=atts.filter(function(a){return a.ok&&a.t1!=null}).map(function(a){return a.t1});
    var med=mediana(tempos),noTempo=med!=null&&med<=sess.meta;
    /* acertou, mas só com tempos impossíveis (abaixo de T1_MIN): a sessão não prova nem desmente o fato, não conta e não zera */
    var semTempo=!errou&&!tempos.length&&atts.some(function(a){return a.ok&&a.rapido});
    var acertoRecente=f.recent.length?f.recent.filter(function(r){return r.ok}).length/f.recent.length:0;
    if(errou){
      if(f.s>=4){f.s--;f.boas=0;f.rev=f.s===4?Math.min(f.rev,2):0;rebaixados.push(id);if(f.s<=3&&f.atingiu)f.stub=true}
      else if(f.s===3){f.boas=0;if(f.atingiu)f.stub=true}
      precisaRevisar(f,dia,f.s);
    }else if(f.s===3){
      /* "duas sessões boas seguidas": uma sessão sem erro mas lenta, com dica ou contando zera a sequência.
         O aparelho não pesa: toda sessão conta (APARELHO_MIN_SESSOES = 0). */
      if(!sess.aparelhoNovo&&!semTempo){
        if(limpa&&noTempo&&acertoRecente>=P.ACERTO_MIN){
          f.boas++;
          if(f.boas>=P.SESSOES_BOAS){f.s=4;f.rev=0;f.stub=false;promovidos.push(id)}
        }else f.boas=0;
      }
      precisaRevisar(f,dia,f.s);
    }else if(f.s===4){
      if(semTempo)f.due=dia+1;
      else if(!sess.aparelhoNovo){
        if(limpa&&noTempo){
          f.rev++;
          if(f.rev>=P.REVISOES.length){f.s=5;promovidos.push(id)}
          precisaRevisar(f,dia,f.s);
        }else f.due=dia+1;          /* revisão lenta ou com apoio: confere de novo amanhã, sem avançar o calendário */
      }else precisaRevisar(f,dia,f.s);
    }else if(f.s===5){
      precisaRevisar(f,dia,5);
    }else{
      precisaRevisar(f,dia,f.s);
    }
    if(f.s>antes&&f.s===3&&antes<3&&promovidos.indexOf(id)<0)promovidos.push(id);
  });
  st.aparelhos[sess.aparelho]=(st.aparelhos[sess.aparelho]||0)+1;
  var concl=concluida(sess),chute=ehChute(sess),premio=null;
  if(concl&&!chute&&!sess.semTarefa&&!st.premios[dia]){st.premios[dia]=1;premio={tipo:"pacote",fonte:"turbo",dia:dia}}
  return {concluida:concl,semTarefa:sess.semTarefa,chute:chute,premio:premio,promovidos:promovidos,rebaixados:rebaixados};
}

/* ---------- resumo (painel) ---------- */
function resumo(st){
  var c=catalogo(),pt=portoes(st),r={ops:{},teimosos:[],aparelhos:st.aparelhos,meta:metaDe(st)};
  ORDEM.forEach(function(o){
    var cont={0:0,1:0,2:0,3:0,4:0,5:0};
    c[o].facts.forEach(function(f){var s=st.fatos[f.id];cont[s?s.s:0]++;if(s&&s.stub)r.teimosos.push(f.id)});
    r.ops[o]={estados:cont,degrau:pt[o].degrau,teto:pt[o].teto,firmes:pt[o].firmes,total:pt[o].total,pct:pt[o].pct,bloqueada:pt[o].bloqueada,liberada:pt[o].liberada,portaoAberto:pt[o].portaoAberto};
  });
  return r;
}

/* ---------- nivelamento da primeira entrada (sondagem de fatos) ----------
   Uma sentinela por família (o primeiro fato dela). As famílias estão em ordem de dificuldade, então a sondagem é uma busca binária pela família mais alta que a criança passa.
   Nunca marca fato como dominado (no máximo consolidando) e não abre portão. */
function sentinelas(op){
  var c=catalogo(),r=[];
  c[op].facts.forEach(function(f){if(!r[f.fam])r[f.fam]=f.id});
  return r;
}
function nivelamentoInicio(op,idade){
  var n=catalogo()[op].fams.length;
  return {op:op,n:n,lo:-1,hi:n,resultados:{},itens:0,falhasSeguidas:0,
          palpite:idade<=6?Math.min(1,n-1):Math.min(Math.floor(n/2),n-1)};
}
function nivelamentoProximo(nv){
  if(nv.itens>=P.NIVELAMENTO_MAX||nv.falhasSeguidas>=2||nv.hi-nv.lo<=1)return null;
  var fam=nv.itens===0?nv.palpite:Math.floor((nv.lo+nv.hi)/2);
  if(fam<=nv.lo)fam=nv.lo+1;if(fam>=nv.hi)fam=nv.hi-1;
  return {fam:fam,id:sentinelas(nv.op)[fam]};
}
/* r: 'rapido' (acertou dentro da meta), 'lento' (acertou, passou da meta) ou 'falhou' (errou, "não sei" ou passou de 8 s) */
function nivelamentoRegistrar(nv,fam,r){
  nv.resultados[fam]=r;nv.itens++;
  if(r==="falhou"){nv.hi=Math.min(nv.hi,fam);nv.falhasSeguidas++}
  else{nv.lo=Math.max(nv.lo,fam);nv.falhasSeguidas=0}
}
function classificar(t1,ok,meta){
  if(!ok||t1==null||t1>P.NIVELAMENTO_LENTO_MS)return "falhou";
  return t1<=meta?"rapido":"lento";
}
function nivelamentoAplicar(st,nv,dia,rnd){
  var c=catalogo(),H=nv.lo,j=0,ids=[];rnd=rnd||Math.random;
  if(H>=0){
    /* Revisões espalhadas (NIVELAMENTO_POR_DIA por dia): primeiro as famílias lentas, depois as mais difíceis; dentro de cada família, em ordem embaralhada.
       Na ordem do catálogo a criança revisava 0+0, 0+1, 0+2… por dias seguidos, o que é fácil demais e previsível. */
    var lenta=function(f){return nv.resultados[f.fam]==="lento"?1:0};
    /* só dentro do conteúdo do ano: no 1º ano, passar na sentinela dos dobros (3 + 3) não marca 9 + 9 */
    var teto=tetoDe(st,nv.op);
    var alvos=c[nv.op].facts.filter(function(f){return f.fam<=H&&f.deg<=teto&&estado(st,f.id)===0});
    alvos=embaralhar(alvos,rnd).sort(function(a,b){return lenta(b)-lenta(a)||b.fam-a.fam});
    alvos.forEach(function(f){
      var alvo=nv.resultados[f.fam]==="lento"?2:3,x=fato(st,f.id);
      x.s=alvo;x.atingiu=alvo===3;x.boas=0;x.due=dia+1+Math.floor(j++/P.NIVELAMENTO_POR_DIA);ids.push(f.id);
    });
  }
  st.nivelamento={op:nv.op,dia:dia,resultados:nv.resultados,maisAlta:H};
  return Object.assign({},st.nivelamento,{ids:ids});
}

/* ---------- ponte com o banco (student_turbo_get / student_turbo_save) ---------- */
/* O motor conta dias como números (dias desde 1970-01-01); o banco guarda datas AAAA-MM-DD. */
function diaDe(s){if(s==null)return null;var p=String(s).slice(0,10).split("-");return Math.round(Date.UTC(+p[0],+p[1]-1,+p[2])/86400000)}
function dataDe(n){return n==null?null:new Date(n*86400000).toISOString().slice(0,10)}
/* Resposta de student_turbo_get -> estado do motor. dia = hoje (número); se a figurinha de hoje já saiu, o motor sabe. */
function deBanco(d,dia){
  var st=novoAluno({idade:d.age,ano:d.grade,liberadas:d.unlocked});
  st.aparelhos=Object.assign({},d.devices||{});
  st.nivelamento=d.placement||null;
  st.cargaReduzida=!!(d.placement&&d.placement.pre&&d.placement.pre.falhou);
  st.pularNivelamento=!!d.skip_placement;
  if(d.today&&d.today.pack_given&&dia!=null)st.premios[dia]=1;
  (d.facts||[]).forEach(function(f){
    st.fatos[f.id]={s:f.s,n:f.n||0,diasOk:f.daysOk||0,ultimoDiaOk:diaDe(f.lastOkDay),boas:f.good||0,rev:f.rev||0,due:diaDe(f.due),
      recent:f.recent||[],stub:!!f.stub,atingiu:!!f.reached,lat:f.lat==null?null:f.lat};
  });
  return st;
}
/* Fatos que mudaram -> linhas para student_turbo_save. */
function fatosParaBanco(st,ids){
  var vistos={},r=[];
  ids.forEach(function(id){
    if(vistos[id]||!st.fatos[id])return;vistos[id]=1;
    var f=st.fatos[id];
    r.push({id:id,s:f.s,n:f.n,daysOk:f.diasOk,lastOkDay:dataDe(f.ultimoDiaOk),good:f.boas,rev:f.rev,due:dataDe(f.due),recent:f.recent,lat:f.lat==null?null:Math.round(f.lat),stub:!!f.stub,reached:!!f.atingiu});
  });
  return r;
}
/* Resumo do dia para o cartão da tela inicial, sem alterar o estado. */
function planoDoDia(st,dia,aparelho){
  var s=iniciarSessao(st,{dia:dia,aparelho:aparelho||"desconhecido",rnd:function(){return .5}});
  var rev=s.fila.filter(function(i){return i.tipo==="revisao"}).length,novos=s.bloco.length;
  return {revisoes:rev,novos:novos,semTarefa:s.semTarefa,tentativas:Math.min(P.TETO_TENT,s.fila.length),
          minutos:Math.min(P.TETO_SEG/60,Math.max(1,Math.round((rev*6+novos*45)/60)))};
}
/* O app precisa do nivelamento? Só quem ainda não tem fato nenhum, não fez e os pais não pularam. */
function precisaNivelamento(st){return !st.nivelamento&&!st.pularNivelamento&&Object.keys(st.fatos).length===0}

FC.turbo={P:P,ORDEM:ORDEM,REQ:REQ,DEGRAUS:DEGRAUS,CURVA:CURVA,TETO:TETO,anoDe:anoDe,degrauAberto:degrauAberto,catalogo:catalogo,porId:porId,rng:rng,novoAluno:novoAluno,estado:estado,fato:fato,portoes:portoes,metaDe:metaDe,
  dicaPara:dicaPara,proximoBloco:proximoBloco,iniciarSessao:iniciarSessao,proximo:proximo,registrar:registrar,concluida:concluida,ehChute:ehChute,
  finalizarSessao:finalizarSessao,resumo:resumo,diaDe:diaDe,dataDe:dataDe,deBanco:deBanco,fatosParaBanco:fatosParaBanco,planoDoDia:planoDoDia,precisaNivelamento:precisaNivelamento,
  nivelamento:{sentinelas:sentinelas,inicio:nivelamentoInicio,proximo:nivelamentoProximo,registrar:nivelamentoRegistrar,classificar:classificar,aplicar:nivelamentoAplicar}};
})(typeof window!=="undefined"?window:globalThis);
