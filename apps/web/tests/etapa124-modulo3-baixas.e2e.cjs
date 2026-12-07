// Módulo 3, itens B1 a B4 (v1.160.0, decisão #343): busca em Pedidos, /api/planos com lista fixa, aviso de PIX manual parado
// e remoção da chave do Asaas apagando o aviso. Requer: app em :3005 com ASAAS_URL=http://127.0.0.1:4010, CRON_SECRET=segredo-teste e Postgres com seed.
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const falso = require('./asaas-falso.cjs');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, vezes = 40) => { for (let i = 0; i < vezes; i++) { if (await fn()) return true; await espera(250); } return false; };
const S = Date.now().toString().slice(-6);
const limpa = () => { sql(`delete from "Pedido" where codigo like 'T124%'`); sql(`update "Empresa" set "asaasAssinaturaId"=null where "asaasAssinaturaId"='sub_t124'`); sql(`update "ConfigVenda" set "asaasChave"=null, "asaasConta"=null, "asaasTestadoEm"=null where id='config'`); };
(async () => {
  limpa();
  const srv = await falso.iniciar();
  const plano = sql(`select id||'|'||nome||'|'||modulo||'|'||"prazoDias" from "Plano" where visivel and not gratis and modulo='INDIVIDUAL' and "precoAtual" is not null limit 1`).split('|');
  const pedido = (cod, nome, forma, minutos, status = 'AGUARDANDO') => sql(`insert into "Pedido"(id,codigo,"planoId","planoNome",modulo,"prazoDias",valor,nome,email,whatsapp,"pixCopiaECola","expiraEm","criadoEm",forma,status) values ('${cod}','${cod}','${plano[0]}','${plano[1]}','${plano[2]}',${plano[3]},1500,'${nome}','${cod.toLowerCase()}-${S}@x.com','11999990000','x',now()+interval '20 hours',now()-interval '${minutos} minutes','${forma}','${status}')`);
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1500, height: 1000 } })).newPage();
  try {
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' });
    await p.fill('#email', 'superadmin@disparopro.com.br'); await p.fill('#senha', 'Super@12345678'); await p.click('button[type=submit]');
    await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    p.on('dialog', async (d) => { p._ultimoDialogo = d.message(); await d.accept(); });

    // ===== B1: busca no banco =====
    pedido('T124A', `Zoroastro${S}`, 'PIX_MANUAL', 10, 'PAGO'); pedido('T124B', `Outro${S}`, 'PIX_MANUAL', 10);
    await p.goto(BASE + '/pedidos', { waitUntil: 'networkidle' });
    await p.fill('[data-testid=busca-pedidos]', `Zoroastro${S}`); await p.click('button:has-text("Buscar")');
    await p.waitForURL('**/pedidos?q=*'); await p.locator('button:has-text("Todos (")').click();
    const txt = await p.locator('body').innerText();
    ok('Busca por nome acha o pedido (mesmo pago, fora do filtro padrão)', txt.includes('T124A') && !txt.includes('T124B'));
    ok('Contagem do filtro Todos reflete a busca (1)', /Todos \(1\)/.test(txt));
    await p.goto(BASE + '/pedidos?mais=1', { waitUntil: 'networkidle' });
    ok('"mais" na URL não quebra a tela', (await p.locator('[data-testid=busca-pedidos]').count()) === 1);

    // ===== B2: /api/planos com lista fixa =====
    const lista = await fetch(BASE + '/api/planos').then((x) => x.json());
    ok('/api/planos entrega os planos com os campos do popup', lista.planos.length > 0 && lista.planos.every((x) => 'nome' in x && 'precoAtual' in x && 'recursos' in x));
    ok('/api/planos NÃO entrega o limite interno de custo da IA', lista.planos.every((x) => !('limiteIAUsd' in x) && !('criadoEm' in x) && !('atualizadoEm' in x)));

    // ===== B3: PIX manual parado =====
    pedido('T124C', 'Parado Manual', 'PIX_MANUAL', 180); pedido('T124D', 'Recente Manual', 'PIX_MANUAL', 10); pedido('T124E', 'Parado Automatico', 'PIX', 180);
    const cron = async () => (await fetch(BASE + '/api/cron/servico', { headers: { authorization: 'Bearer segredo-teste' } })).json();
    const c1 = await cron();
    ok('Cron avisa o PIX manual parado há mais de 2 h (1 aviso)', c1.pixParados === 1, JSON.stringify(c1.pixParados));
    ok('Só o parado foi marcado; o recente e o PIX automático não', sql(`select string_agg(codigo,',' order by codigo) from "Pedido" where codigo like 'T124%' and "avisoParadoEm" is not null`) === 'T124C');
    const c2 = await cron();
    ok('Segunda rodada não repete o aviso', c2.pixParados === 0);
    ok('Registrado nos Logs', Number(sql(`select count(*) from "Log" where texto like '%T124C%aguardando PIX manual%'`)) === 1);

    // ===== B4: remover a chave apaga o aviso no Asaas =====
    await p.goto(BASE + '/pagamento', { waitUntil: 'networkidle' });
    await p.fill('#asaasChave', '$aact_hmlg_teste'); await p.click('[data-testid=salvar-asaas]');
    await ate(async () => (await p.locator('[data-testid=estado-asaas]').innerText()).includes('Conectado'));
    await p.click('[data-testid=configurar-aviso]'); await ate(async () => falso.webhooks.length === 1);
    ok('Aviso cadastrado no Asaas antes de remover', falso.webhooks.length === 1);
    // Falha ao apagar: a chave fica
    falso.config.falharRemocaoWebhook = true;
    await p.click('button:has-text("Remover chave")'); await espera(1500);
    ok('Se o Asaas não apaga o aviso, a chave é mantida', sql(`select "asaasChave" is not null from "ConfigVenda" where id='config'`) === 't' && falso.webhooks.length === 1);
    falso.config.falharRemocaoWebhook = false;
    // Com conta de cobrança automática: o aviso na confirmação traz o número
    sql(`update "Empresa" set "asaasAssinaturaId"='sub_t124' where id=(select id from "Empresa" order by "criadoEm" limit 1)`);
    await p.goto(BASE + '/pagamento', { waitUntil: 'networkidle' });
    await p.click('button:has-text("Remover chave")');
    await ate(async () => sql(`select "asaasChave" is null from "ConfigVenda" where id='config'`) === 't');
    ok('Confirmação avisa quantas contas têm cobrança automática ativa', /1 conta\(s\) têm cobrança automática/.test(p._ultimoDialogo || ''), (p._ultimoDialogo || '').slice(0, 120));
    ok('Remover apaga o aviso no Asaas e a chave local', falso.webhooks.length === 0 && sql(`select "asaasChave" is null from "ConfigVenda" where id='config'`) === 't');
    ok('As assinaturas das contas NÃO são canceladas', sql(`select count(*) from "Empresa" where "asaasAssinaturaId"='sub_t124'`) === '1');
  } catch (e) { ok('Execução sem erro', false, String(e).slice(0, 240)); }
  finally { await b.close(); srv.close(); limpa(); }
  console.log(res.join('\n')); process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
