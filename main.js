/* Ponto de entrada: /adm abre a administração; link com ?aluno=CÓDIGO abre a área do aluno; sem isso, o painel dos adultos.
   No app instalado (sem ?aluno), um aparelho de aluno volta direto para o aluno dele. */
(function(){
"use strict";
if("serviceWorker" in navigator){window.addEventListener("load",function(){navigator.serviceWorker.register("sw.js").catch(function(){})})}
function ls(k,v){try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v)}catch(e){return null}}
(async function(){
  if(/^\/adm\/?$/.test(location.pathname)){FC.adminApp();return}
  if(/^\/parceiro\/?$/.test(location.pathname)){FC.partnerApp();return}
  /* Link de parceiro (?p=CÓDIGO): guarda o código, tira do endereço e o cadastro grava de qual parceiro a conta veio (adult.js, signUp).
     Vale o último link aberto, por 60 dias, e o cupom acompanha o parceiro (FC.indica, em core.js). */
  var L=null;try{L=localStorage}catch(e){}
  FC.indica.pendente(L,Date.now());   // clique vencido sai daqui, com o cupom que ele trouxe
  var par=new URLSearchParams(location.search).get("p");
  if(par!==null){
    par=par.trim().toUpperCase();
    if(/^[A-Z0-9]{4,20}$/.test(par)){
      /* o parceiro pode ter um cupom que o link aplica; um link de cupom explícito tem preferência */
      if(FC.indica.clique(L,par,Date.now())){
        try{var pr=await FC.sb.rpc("partner_public",{p_code:par});if(pr.data&&pr.data.cupom&&!ls("fc_cupom"))FC.indica.cupomDoParceiro(L,pr.data.cupom)}catch(e){}
      }
    }
    try{var up=new URL(location.href);up.searchParams.delete("p");history.replaceState(null,"",up.pathname+up.search+up.hash)}catch(e){}
  }
  /* Link de cupom (?cupom=CÓDIGO, gerado no /adm): guarda o código, tira do endereço e a área dos pais aplica depois de entrar ou cadastrar. */
  var cup=new URLSearchParams(location.search).get("cupom");
  if(cup!==null){
    cup=cup.trim().toUpperCase();if(/^[A-Z0-9-]{3,30}$/.test(cup))FC.indica.cupomDeLink(L,cup);
    try{var u=new URL(location.href);u.searchParams.delete("cupom");history.replaceState(null,"",u.pathname+u.search+u.hash)}catch(e){}
  }
  var code=new URLSearchParams(location.search).get("aluno");
  if(code){code=FC.normCode(code);ls("fc_last_student",code);FC.studentApp(code);return}
  var last=ls("fc_last_student");
  if(FC.isStandalone()&&last&&ls("fc_tok_"+last)){
    var s=await FC.sb.auth.getSession();
    if(!s.data.session){FC.studentApp(last);return}
  }
  FC.adultApp();
})();
})();
