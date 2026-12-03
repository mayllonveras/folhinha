/* Página de apresentação (landing.html): animações de scroll e a demonstração do aparelho.
   Nada aqui é necessário para ler a página: sem JS (ou com "reduzir movimento") tudo aparece parado e completo. */
(function(){
"use strict";
var d=document,calmo=window.matchMedia&&matchMedia("(prefers-reduced-motion:reduce)").matches;
function $(s,r){return (r||d).querySelector(s)}
function $$(s,r){return Array.prototype.slice.call((r||d).querySelectorAll(s))}

/* Os botões levam ao app (./?cadastro=1 ou ./?entrar=1) carregando o que veio no endereço: parceiro (?p=), cupom (?cupom=) e campanhas (utm_*).
   Quem trata o parceiro e o cupom é o main.js do app. */
var veio=new URLSearchParams(location.search),leva=[];
veio.forEach(function(v,k){if(/^(p|cupom|utm_[a-z]+)$/.test(k))leva.push(encodeURIComponent(k)+"="+encodeURIComponent(v))});
if(leva.length)$$("a[data-app]").forEach(function(a){a.setAttribute("href",a.getAttribute("href")+"&"+leva.join("&"))});

/* ---------- scroll: --p de 0 a 1 em cada seção marcada, ábaco do topo e barra do celular ---------- */
var secs=$$("[data-scroll]"),contas=$$(".abaco-topo i"),barra=$("#barraCta"),hero=$(".hero"),fecho=$("#fecho"),lidas=-1,pedido=false;
function mede(){
  pedido=false;
  var vh=window.innerHeight,y=window.pageYOffset,total=d.documentElement.scrollHeight-vh;
  if(!calmo)secs.forEach(function(s){
    var r=s.getBoundingClientRect();
    if(r.bottom<-200||r.top>vh+200)return;
    var p=(vh-r.top)/(vh+r.height);
    s.style.setProperty("--p",Math.max(0,Math.min(1,p)).toFixed(4));
  });
  var n=total>0?Math.round(Math.min(1,y/total)*contas.length):0;
  if(n!==lidas){lidas=n;contas.forEach(function(b,i){b.classList.toggle("lida",i<n)})}
  if(barra){
    var passou=hero.getBoundingClientRect().bottom<vh*.35,noFim=fecho.getBoundingClientRect().top<vh*.7;
    barra.classList.toggle("on",passou&&!noFim);
  }
}
function pede(){if(!pedido){pedido=true;requestAnimationFrame(mede)}}
window.addEventListener("scroll",pede,{passive:true});window.addEventListener("resize",pede);mede();

/* ---------- entrada ao rolar ---------- */
/* irmãos que entram juntos ganham um pequeno atraso em escada */
$$(".rv").forEach(function(el){
  var irm=$$(":scope > .rv",el.parentNode),i=irm.indexOf(el);
  if(i>0)el.style.setProperty("--d",(i*.09).toFixed(2)+"s");
});
$$(".casa.cola img").forEach(function(im,i){im.style.setProperty("--d",(i*.12).toFixed(2)+"s")});
var alvos=$$(".rv,.pagina,.painel,.fecho-arte");
if("IntersectionObserver" in window){
  var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add("viu");io.unobserve(e.target)}})},{rootMargin:"0px 0px -12% 0px",threshold:.12});
  alvos.forEach(function(a){io.observe(a)});
  /* passos do dia: o que está no meio da tela manda no aparelho */
  var fone=$("#passoFone"),passos=$$(".passo");
  var ip=new IntersectionObserver(function(es){es.forEach(function(e){
    if(!e.isIntersecting)return;
    passos.forEach(function(p){p.classList.toggle("on",p===e.target)});
    fone.setAttribute("data-passo",e.target.getAttribute("data-n"));
  })},{rootMargin:window.matchMedia&&matchMedia("(max-width:760px)").matches?"-74% 0px -18% 0px":"-46% 0px -46% 0px"});   // no celular o aparelho fica preso no alto e o texto passa embaixo
  passos.forEach(function(p){ip.observe(p)});passos[0].classList.add("on");
}else{alvos.forEach(function(a){a.classList.add("viu")});$$(".passo").forEach(function(p){p.classList.add("on")})}

/* ---------- demonstração da abertura: três contas, dia fechado, pacotinho ---------- */
var demo=$("#demo");
if(demo&&!calmo){
  var folha=$(".tl-folha",demo),res=$(".tl-res",demo),conta=$("#dConta"),resp=$("#dResp"),rel=$("#dRel"),bolas=$$("#dFio i"),teclas=$$(".teclas b",folha);
  var LISTA=[["7 × 8 =","56"],["63 ÷ 9 =","7"],["45 + 38 =","83"]],seg=41,visivel=true;
  function espera(ms){return new Promise(function(ok){setTimeout(ok,ms)})}
  function tecla(c){var t=teclas.filter(function(b){return b.textContent===c})[0];if(t){t.classList.add("aperta");setTimeout(function(){t.classList.remove("aperta")},170)}}
  function relogio(){rel.textContent=Math.floor(seg/60)+":"+("0"+seg%60).slice(-2)}
  if("IntersectionObserver" in window)new IntersectionObserver(function(es){visivel=es[0].isIntersecting}).observe(demo);
  (async function roda(){
    for(;;){
      seg=41;relogio();res.classList.remove("on");folha.classList.add("on");
      bolas.forEach(function(b,i){b.className=i<7?"s":""});
      for(var i=0;i<LISTA.length;i++){
        conta.textContent=LISTA[i][0];resp.textContent="";resp.className="resp";
        await espera(900);
        for(var j=0;j<LISTA[i][1].length;j++){var c=LISTA[i][1][j];tecla(c);resp.textContent+=c;resp.className="resp cheio";seg+=2;relogio();await espera(430)}
        tecla("OK");await espera(220);
        resp.className="resp cheio ok";bolas[7+i].className="s pulo";
        (function(b){setTimeout(function(){b.classList.remove("pulo")},380)})(bolas[7+i]);
        seg+=3;relogio();await espera(820);
      }
      folha.classList.remove("on");res.classList.add("on");
      await espera(4600);
      while(!visivel||d.hidden)await espera(600);   // fora da tela: espera no resultado, sem gastar bateria
    }
  })();
}else if(demo){$(".tl-folha",demo).classList.remove("on");$(".tl-res",demo).classList.add("on")}
})();
