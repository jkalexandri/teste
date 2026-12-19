// Etapa 1B do SDR (decisão #257): plano SDR, compra fora do login (cliente e "só o SDR"), 2FA, dono da conta,
// confirmação (soma 30 dias em sdrAte), estorno, Super Admin e telas.
// Requer: site em http://localhost:3005 e Postgres com seed (CHAVE_CRIPTO do .env.local no ambiente).
// Uso: set -a; . apps/web/.env.local; set +a; node apps/web/tests/etapa84-sdr-compra.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { editarPlano, selecionarPlano } = require('./_planos-admin.cjs');
const { clicarPrimeiroBloqueado } = require('./_menu.cjs'); // menu em grupos no PC para todos os perfis (decisão #446)
const { execSync } = require('child_process');
const crypto = require('crypto');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const OUT = process.argv[2] || '/tmp';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const suf = Date.now().toString().slice(-6);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, v = 60) => { for (let i = 0; i < v; i++) { if (await fn()) return true; await espera(250); } return false; };
const tsx = (codigo) => execSync(`node_modules/.bin/tsx -e "${codigo}"`, { cwd: __dirname + '/..' }).toString();
let ipN = 0;
const post = (corpo, rota = '/api/sdr/pedido') => fetch(BASE + rota, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.84.${suf.slice(-3, -1)}.${++ipN}` }, body: JSON.stringify(corpo) }).then(async (r) => ({ s: r.status, d: await r.json().catch(() => ({})) }));
// TOTP (RFC 6238) para o teste do código de 2 etapas
const b32 = (s) => { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = ''; for (const c of s) bits += A.indexOf(c).toString(2).padStart(5, '0'); const b = []; for (let i = 0; i + 8 <= bits.length; i += 8) b.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(b); };
const totp = (seg, t = Date.now()) => { const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(Math.floor(t / 30000))); const h = crypto.createHmac('sha1', b32(seg)).update(c).digest(); const o = h[19] & 15; return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, '0'); };

(async () => {
  const b = await chromium.launch();
  const planoAntes = sql(`select coalesce(visivel::text,'')||'|'||coalesce("precoAtual"::text,'null') from "Plano" where slug='sdr'`);
  // O plano Individual fica visível só durante o teste (a aba SDR só aparece quando há mais de uma categoria)
  const indAntes = sql(`select id||'|'||visivel::text||'|'||coalesce("precoAtual"::text,'null') from "Plano" where nome='Individual' and modulo='INDIVIDUAL'`).split('|');
  sql(`update "Plano" set visivel=true, "precoAtual"=coalesce("precoAtual",2990) where id='${indAntes[0]}'`);
  const pixAntes = sql(`select coalesce("chavePix",'')||'|'||coalesce("nomeRecebedor",'')||'|'||coalesce("cidadeRecebedor",'') from "ConfigVenda" where id='config'`).split('|');
  sql(`update "ConfigVenda" set "chavePix"='teste@pix.com', "nomeRecebedor"='TESTE', "cidadeRecebedor"='SAO PAULO' where id='config'`);
  const EMP_IND = sql(`select "empresaId" from "Usuario" where email='usuario@disparopro.com.br'`);
  const EMP_BUS = 'teste-empresa-exemplo';
  const orig = sql(`select "expiraEm"::text||'|'||coalesce("sdrAte"::text,'') from "Empresa" where id='${EMP_IND}'`).split('|');
  const origBus = sql(`select coalesce("sdrAte"::text,'') from "Empresa" where id='${EMP_BUS}'`);
  const usuarioAntes = sql(`select "doisFatoresAtivo"::text from "Usuario" where email='usuario@disparopro.com.br'`);
  let cifrado = sql(`select coalesce("asaasTokenWebhook",'') from "ConfigVenda" where id='config'`);
  if (!cifrado) { tsx(`import('@filapro/ia').then(async m=>{const {prisma}=await import('@filapro/db');await prisma.configVenda.upsert({where:{id:'config'},update:{asaasTokenWebhook:m.criptografar('fp-teste')},create:{id:'config',asaasTokenWebhook:m.criptografar('fp-teste')}});process.exit(0)})`); cifrado = sql(`select "asaasTokenWebhook" from "ConfigVenda" where id='config'`); }
  const token = tsx(`import('@filapro/ia').then(m=>process.stdout.write(m.descriptografar('${cifrado}')))`);
  const aviso = (event, id, cod, value, extra = {}) => fetch(BASE + '/api/asaas/webhook', { method: 'POST', headers: { 'content-type': 'application/json', 'asaas-access-token': token }, body: JSON.stringify({ id, event, payment: { id: 'pay_' + id, value, externalReference: cod, billingType: 'PIX', ...extra } }) });
  const res_ = (id) => sql(`select coalesce(resultado,'') from "AvisoAsaas" where "eventoId"='${id}'`);
  try {
    // ===== Super Admin: o plano SDR aparece em Planos e o formulário é o do SDR =====
    const sa = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await sa.goto(BASE + '/login', { waitUntil: 'networkidle' });
    await sa.fill('#email', 'superadmin@disparopro.com.br'); await sa.fill('#senha', 'Super@12345678'); await sa.click('button[type=submit]');
    await sa.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    await sa.goto(BASE + '/planos'); await sa.waitForTimeout(1500);
    await selecionarPlano(sa, 'SDR'); ok('Planos: grupo SDR com o plano SDR', (await sa.locator('[data-testid=grupo-SDR]').count()) === 1 && (await sa.locator('[data-testid=grupo-SDR]').click(), await sa.locator('[data-plano]', { hasText: 'SDR' }).count()) >= 1);
    sql(`update "Plano" set visivel=false, "precoAtual"=null where slug='sdr'`);
    // sem preço/visível: não vende
    let r = await post({ modo: 'novo', nome: 'Teste Sdr Um', email: `sdr-0-${suf}@x.com`, whatsapp: '(11) 90000-0000', tipoConta: 'INDIVIDUAL' });
    ok('SDR sem preço: não vende (400)', r.s === 400, JSON.stringify(r.d));
    sql(`update "Plano" set visivel=true, "precoAtual"=4990 where slug='sdr'`);
    const lista = await fetch(BASE + '/api/planos').then((x) => x.json());
    ok('/api/planos traz o SDR com categoria SDR', lista.planos.some((p) => p.slug === 'sdr' && p.categoria === 'SDR'));

    // ===== Popup Planos (login): aba SDR e as duas formas de contratar =====
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' });
    await p.click('[data-testid=menu-planos]'); await p.waitForTimeout(1200);
    ok('Popup: aba SDR aparece', (await p.locator('[data-testid=aba-categoria-SDR]').count()) === 1);
    await p.click('[data-testid=aba-categoria-SDR]'); await p.waitForTimeout(500);
    await p.screenshot({ path: OUT + '/sdr1b-popup-aba.png' });
    await p.locator('[aria-label="Planos"] article').first().click(); await p.locator('[aria-label="Planos"] [data-testid=continuar-plano]').click(); await p.waitForTimeout(800);
    ok('Popup: checkout do SDR com Já sou cliente e Quero só o SDR', (await p.locator('[data-testid=sdr-modo-cliente]').count()) === 1 && (await p.locator('[data-testid=sdr-modo-novo]').count()) === 1);
    await p.screenshot({ path: OUT + '/sdr1b-checkout-cliente.png' });
    await p.click('[data-testid=sdr-modo-novo]'); await p.waitForTimeout(400);
    await p.screenshot({ path: OUT + '/sdr1b-checkout-novo.png' });

    // ===== "Quero só o SDR": conta nova =====
    const emailNovo = `sdr-1-${suf}@x.com`;
    r = await post({ modo: 'novo', nome: 'Teste Sdr Um', email: emailNovo, whatsapp: '(11) 90000-0000', tipoConta: 'EMPRESARIAL', empresaNome: 'Imob SDR ' + suf });
    ok('Só o SDR: pedido criado (PIX manual)', r.s === 200 && !!r.d.codigo, JSON.stringify(r.d).slice(0, 120));
    const cod1 = r.d.codigo;
    ok('Pedido marcado como SDR, empresarial, sem conta ainda', sql(`select sdr::text||'|'||modulo||'|'||renovacao::text||'|'||coalesce("empresaId",'') from "Pedido" where codigo='${cod1}'`) === 'true|EMPRESARIAL|false|');
    r = await post({ modo: 'novo', nome: 'Outro Nome Aqui', email: 'usuario@disparopro.com.br', whatsapp: '(11) 90000-0000', tipoConta: 'INDIVIDUAL' });
    ok('Só o SDR com e-mail já cadastrado: 409', r.s === 409);
    await aviso('PAYMENT_RECEIVED', `s1_${suf}`, cod1, 49.9);
    ok('Pagamento confirma o pedido', await ate(() => sql(`select status from "Pedido" where codigo='${cod1}'`) === 'PAGO'));
    const conta = sql(`select e."planoId" is null, e."expiraEm" < now(), e."sdrAte" > now() + interval '29 days', e."sdrAte" < now() + interval '32 days', e.pacote, e.modulo from "Usuario" u join "Empresa" e on e.id=u."empresaId" where u.email='${emailNovo}'`);
    ok('Conta criada só com o SDR (principal vencido, SDR ~30 dias)', conta === 't|t|t|t|Só SDR|EMPRESARIAL', conta);
    ok('Admin da Empresa criado', sql(`select cargo from "Usuario" where email='${emailNovo}'`) === 'ADMIN_EMPRESA');

    // ===== Já sou cliente: senha =====
    r = await post({ modo: 'cliente', email: 'usuario@disparopro.com.br', senha: 'SenhaErrada@123' });
    ok('Cliente com senha errada: 401', r.s === 401, JSON.stringify(r.d));
    r = await post({ modo: 'cliente', email: 'ana@empresaexemplo.com.br', senha: 'User@12345678' });
    ok('Usuário da equipe (não é o dono): 403', r.s === 403, JSON.stringify(r.d));
    sql(`update "Empresa" set "sdrAte"=null where id='${EMP_IND}'`);
    r = await post({ modo: 'cliente', email: 'usuario@disparopro.com.br', senha: 'User@12345678' });
    ok('Cliente com senha certa: pedido ligado à conta', r.s === 200 && sql(`select "empresaId"='${EMP_IND}' and sdr and not renovacao from "Pedido" where codigo='${r.d.codigo}'`) === 't', JSON.stringify(r.d).slice(0, 100));
    const cod2 = r.d.codigo;
    await aviso('PAYMENT_RECEIVED', `s2_${suf}`, cod2, 49.9);
    ok('Pagamento soma 30 dias em sdrAte e não mexe no plano principal', await ate(() => sql(`select "sdrAte" > now() + interval '29 days' and "expiraEm"::text='${orig[0]}' from "Empresa" where id='${EMP_IND}'`) === 't'));
    // Renovar de novo antes de vencer soma a partir do vencimento
    const antesSoma = sql(`select "sdrAte"::text from "Empresa" where id='${EMP_IND}'`);
    r = await post({ modo: 'cliente', email: 'usuario@disparopro.com.br', senha: 'User@12345678' });
    await aviso('PAYMENT_RECEIVED', `s3_${suf}`, r.d.codigo, 49.9);
    ok('Renovação antes do vencimento soma a partir do vencimento (~60 dias)', await ate(() => sql(`select "sdrAte" > now() + interval '59 days' from "Empresa" where id='${EMP_IND}'`) === 't'), antesSoma);

    // ===== 2 etapas =====
    const seg = 'JBSWY3DPEHPK3PXP';
    const cif = tsx(`import('@filapro/ia').then(m=>process.stdout.write(m.criptografar('${seg}')))`);
    sql(`update "Usuario" set "doisFatoresAtivo"=true, "doisFatoresSegredo"='${cif}', "doisFatoresUltimoPasso"=null where email='usuario@disparopro.com.br'`);
    r = await post({ modo: 'cliente', email: 'usuario@disparopro.com.br', senha: 'User@12345678' });
    ok('Com 2 etapas e sem código: pede o código', r.s === 401 && r.d.pede2fa === true, JSON.stringify(r.d));
    r = await post({ modo: 'cliente', email: 'usuario@disparopro.com.br', senha: 'User@12345678', codigo2fa: '000000' });
    ok('Código errado: 401', r.s === 401 && r.d.pede2fa === true);
    r = await post({ modo: 'cliente', email: 'usuario@disparopro.com.br', senha: 'User@12345678', codigo2fa: totp(seg) });
    ok('Código certo: pedido criado', r.s === 200 && !!r.d.codigo, JSON.stringify(r.d).slice(0, 100));
    r = await post({ modo: 'cliente', email: 'usuario@disparopro.com.br', senha: 'User@12345678', codigo2fa: totp(seg) });
    ok('O mesmo código não vale duas vezes', r.s === 401);
    sql(`update "Usuario" set "doisFatoresAtivo"=${usuarioAntes}, "doisFatoresSegredo"=null, "doisFatoresUltimoPasso"=null where email='usuario@disparopro.com.br'`);

    // ===== Estorno total do pedido do SDR: encerra só o SDR =====
    await aviso('PAYMENT_REFUNDED', `s4_${suf}`, cod2, 49.9, { status: 'REFUNDED' });
    await ate(() => res_(`s4_${suf}`) !== '');
    ok('Estorno do SDR: conta continua ativa e o SDR é encerrado', sql(`select ativa::text||'|'||("sdrAte" < now())::text from "Empresa" where id='${EMP_IND}'`) === 'true|true', res_(`s4_${suf}`).slice(0, 90));

    // ===== Dentro do sistema =====
    sql(`update "Empresa" set "sdrAte"=null where id='${EMP_BUS}'`);
    const ad = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await ad.goto(BASE + '/login', { waitUntil: 'networkidle' }); await ad.click('text=Módulo Business');
    await ad.fill('#email', 'admin-empresa@empresaexemplo.com.br'); await ad.fill('#senha', 'Admin@12345678'); await ad.click('button[type=submit]');
    await ad.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    await ad.goto(BASE + '/sdr'); await ad.waitForTimeout(1500);
    ok('Admin sem SDR: vê o preço e o botão Contratar', (await ad.locator('[data-testid=sdr-contratar]').count()) === 1 && /49,90/.test(await ad.locator('.card:has([data-testid=sdr-contratar])').innerText()));
    await ad.click('[data-testid=sdr-contratar]'); await ad.waitForTimeout(1200);
    ok('Popup de pagamento abre sem pedir e-mail nem senha', (await ad.locator('[data-testid=popup-sdr]').count()) === 1 && (await ad.locator('#sdr-email').count()) === 0);
    await ad.screenshot({ path: OUT + '/sdr1b-popup-logado.png' });
    await ad.click('[data-testid=sdr-pagar]'); await ad.waitForTimeout(2000);
    const codLogado = sql(`select codigo from "Pedido" where "empresaId"='${EMP_BUS}' and sdr order by "criadoEm" desc limit 1`);
    ok('Pedido do SDR criado pela sessão', !!codLogado);
    await aviso('PAYMENT_RECEIVED', `s5_${suf}`, codLogado, 49.9);
    await ate(() => sql(`select "sdrAte" is not null from "Empresa" where id='${EMP_BUS}'`) === 't');
    await ad.goto(BASE + '/sdr'); await ad.waitForTimeout(1500);
    ok('Depois de pago: Dashboard SDR com a validade', (await ad.locator('[data-testid=sdr-validade]').count()) === 1);
    await ad.screenshot({ path: OUT + '/sdr1b-dashboard-validade.png' });

    // Plano principal vencido + SDR: clicar no item com cadeado abre os planos
    sql(`update "Empresa" set "expiraEm"=now() - interval '2 days' where id='${EMP_BUS}'`);
    await ad.goto(BASE + '/ajuda'); await ad.waitForTimeout(1500);
    await clicarPrimeiroBloqueado(ad); await ad.waitForTimeout(1500);
    ok('Item com cadeado abre o popup de planos', (await ad.locator('[data-testid=popup-upgrade]').count()) === 1);
    await ad.screenshot({ path: OUT + '/sdr1b-cadeado-planos.png' });
    sql(`update "Empresa" set "expiraEm"=now() + interval '20 days' where id='${EMP_BUS}'`);

    // ===== Super Admin libera à mão =====
    sql(`update "Empresa" set "sdrAte"=null where id='${EMP_BUS}'`);
    await sa.goto(BASE + '/empresas'); await sa.waitForTimeout(1500);
    const linha = sa.locator('[data-testid=liberar-sdr]').first();
    ok('Empresas: botão Liberar SDR', (await linha.count()) === 1);
    await sa.screenshot({ path: OUT + '/sdr1b-empresas.png' });
    await sa.goto(BASE + '/usuarios-individuais'); await sa.waitForTimeout(1500);
    ok('Individuais: botão Liberar SDR', (await sa.locator('[data-testid=liberar-sdr]').count()) >= 1);
    await sa.screenshot({ path: OUT + '/sdr1b-individuais.png' });
    await sa.locator('tbody', { hasText: 'usuario@disparopro.com.br' }).locator('[data-testid=liberar-sdr]').click(); await sa.waitForTimeout(1500);
    ok('Liberar SDR +30 dias grava sdrAte', sql(`select count(*) from "Empresa" where "sdrAte" > now() + interval '29 days' and id='${EMP_IND}'`) === '1');

    // ===== Aviso de vencimento do SDR (cron) =====
    sql(`update "Empresa" set "sdrAte"=now() + interval '2 days', "sdrAviso3Em"=null, "sdrAviso10Em"=null where id='${EMP_BUS}'`);
    const cron = await fetch(BASE + '/api/cron/renovacao', { headers: { authorization: 'Bearer segredo-teste' } }).then((x) => x.json()).catch(() => ({}));
    ok('Cron avisa o SDR vencendo uma vez só', sql(`select "sdrAviso3Em" is not null from "Empresa" where id='${EMP_BUS}'`) === 't', JSON.stringify(cron).slice(0, 80));
  } catch (e) { ok('erro inesperado', false, String(e).slice(0, 300)); }
  finally {
    // Limpeza
    sql(`delete from "Lancamento" where "pedidoId" in (select id from "Pedido" where sdr and (email like 'sdr-%@x.com' or "empresaId" in ('${EMP_IND}','${EMP_BUS}')))`);
    sql(`delete from "AvisoAsaas" where "eventoId" like 's%_${suf}'`);
    sql(`delete from "Pedido" where sdr and (email like 'sdr-%@x.com' or "empresaId" in ('${EMP_IND}','${EMP_BUS}'))`);
    try { sql(`delete from "Usuario" where email like 'sdr-%@x.com'`); sql(`delete from "Empresa" where nome like 'Imob SDR ${suf}%' or (pacote='Só SDR' and id not in (select "empresaId" from "Usuario" where "empresaId" is not null))`); } catch (e) { console.error('limpeza', String(e).slice(0, 120)); }
    sql(`update "Empresa" set "expiraEm"='${orig[0]}', "sdrAte"=${orig[1] ? `'${orig[1]}'` : 'null'}, "sdrAviso3Em"=null, "sdrAviso10Em"=null where id='${EMP_IND}'`);
    sql(`update "Empresa" set "sdrAte"=${origBus ? `'${origBus}'` : 'null'}, "sdrAviso3Em"=null, "sdrAviso10Em"=null where id='${EMP_BUS}'`);
    sql(`update "Usuario" set "doisFatoresAtivo"=${usuarioAntes}, "doisFatoresSegredo"=null where email='usuario@disparopro.com.br'`);
    sql(`update "ConfigVenda" set "chavePix"='${pixAntes[0]}', "nomeRecebedor"='${pixAntes[1]}', "cidadeRecebedor"='${pixAntes[2]}' where id='config'`);
    sql(`update "Plano" set visivel=${indAntes[1]}, "precoAtual"=${indAntes[2]} where id='${indAntes[0]}'`);
    const pa = planoAntes.split('|'); if (pa[0]) sql(`update "Plano" set visivel=${pa[0]}, "precoAtual"=${pa[1]} where slug='sdr'`);
    await b.close();
  }
  console.log(res.join('\n')); process.exit(res.some((l) => l.startsWith('FALHOU')) ? 1 : 0);
})();
