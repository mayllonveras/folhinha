/* Página de apresentação (landing.html, em /conheca): ligação com o app, preços iguais aos da tela Planos e o que não se pode prometer.
   Rodar com: node testes/landing.test.js */
const fs=require("fs"),path=require("path"),root=path.join(__dirname,".."),rd=f=>fs.readFileSync(path.join(root,f),"utf8");
const html=rd("landing.html"),css=rd("landing.css"),js=rd("landing.js"),idx=rd("index.html"),ad=rd("adult.js"),vercel=JSON.parse(rd("vercel.json"));
let falhas=0;const ok=(c,m)=>{if(!c){falhas++;console.log("  FALHA",m)}};
const texto=html.replace(/<script[\s\S]*?<\/script>/g,"").replace(/<[^>]+>/g," ");

try{new Function(js)}catch(e){ok(false,"landing.js tem erro de sintaxe: "+e.message)}
/* rota e arquivos */
ok(vercel.rewrites.some(r=>r.source==="/conheca"&&r.destination==="/landing.html"),"vercel.json serve a página em /conheca");
ok(/href="landing\.css"/.test(html)&&/src="landing\.js"/.test(html),"a página carrega o próprio CSS e JS");
(html.match(/(?:src|href|poster)="([^"#?:]+\.(?:webp|svg|png|jpg|mp4|vtt|css|js))"/g)||[]).forEach(a=>{
  const f=/"([^"]+)"/.exec(a)[1];ok(fs.existsSync(path.join(root,f)),"arquivo citado existe: "+f);
});

/* botões: todos levam ao app, e a maioria ao cadastro */
const apps=html.match(/<a [^>]*data-app[^>]*>/g)||[];
ok(apps.length>=8,"há botões de ação ao longo da página: "+apps.length);
ok(apps.every(a=>/href="\.\/\?(cadastro|entrar)=1"/.test(a)),"todo botão do app aponta para ./?cadastro=1 ou ./?entrar=1");
ok(apps.filter(a=>/cadastro/.test(a)).length>=6,"o cadastro se repete em cada seção");
ok(/\(p\|cupom\|utm_/.test(js),"os botões carregam parceiro, cupom e utm do endereço");
ok(/\(cadastro\|entrar\)/.test(ad)&&/showAuth\(deLp&&deLp\[1\]==="cadastro"\?"reg":"login"\)/.test(ad),"o app abre na aba Cadastrar com ?cadastro=1");

/* index.html: visitante novo vai para /conheca; quem tem destino certo fica no app */
const m=/<script>\s*\/\* Visitante novo[\s\S]*?<\/script>/.exec(idx);
ok(m,"index.html tem o desvio para a apresentação");
if(m){
  const code=m[0].replace(/<\/?script>/g,"");
  function visita(o){
    let foi=null;const mem=Object.assign({},o.ls||{}),keys=()=>Object.keys(mem);
    const localStorage={getItem:k=>k in mem?mem[k]:null,setItem:(k,v)=>{mem[k]=String(v)},key:i=>keys()[i],get length(){return keys().length}};
    const location={pathname:o.path||"/",search:o.q||"",hash:o.hash||"",replace:u=>{foi=u}};
    new Function("localStorage","location","navigator","matchMedia",code)(localStorage,location,{standalone:!!o.app},()=>({matches:!!o.app}));
    return foi;
  }
  ok(visita({})==="/conheca","visitante novo em / vai para /conheca");
  ok(visita({q:"?p=ABCD"})==="/conheca?p=ABCD","link de parceiro passa pela apresentação, com o código");
  ok(visita({q:"?cupom=VOLTA10&utm_source=insta"})==="/conheca?cupom=VOLTA10&utm_source=insta","cupom e utm seguem juntos");
  ok(visita({q:"?aluno=ABC-123"})===null,"link de aluno fica no app");
  ok(visita({q:"?cadastro=1"})===null&&visita({q:"?entrar=1&p=ABCD"})===null,"os botões da apresentação ficam no app");
  ok(visita({q:"?pagamento=ok"})===null&&visita({q:"?code=xyz"})===null,"volta do pagamento e link de e-mail ficam no app");
  ok(visita({hash:"#access_token=x&type=recovery"})===null,"link de nova senha fica no app");
  ok(visita({path:"/adm"})===null&&visita({path:"/parceiro"})===null,"/adm e /parceiro ficam no app");
  ok(visita({ls:{"sb-abc-auth-token":"{}"}})===null,"quem está logado fica no app");
  ok(visita({ls:{fc_conta:"1"}})===null,"quem já entrou neste aparelho fica no app, mesmo depois de sair");
  ok(visita({ls:{fc_last_student:"ABC123"}})===null,"aparelho de aluno fica no app");
  ok(visita({app:true})===null,"app instalado fica no app");
}

/* preços e limites: os mesmos da tela Planos (adult.js) */
ok(/plan==="mensal"\?24\.9:199/.test(ad),"adult.js ainda tem os preços 24,90 e 199 (se mudarem, mude a página)");
ok(/R\$ 24,90/.test(texto)&&/R\$ 199/.test(texto)&&/R\$ 16,58/.test(texto),"a página mostra 24,90, 199 e 16,58 por mês");
ok(Math.round(100-100*199/(12*24.9))===33&&/33% de desconto/.test(texto),"o desconto do anual é 33%");
ok(199/365<.55&&/R\$ 0,55 por dia/.test(texto),"a conta por dia está certa");
ok(/14 dias de VIP/.test(texto)&&/sem cartão/i.test(texto),"o teste de 14 dias sem cartão aparece");
ok(/2 folhas por dia/.test(texto)&&/Até 4 crianças/.test(texto),"limites do Grátis e do VIP");

/* comunicação honesta (docs/COMUNICACAO-CIENTIFICA-TURBO.md) */
[/cientificamente comprovad[oa]\b(?!\?)/i,/eficácia comprovada/i,/kumon/i,/soroban/i,/discalculia/i,/IA adaptativa/i,/melhora as notas/i,/em \d+ dias seu filho/i].forEach(r=>ok(!r.test(texto),"não promete: "+r));
ok(/baseada em pesquisas/.test(texto)&&/[Nn]ão substitui avaliação profissional/.test(texto),"rodapé honesto presente");
ok(!/—/.test(texto),"sem travessão no texto");

/* acessível e leve */
ok(/prefers-reduced-motion:reduce/.test(css)&&/prefers-reduced-motion:reduce/.test(js),"respeita reduzir movimento");
ok(!/<img (?![^>]*alt=)/.test(html),"toda imagem tem alt");
ok((html.match(/<h1/g)||[]).length===1,"um h1 só");
console.log(falhas?"\n"+falhas+" falha(s)":"landing: tudo certo");process.exit(falhas?1:0);
