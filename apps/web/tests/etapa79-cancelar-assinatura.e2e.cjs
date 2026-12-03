// Teste do item A3 do Módulo 3: cancelar um pedido de cobrança automática cancela a assinatura no Asaas
// (só quando ela nunca foi ligada a uma conta); com o Asaas fora do ar o pedido cancela e o aviso aparece.
// Requer: site em http://localhost:3005 com ASAAS_URL=http://127.0.0.1:4010; Postgres com seed.
// Uso: node apps/web/tests/etapa79-cancelar-assinatura.e2e.cjs
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const falso = require('./asaas-falso.cjs');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const suf = Date.now().toString().slice(-6);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, v = 60) => { for (let i = 0; i < v; i++) { if (await fn()) return true; await espera(250); } return false; };

(async () => {
  const srv = await falso.iniciar();
  const PLANO = sql(`select id from "Plano" where nome='Individual' and modulo='INDIVIDUAL'`);
  const antes = sql(`select "prazoDias"||'|'||periodo||'|'||coalesce("precoAtual"::text,'null')||'|'||visivel::text from "Plano" where id='${PLANO}'`).split('|');
  sql(`update "Plano" set visivel=true, "prazoDias"=93, periodo='trimestre', "precoAtual"=2990 where id='${PLANO}'`);
  sql(`update "ConfigVenda" set "asaasChave"=null where id='config'`);
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await c.newPage(); p.on('dialog', (d) => d.accept());
  await p.goto(BASE + '/login', { waitUntil: 'networkidle' });
  await p.fill('#email', 'superadmin@disparopro.com.br'); await p.fill('#senha', 'Super@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
  await p.goto(BASE + '/pagamento'); await espera(800);
  await p.fill('#asaasChave', '$aact_hmlg_teste'); await p.click('[data-testid=salvar-asaas]');
  await ate(async () => (await p.locator('[data-testid=estado-asaas]').innerText()).includes('Conectado'));

  // Cria 3 pedidos automáticos (cartão) pela rota pública
  const criar = async (email) => {
    const r = await fetch(BASE + '/api/pedidos', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.0.${suf.slice(-3)}.${Math.floor(Math.random() * 200)}` }, body: JSON.stringify({ planoId: PLANO, nome: 'Teste A3', email, whatsapp: '11987650003', cpfCnpj: '529.982.247-25', forma: 'CARTAO', automatica: true }) });
    const t = await r.text(); if (r.status !== 200 && r.status !== 201) console.log(t); return r.status;
  };
  const e = [1, 2, 3].map((n) => `a3-${n}-${suf}@x.com`);
  for (const em of e) await criar(em);
  const dados = (em) => sql(`select id||'|'||coalesce("asaasAssinaturaId",'')||'|'||coalesce("asaasId",'') from "Pedido" where email='${em}'`).split('|');
  const [id1, sub1] = dados(e[0]), [id2, sub2] = dados(e[1]), [id3, sub3] = dados(e[2]);
  ok('3 pedidos automáticos com assinatura no Asaas', [sub1, sub2, sub3].every((s) => s.startsWith('sub_')));

  const cancelar = async (em) => { await p.goto(BASE + '/pedidos'); await espera(600); await p.click(`tr:has-text("${em}") >> button:has-text("Cancelar")`); await espera(1500); };
  const sub = (id) => falso.assinaturas.find((a) => a.id === id) || {};

  // 1. Nunca ligada: assinatura cancelada
  await cancelar(e[0]);
  ok('Pedido nunca pago: pedido cancelado e assinatura cancelada no Asaas', sql(`select status from "Pedido" where id='${id1}'`) === 'CANCELADO' && sub(sub1).deleted === true);
  ok('Log do cancelamento', sql(`select count(*) from "Log" where tipo='PAGAMENTOS' and texto like '%assinatura cancelada no Asaas%'`) !== '0');

  // 2. Assinatura que já é da conta: mantida
  const EMP = sql(`select "empresaId" from "Usuario" where email='usuario@disparopro.com.br'`);
  const subAntes = sql(`select coalesce("asaasAssinaturaId",'') from "Empresa" where id='${EMP}'`);
  sql(`update "Empresa" set "asaasAssinaturaId"='${sub2}' where id='${EMP}'`);
  await cancelar(e[1]);
  ok('Assinatura que já é da conta: pedido cancelado, assinatura mantida', sql(`select status from "Pedido" where id='${id2}'`) === 'CANCELADO' && sub(sub2).deleted !== true);
  sql(`update "Empresa" set "asaasAssinaturaId"=${subAntes ? `'${subAntes}'` : 'null'} where id='${EMP}'`);

  // 3. Asaas fora do ar: pedido cancela e o aviso aparece
  srv.close(); await espera(500);
  await cancelar(e[2]);
  ok('Asaas fora do ar: pedido cancelado mesmo assim', sql(`select status from "Pedido" where id='${id3}'`) === 'CANCELADO');
  ok('Log avisa que a assinatura NÃO foi cancelada', sql(`select count(*) from "Log" where tipo='PAGAMENTOS' and texto like '%NÃO foi cancelada%'`) !== '0');

  await b.close();
  sql(`delete from "Log" where tipo='PAGAMENTOS' and (texto like '%assinatura cancelada no Asaas%' or texto like '%NÃO foi cancelada%')`);
  sql(`delete from "Pedido" where email like 'a3-%-${suf}@x.com'`);
  const [prazo, periodo, preco, visivel] = antes;
  sql(`update "Plano" set "prazoDias"=${prazo}, periodo='${periodo}', "precoAtual"=${preco}, visivel=${visivel} where id='${PLANO}'`);
  sql(`update "ConfigVenda" set "asaasChave"=null, "asaasConta"=null where id='config'`);
  console.log(res.join('\n')); process.exit(res.some((l) => l.startsWith('FALHOU')) ? 1 : 0);
})().catch((e) => { console.error(e); console.log(res.join('\n')); process.exit(1); });
