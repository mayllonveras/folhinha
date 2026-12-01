/* Ponto de entrada: /adm abre a administração; link com ?aluno=CÓDIGO abre a área do aluno; sem isso, o painel dos adultos.
   No app instalado (sem ?aluno), um aparelho de aluno volta direto para o aluno dele. */
(function(){
"use strict";
if("serviceWorker" in navigator){window.addEventListener("load",function(){navigator.serviceWorker.register("sw.js").catch(function(){})})}
function ls(k,v){try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v)}catch(e){return null}}
(async function(){
  if(/^\/adm\/?$/.test(location.pathname)){FC.adminApp();return}
  /* Link de cupom (?cupom=CÓDIGO, gerado no /adm): guarda o código, tira do endereço e a área dos pais aplica depois de entrar ou cadastrar. */
  var cup=new URLSearchParams(location.search).get("cupom");
  if(cup!==null){
    cup=cup.trim().toUpperCase();if(/^[A-Z0-9-]{3,30}$/.test(cup))ls("fc_cupom",cup);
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
