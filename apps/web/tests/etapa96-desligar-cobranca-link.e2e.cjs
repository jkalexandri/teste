// Módulo 3, item M8 (decisão #273): desligar a cobrança automática pelo link público, mesmo com o plano vencido.
// Requer: site em http://localhost:3005 com ASAAS_URL=http://127.0.0.1:4010; Postgres com seed.
// Uso: node apps/web/tests/etapa96-desligar-cobranca-link.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const falso = require('./asaas-falso.cjs');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const OUT = process.argv[2] || '/tmp';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, v = 60) => { for (let i = 0; i < v; i++) { if (await fn()) return true; await espera(250); } return false; };
const TOKEN = 't96-token-' + Date.now().toString().slice(-6);

(async () => {
  const srv = await falso.iniciar();
  const EMP = sql(`select "empresaId" from "Usuario" where email='usuario@disparopro.com.br'`);
  const antes = sql(`select coalesce("asaasAssinaturaId",'')||'|'||coalesce("tokenRenovacao",'')||'|'||"expiraEm"::text from "Empresa" where id='${EMP}'`).split('|');
  const chaveAntes = sql(`select coalesce("asaasChave",'') from "ConfigVenda" where id='config'`);
  const b = await chromium.launch();
  try {
    // Chave do Asaas de mentira (como no teste da etapa 79)
    const a = await (await b.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
    await a.goto(BASE + '/login', { waitUntil: 'networkidle' });
    await a.fill('#email', 'superadmin@disparopro.com.br'); await a.fill('#senha', 'Super@12345678'); await a.click('button[type=submit]'); await a.waitForURL('**/dashboard').catch(() => {});
    await a.goto(BASE + '/pagamento'); await espera(800);
    await a.fill('#asaasChave', '$aact_hmlg_teste'); await a.click('[data-testid=salvar-asaas]');
    await ate(async () => (await a.locator('[data-testid=estado-asaas]').innerText()).includes('Conectado'));
    // Conta VENCIDA com cobrança automática ligada
    falso.assinaturas.push({ id: 'sub_t96', status: 'ACTIVE' });
    sql(`update "Empresa" set "asaasAssinaturaId"='sub_t96', "tokenRenovacao"='${TOKEN}', "expiraEm"=now() - interval '3 days' where id='${EMP}'`);

    const p = await (await b.newContext({ viewport: { width: 1100, height: 800 } })).newPage(); p.on('dialog', (d) => d.accept());
    await p.goto(`${BASE}/renovar/${TOKEN}`, { waitUntil: 'networkidle' });
    ok('Página de renovação avisa da cobrança automática e mostra o link para desligar', (await p.locator('[data-testid=aviso-automatica]').count()) === 1 && (await p.locator('[data-testid=link-desligar]').count()) === 1);
    await p.click('[data-testid=link-desligar]'); await p.waitForURL('**/desligar-cobranca/**');
    ok('Link abre a página de desligar (sem login, conta vencida)', (await p.locator('[data-testid=desligar-botao]').count()) === 1);
    await p.screenshot({ path: `${OUT}/desligar-cobranca.png` });
    await p.click('[data-testid=desligar-botao]');
    ok('Mostra a confirmação de desligada', await ate(async () => (await p.locator('[data-testid=desligada-ok]').count()) === 1, 40));
    ok('Conta ficou sem assinatura', sql(`select coalesce("asaasAssinaturaId",'-') from "Empresa" where id='${EMP}'`) === '-');
    ok('A assinatura foi cancelada no Asaas', falso.assinaturas.find((x) => x.id === 'sub_t96')?.deleted === true);
    ok('Registrou no Log', Number(sql(`select count(*) from "Log" where tipo='PAGAMENTOS' and texto like 'Cobrança automática no cartão desligada para %' and "criadoEm" > now() - interval '2 minutes'`)) >= 1);
    await p.reload({ waitUntil: 'networkidle' });
    ok('Abrir de novo diz que já está desligada', (await p.locator('[data-testid=ja-desligada]').count()) === 1);
    await p.goto(`${BASE}/renovar/${TOKEN}`, { waitUntil: 'networkidle' });
    ok('Página de renovação não mostra mais o aviso', (await p.locator('[data-testid=aviso-automatica]').count()) === 0);
    await p.goto(`${BASE}/desligar-cobranca/token-que-nao-existe`, { waitUntil: 'networkidle' });
    ok('Link inválido mostra mensagem', /inválido ou já foi utilizado/.test(await p.innerText('[data-testid=desligar-cobranca]')));
    // A rota recusa token inválido
    const r = await fetch(BASE + '/api/desligar-cobranca', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: 'nao-existe' }) });
    ok('Rota recusa token inválido (404)', r.status === 404, String(r.status));
    // E-mail do aviso automático leva o link
    const fonte = require('fs').readFileSync(__dirname + '/../lib/renovacao.ts', 'utf8');
    ok('Aviso automático (e-mail e WhatsApp) leva o link de desligar', (fonte.match(/linkDesligar/g) || []).length >= 4);
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 200)); }
  finally {
    sql(`update "Empresa" set "asaasAssinaturaId"=${antes[0] ? `'${antes[0]}'` : 'null'}, "tokenRenovacao"=${antes[1] ? `'${antes[1]}'` : 'null'}, "expiraEm"='${antes[2]}' where id='${EMP}'`);
    sql(`update "ConfigVenda" set "asaasChave"=${chaveAntes ? `'${chaveAntes.replace(/'/g, "''")}'` : 'null'} where id='config'`);
    srv.close(); await b.close();
  }
  console.log(res.join('\n'));
})();
