// Teste de ponta a ponta da decisão #213: todo lead importado é testado no WhatsApp; só os válidos entram.
// Roda com o worker de teste em modo simulado (VERIFICACAO_WHATSAPP_SIMULADA=1: número terminado em 0 NÃO tem WhatsApp).
// Uso: node apps/web/tests/etapa50-validacao-whatsapp.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const EMAIL = "email='usuario@disparopro.com.br'";
const limpar = () => { sql(`delete from "Lead" where nome like 'T49 %'`); sql(`delete from "ImportacaoLeads" where "donoId" in (select id from "Usuario" where ${EMAIL})`); sql(`delete from "NumeroWhatsapp" where telefone like '55119949%'`); };
(async () => {
  limpar(); sql(`delete from "WhatsappSessao" where "usuarioId" in (select id from "Usuario" where ${EMAIL}) and creds is null`);
  const b = await chromium.launch();
  try {
    const c = await b.newContext({ viewport: { width: 800, height: 1000 } }); const p = await c.newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.fill('#email', 'usuario@disparopro.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/leads'); await espera(1000);
    const colar = 'T49 Com Zap Um; 11 99494-0001\nT49 Sem Zap; 11 99494-0010\nT49 Com Zap Dois; 11 99494-0002';

    // 1) WhatsApp desconectado: a importação é bloqueada e nada é criado
    await p.fill('#bulk', colar); await p.click('button:has-text("Salvar leads colados")'); await espera(1500);
    const txt = await p.locator('[data-testid=resultado-leads]').innerText().catch(() => '');
    ok('Sem WhatsApp conectado: importação bloqueada com aviso', /Conecte o seu WhatsApp/.test(txt), txt);
    ok('Sem WhatsApp conectado: nenhum lead criado', sql(`select count(*) from "Lead" where nome like 'T49 %'`) === '0');

    // 2) Conectado: testa, importa só quem tem WhatsApp e informa a contagem
    sql(`insert into "WhatsappSessao"(id,"usuarioId",status,"atualizadoEm") select id,id,'CONECTADO',now() from "Usuario" where ${EMAIL} on conflict (id) do update set status='CONECTADO'`);
    await p.goto(BASE + '/leads'); await espera(800);
    await p.fill('#bulk', colar); await p.click('button:has-text("Salvar leads colados")');
    await p.locator('[data-testid=importacao-relatorio]').waitFor({ timeout: 25000 });
    const rel = await p.locator('[data-testid=importacao-resumo]').innerText();
    ok('Relatório informa 2 importados e 1 sem WhatsApp', rel.includes('2 leads importados') && /1 sem WhatsApp/.test(rel), rel);
    ok('Só os números com WhatsApp viraram lead', sql(`select string_agg(nome,',' order by nome) from "Lead" where nome like 'T49 %'`) === 'T49 Com Zap Dois,T49 Com Zap Um');
    ok('Lead guarda a data da verificação', sql(`select count(*) from "Lead" where nome like 'T49 %' and "whatsappVerificadoEm" is not null`) === '2');
    ok('Número testado fica em cache (30 dias)', sql(`select count(*) from "NumeroWhatsapp" where telefone like '55119949%'`) === '3');

    // 3) Quem ficou de fora pode ser baixado em planilha
    const href = await p.locator('[data-testid=baixar-sem-whatsapp]').getAttribute('href');
    const r = await c.request.get(BASE + href);
    const csv = await r.text();
    ok('Planilha dos sem WhatsApp baixa e traz o número', r.ok() && csv.includes('99494-0010') || csv.includes('5511994940010'), csv.slice(0, 80));
    await p.screenshot({ path: `${OUT}/etapa49-relatorio.png` });

    // 4) Limite de 2.000 linhas por importação
    const muitos = Array.from({ length: 2001 }, (_, i) => `T49 N${i}; 1199${String(1000000 + i).padStart(7, '0')}`).join('\n');
    await p.fill('#bulk', muitos); await p.click('button:has-text("Salvar leads colados")'); await espera(2000);
    const t2 = await p.locator('[data-testid=resultado-leads]').innerText().catch(() => '');
    ok('Acima de 2.000 linhas é recusado', /Máximo de 2\.000/.test(t2), t2);
  } finally { limpar(); sql(`delete from "WhatsappSessao" where "usuarioId" in (select id from "Usuario" where ${EMAIL}) and creds is null`); await b.close(); }
  console.log(res.join('\n')); console.log(`Resultado: ${res.filter((x) => x.startsWith('PASSOU')).length} passaram, ${res.filter((x) => x.startsWith('FALHOU')).length} falharam`);
})();
