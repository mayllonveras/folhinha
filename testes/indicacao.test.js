/* Link de parceiro (FC.indica em core.js): vale o último link aberto antes do cadastro, por 60 dias, e o cupom acompanha o parceiro.
   Rodar com: node testes/indicacao.test.js */
const fs=require("fs"),path=require("path"),vm=require("vm");
const root=path.join(__dirname,".."),rd=f=>fs.readFileSync(path.join(root,f),"utf8");
global.window=global;global.addEventListener=function(){};global.removeEventListener=function(){};
global.document={addEventListener(){},querySelector(){return null},querySelectorAll(){return[]},body:{classList:{remove(){}}}};
global.navigator={};global.location={search:"",hash:"",origin:"",pathname:""};global.localStorage={};
global.supabase={createClient(){return{auth:{}}}};global.APP_CONFIG={SUPABASE_URL:"x",SUPABASE_ANON_KEY:"y"};global.matchMedia=()=>({matches:false});
global.history={state:null,pushState(){},replaceState(){},back(){},forward(){}};
vm.runInThisContext(rd("core.js"),{filename:"core.js"});
const I=global.FC.indica;let falhas=0;const ok=(c,m)=>{if(!c){falhas++;console.log("  FALHA",m)}};
function loja(ini){const m=Object.assign({},ini||{});return{m,getItem:k=>k in m?m[k]:null,setItem:(k,v)=>{m[k]=String(v)},removeItem:k=>{delete m[k]}}}
const DIA=864e5,T0=1e12;

/* validade */
ok(I.DIAS===60,"a validade do clique é de 60 dias");
let s=loja();
ok(I.pendente(s,T0)==="","sem clique não há parceiro");
I.clique(s,"AAAA22",T0);
ok(I.pendente(s,T0+DIA)==="AAAA22","o clique vale no dia seguinte");
ok(I.pendente(s,T0+60*DIA)==="AAAA22","o clique vale até o 60º dia");
ok(I.pendente(s,T0+60*DIA+1)===""&&!("fc_parceiro" in s.m)&&!("fc_parceiro_em" in s.m),"passados 60 dias o clique some do aparelho");

/* último link vence */
s=loja();I.clique(s,"AAAA22",T0);I.clique(s,"BBBB33",T0+50*DIA);
ok(I.pendente(s,T0+100*DIA)==="BBBB33","o segundo link substitui o primeiro e o prazo recomeça");

/* cupom acompanha o parceiro */
s=loja();
ok(I.clique(s,"AAAA22",T0)===true,"sem cupom guardado, o cupom do parceiro pode entrar");
I.cupomDoParceiro(s,"CUPOMA");
ok(s.m.fc_cupom==="CUPOMA","cupom do parceiro A guardado");
ok(I.clique(s,"BBBB33",T0+DIA)===true&&!("fc_cupom" in s.m),"o link de B tira o cupom de A");
I.cupomDoParceiro(s,"CUPOMB");
ok(s.m.fc_cupom==="CUPOMB"&&I.pendente(s,T0+2*DIA)==="BBBB33","indicação e cupom ficam do mesmo parceiro");
ok(I.clique(s,"CCCC44",T0+3*DIA)===true&&!("fc_cupom" in s.m)&&!("fc_cupom_parceiro" in s.m),"parceiro sem cupom não herda o cupom do anterior");

/* cupom de link explícito tem preferência */
s=loja();I.cupomDeLink(s,"NATAL");
ok(I.clique(s,"AAAA22",T0)===false&&s.m.fc_cupom==="NATAL","com cupom de link explícito, o do parceiro não entra");
s=loja();I.clique(s,"AAAA22",T0);I.cupomDoParceiro(s,"CUPOMA");I.cupomDeLink(s,"NATAL");
ok(I.clique(s,"BBBB33",T0+DIA)===false&&s.m.fc_cupom==="NATAL","cupom explícito que veio depois do parceiro também fica");
s=loja();I.clique(s,"AAAA22",T0);I.cupomDoParceiro(s,"CUPOMA");I.cupomDeLink(s,"CUPOMA");
ok(I.clique(s,"BBBB33",T0+DIA)===false&&s.m.fc_cupom==="CUPOMA","o mesmo código vindo por link explícito passa a ser explícito");

/* vencimento leva junto o cupom do parceiro, mas não o explícito */
s=loja();I.clique(s,"AAAA22",T0);I.cupomDoParceiro(s,"CUPOMA");
ok(I.pendente(s,T0+61*DIA)===""&&!("fc_cupom" in s.m),"clique vencido leva o cupom do parceiro");
s=loja();I.cupomDeLink(s,"NATAL");I.clique(s,"AAAA22",T0);
ok(I.pendente(s,T0+61*DIA)===""&&s.m.fc_cupom==="NATAL","clique vencido não mexe em cupom de link explícito");

/* cliques antigos e casos estranhos */
s=loja({fc_parceiro:"AAAA22"});
ok(I.pendente(s,T0)==="AAAA22"&&Number(s.m.fc_parceiro_em)===T0,"clique de antes da validade: o prazo conta a partir de agora");
ok(I.pendente(s,T0+61*DIA)==="","e vence 60 dias depois");
s=loja({fc_parceiro:"AAAA22",fc_parceiro_em:String(T0+5*DIA)});
ok(I.pendente(s,T0)==="AAAA22"&&Number(s.m.fc_parceiro_em)===T0,"data no futuro (relógio mexido) é corrigida para agora");
s=loja({fc_parceiro:"x<y>",fc_parceiro_em:String(T0)});
ok(I.pendente(s,T0)===""&&!("fc_parceiro" in s.m),"código inválido é descartado");
ok(I.pendente(null,T0)===""&&I.clique(null,"AAAA22",T0)===true,"armazenamento bloqueado não derruba a página");

/* a tela usa essas regras */
const main=rd("main.js"),ad=rd("adult.js"),pa=rd("parceiro.js");
ok(/FC\.indica\.clique\(L,par,Date\.now\(\)\)/.test(main)&&/FC\.indica\.cupomDoParceiro\(/.test(main)&&/FC\.indica\.cupomDeLink\(/.test(main),"main.js trata ?p= e ?cupom= pelo FC.indica");
ok(!/ls\("fc_(parceiro|cupom)",/.test(main),"main.js não grava parceiro nem cupom por fora");
ok(/function parceiroPendente\(\)\{.*FC\.indica\.pendente\(/.test(ad),"o cadastro só manda parceiro com clique dentro da validade");
ok(/removeItem\("fc_parceiro_em"\)/.test(ad)&&/removeItem\("fc_cupom_parceiro"\)/.test(ad),"cadastro e uso do cupom limpam as marcas");
ok(pa.indexOf("em até "+I.DIAS+" dias")>0&&/vale o último link aberto/.test(pa),"os termos do parceiro dizem a mesma regra");

console.log(falhas?falhas+" falha(s)":"indicacao: ok");process.exit(falhas?1:0);
