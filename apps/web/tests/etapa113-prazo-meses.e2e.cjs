// Cliente escolhe quantos meses paga (v1.137.0, decisão #319): compra, renovação, SDR e desconto por prazo definido pelo Super Admin.
// Requer: app em :3005 e Postgres com seed (plano Individual com preço, plano SDR com preço). Uso: node apps/web/tests/etapa113-prazo-meses.e2e.cjs
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const suf = Date.now().toString().slice(-6);
let ipN = 0;
const post = async (url, corpo) => {
  const r = await fetch(BASE + url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.113.${suf.slice(-3)}.${++ipN}` }, body: JSON.stringify(corpo) });
  return { status: r.status, corpo: await r.json().catch(() => ({})) };
};
(async () => {
  const PL = sql(`select id from "Plano" where slug='individual'`);
  const SDR = sql(`select id from "Plano" where categoria='SDR' limit 1`);
  const ant = sql(`select "precoAtual"||'|'||array_to_string("descontosPrazo",',') from "Plano" where id='${PL}'`);
  const antSdr = sql(`select "precoAtual"||'|'||array_to_string("descontosPrazo",',') from "Plano" where id='${SDR}'`);
  sql(`update "Plano" set "precoAtual"=2990, "descontosPrazo"='{10,15,20}' where id='${PL}'`);
  sql(`update "Plano" set "precoAtual"=5000, "descontosPrazo"='{10,0,20}', visivel=true where id='${SDR}'`);
  const b = await chromium.launch();
  const EMAILS = [];
  const pedido = async (meses, qtd = 1) => {
    const email = `t113-${suf}-${EMAILS.length}@x.com`; EMAILS.push(email);
    const r = await post('/api/pedidos', { planoId: PL, nome: 'Teste 113', email, whatsapp: '11988887777', quantidade: qtd, ...(meses ? { meses } : {}), forma: 'PIX' });
    return { ...r, linha: sql(`select valor||'|'||"prazoDias" from "Pedido" where email='${email}' order by "criadoEm" desc limit 1`) };
  };
  try {
    // ===== 1. Compra do plano mensal =====
    let r = await pedido(null);
    ok('Sem escolher prazo: 1 mês pelo preço do plano (R$ 29,90, 31 dias)', r.linha === '2990|31', r.linha);
    r = await pedido(1);
    ok('1 mês: R$ 29,90, 31 dias', r.linha === '2990|31', r.linha);
    r = await pedido(3);
    ok('3 meses com 10%: 29,90 × 3 − 10% = R$ 80,73, 93 dias', r.linha === '8073|93', r.linha);
    ok('Nome do pedido cita o prazo', /3 meses/.test(r.corpo.plano || ''), r.corpo.plano);
    r = await pedido(6);
    ok('6 meses com 15%: R$ 152,49, 186 dias', r.linha === '15249|186', r.linha);
    r = await pedido(12);
    ok('12 meses com 20%: R$ 287,04, 365 dias', r.linha === '28704|365', r.linha);
    r = await pedido(3, 2);
    // 2 números = 29,90 + 26,91 = 56,81; × 3 − 10% = 153,39
    ok('3 meses com 2 números de WhatsApp: R$ 153,39', r.linha === '15339|93', r.linha);
    r = await pedido(5);
    ok('Prazo fora das opções é recusado', r.status === 503 || r.status === 400, `${r.status} ${r.corpo.erro || ''}`);
    r = await pedido(24);
    ok('24 meses também é recusado', r.status === 503 || r.status === 400, String(r.status));
    // Sem desconto definido: preço × meses
    sql(`update "Plano" set "descontosPrazo"='{0,0,0}' where id='${PL}'`);
    r = await pedido(3);
    ok('Sem desconto definido: R$ 29,90 × 3 = R$ 89,70', r.linha === '8970|93', r.linha);
    sql(`update "Plano" set "descontosPrazo"='{10,15,20}' where id='${PL}'`);

    // ===== 2. Renovação (link do cliente) =====
    const EMP = sql(`select e.id from "Empresa" e join "Usuario" u on u."empresaId"=e.id where u.email='usuario@disparopro.com.br'`);
    sql(`update "Empresa" set "tokenRenovacao"='tok-113-${suf}', "planoId"='${PL}' where id='${EMP}'`);
    const rn = await post('/api/renovacao', { token: `tok-113-${suf}`, planoId: PL, quantidade: 1, meses: 6, forma: 'PIX' });
    const ln = sql(`select valor||'|'||"prazoDias"||'|'||renovacao from "Pedido" where "empresaId"='${EMP}' order by "criadoEm" desc limit 1`);
    ok('Renovação por 6 meses: R$ 152,49, 186 dias', rn.status === 200 && ln === '15249|186|true', `${rn.status} ${ln}`);

    // ===== 3. SDR =====
    const sdrPedido = async (meses) => {
      const email = `t113-sdr-${suf}-${meses}@x.com`; EMAILS.push(email);
      const q = await post('/api/sdr/pedido', { modo: 'novo', nome: 'Teste SDR 113', email, whatsapp: '11988887777', tipoConta: 'INDIVIDUAL', meses, forma: 'PIX' });
      return { ...q, linha: sql(`select valor||'|'||"prazoDias" from "Pedido" where email='${email}' order by "criadoEm" desc limit 1`) };
    };
    let q = await sdrPedido(1);
    ok('SDR 1 mês: R$ 50,00, 30 dias', q.linha === '5000|30', `${q.status} ${q.linha} ${q.corpo.erro || ''}`);
    q = await sdrPedido(3);
    ok('SDR 3 meses com 10%: R$ 135,00, 90 dias', q.linha === '13500|90', q.linha);
    q = await sdrPedido(6);
    ok('SDR 6 meses sem desconto: R$ 300,00, 180 dias', q.linha === '30000|180', q.linha);

    // ===== 4. Tela de pagamento (popup Planos) =====
    const c = await b.newContext({ viewport: { width: 1440, height: 1000 } }); const p = await c.newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' });
    await p.click('button:has-text("Planos")'); await espera(800);
    await p.locator('[aria-label="Planos"] article:has-text("Individual")').first().locator('[data-parte=botao]').click(); await espera(500);
    ok('Pagamento tem o seletor "Prazo" com 1, 3, 6 e 12 meses', (await p.locator('#ck-prazo option').allInnerTexts()).length === 4);
    await p.selectOption('#ck-prazo', '3'); await espera(200);
    const tela = await p.locator('body').innerText();
    ok('Escolhendo 3 meses o resumo mostra R$ 80,73 por 3 meses', /80,73 por 3 meses/.test(tela));
    await p.screenshot({ path: '/tmp/etapa113-checkout.png' });
    await c.close();

    // ===== 5. Super Admin define o desconto por prazo =====
    const c2 = await b.newContext({ viewport: { width: 1440, height: 1100 } }); const a = await c2.newPage();
    await a.goto(BASE + '/login', { waitUntil: 'networkidle' });
    await a.fill('#email', 'superadmin@disparopro.com.br'); await a.fill('#senha', 'Super@12345678'); await a.click('button[type=submit]'); await a.waitForURL('**/dashboard');
    await a.goto(BASE + '/planos', { waitUntil: 'networkidle' });
    await a.locator('tr:has-text("29,90")').filter({ hasText: 'Editar' }).first().locator('button:has-text("Editar")').click(); await espera(500);
    ok('Editor do plano tem os descontos de 3, 6 e 12 meses', (await a.locator('[data-testid=desconto-prazo]').count()) === 1 && (await a.locator('#f-prazo3').inputValue()) === '10');
    await a.fill('#f-prazo3', '12'); await a.locator('button:has-text("Salvar")').first().click(); await espera(1500);
    ok('Desconto de 3 meses salvo (12%)', sql(`select "descontosPrazo"[1] from "Plano" where id='${PL}'`) === '12');
    await c2.close();
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 300)); }
  finally {
    for (const e of EMAILS) { sql(`delete from "Usuario" where email='${e}'`); sql(`delete from "Pedido" where email='${e}'`); }
    sql(`delete from "Pedido" where email like 't113-%'`);
    const [pr, ds] = ant.split('|'); const [pr2, ds2] = antSdr.split('|');
    sql(`update "Plano" set "precoAtual"=${pr || 'null'}, "descontosPrazo"='{${ds || '0,0,0'}}' where id='${PL}'`);
    sql(`update "Plano" set "precoAtual"=${pr2 || 'null'}, "descontosPrazo"='{${ds2 || '0,0,0'}}' where id='${SDR}'`);
    sql(`update "Empresa" set "tokenRenovacao"=null where "tokenRenovacao" like 'tok-113-%'`);
    await b.close();
  }
  console.log(res.join('\n'));
})();
