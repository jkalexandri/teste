// Teste do item A2 do Módulo 3: só o estorno total do último pedido de plano/renovação inativa a empresa.
// Requer: site em http://localhost:3005 e Postgres com seed (CHAVE_CRIPTO do .env.local no ambiente).
// Uso: set -a; . apps/web/.env.local; set +a; node apps/web/tests/etapa82-estorno-seletivo.e2e.cjs
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const suf = Date.now().toString().slice(-6);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, v = 60) => { for (let i = 0; i < v; i++) { if (await fn()) return true; await espera(250); } return false; };
const tsx = (c) => execSync(`node_modules/.bin/tsx -e "${c}"`, { cwd: __dirname + '/..' }).toString();

(async () => {
  const PLANO = sql(`select id from "Plano" where nome='Individual' and modulo='INDIVIDUAL'`);
  const antes = sql(`select visivel::text||'|'||coalesce("precoAtual"::text,'null') from "Plano" where id='${PLANO}'`).split('|');
  sql(`update "Plano" set visivel=true, "precoAtual"=2990 where id='${PLANO}'`);
  const pixAntes = sql(`select coalesce("chavePix",'')||'|'||coalesce("nomeRecebedor",'')||'|'||coalesce("cidadeRecebedor",'') from "ConfigVenda" where id='config'`).split('|');
  sql(`update "ConfigVenda" set "chavePix"='teste@pix.com', "nomeRecebedor"='TESTE', "cidadeRecebedor"='SAO PAULO' where id='config'`);
  let cifrado = sql(`select coalesce("asaasTokenWebhook",'') from "ConfigVenda" where id='config'`);
  if (!cifrado) { tsx(`import('@filapro/ia').then(async m=>{const {prisma}=await import('@filapro/db');await prisma.configVenda.upsert({where:{id:'config'},update:{asaasTokenWebhook:m.criptografar('fp_teste_a2')},create:{id:'config',asaasTokenWebhook:m.criptografar('fp_teste_a2')}});process.exit(0)})`); cifrado = sql(`select "asaasTokenWebhook" from "ConfigVenda" where id='config'`); }
  const token = tsx(`import('@filapro/ia').then(m=>process.stdout.write(m.descriptografar('${cifrado}')))`);
  const aviso = (event, id, cod, value) => fetch(BASE + '/api/asaas/webhook', { method: 'POST', headers: { 'content-type': 'application/json', 'asaas-access-token': token }, body: JSON.stringify({ id, event, payment: { id: 'pay_' + cod, value, externalReference: cod, billingType: 'PIX' } }) });
  const resultado = (id) => sql(`select coalesce(resultado,'') from "AvisoAsaas" where "eventoId"='${id}'`);

  // Cria um cliente novo e paga (nasce a empresa)
  const pagar = async (n) => {
    const email = `a2-${n}-${suf}@x.com`;
    await fetch(BASE + '/api/pedidos', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.2.${n}.${suf.slice(-3, -1)}` }, body: JSON.stringify({ planoId: PLANO, nome: 'Teste Dois Silva', email, whatsapp: '11987650005' }) });
    const cod = sql(`select codigo from "Pedido" where email='${email}'`);
    await aviso('PAYMENT_RECEIVED', `p${n}_${suf}`, cod, 29.9);
    await ate(() => sql(`select status from "Pedido" where codigo='${cod}'`) === 'PAGO');
    const emp = sql(`select "empresaId" from "Pedido" where codigo='${cod}'`);
    return { cod, emp, email };
  };
  const ativa = (emp) => sql(`select ativa::text from "Empresa" where id='${emp}'`) === 'true';
  const estornar = async (id, cod, valor) => { await aviso('PAYMENT_REFUNDED', id, cod, valor); await ate(() => resultado(id) !== ''); };

  const A = await pagar(1), B = await pagar(2), C = await pagar(3), D = await pagar(4), E = await pagar(5), F = await pagar(6);
  ok('6 clientes pagos com empresa ativa', [A, B, C, D, E, F].every((x) => x.emp && ativa(x.emp)));

  // 1. Estorno total do último plano: inativa
  await estornar(`r1_${suf}`, A.cod, 29.9);
  ok('Estorno total do último plano: empresa inativada', !ativa(A.emp), resultado(`r1_${suf}`));

  // 2. Extra: não inativa
  sql(`update "Pedido" set "somenteExtras"=true, "whatsappsExtras"=1 where codigo='${B.cod}'`);
  await estornar(`r2_${suf}`, B.cod, 29.9);
  ok('Estorno de WhatsApp extra: empresa continua ativa', ativa(B.emp) && resultado(`r2_${suf}`).includes('NÃO inativada'), resultado(`r2_${suf}`));
  ok('Estorno de extra entra no Financeiro', sql(`select count(*) from "Lancamento" where origem='ESTORNO' and "pedidoId"=(select id from "Pedido" where codigo='${B.cod}')`) === '1');

  // 3. Disparos extras: não inativa
  sql(`update "Pedido" set "somenteExtras"=true, "pacotesDisparos"=2 where codigo='${C.cod}'`);
  await estornar(`r3_${suf}`, C.cod, 29.9);
  ok('Estorno de disparos extras: empresa continua ativa', ativa(C.emp));

  // 4. Renovação antiga: existe pedido de plano mais novo na mesma conta
  sql(`update "Pedido" set "empresaId"='${D.emp}', "confirmadoEm"=now() + interval '1 hour' where codigo='${E.cod}'`);
  await estornar(`r4_${suf}`, D.cod, 29.9);
  ok('Estorno de pedido antigo (há outro mais novo pago): empresa continua ativa', ativa(D.emp) && resultado(`r4_${suf}`).includes('NÃO inativada'));

  // 5. Estorno parcial
  await estornar(`r5_${suf}`, F.cod, 10);
  ok('Estorno parcial: empresa continua ativa', ativa(F.emp) && resultado(`r5_${suf}`).includes('NÃO inativada'));

  // 6. Estorno repetido: não duplica
  await aviso('PAYMENT_REFUNDED', `r1_${suf}`, A.cod, 29.9); await espera(800);
  ok('Mesmo aviso repetido não duplica o lançamento', sql(`select count(*) from "Lancamento" where origem='ESTORNO' and "pedidoId"=(select id from "Pedido" where codigo='${A.cod}')`) === '1');

  // Limpeza (melhor esforço)
  const emails = `'a2-%-${suf}@x.com'`;
  try {
    sql(`delete from "Lancamento" where "pedidoId" in (select id from "Pedido" where email like ${emails})`);
    sql(`delete from "Log" where tipo='PAGAMENTOS' and texto like '%Estorno no Asaas%'`);
    sql(`delete from "AvisoAsaas" where "eventoId" like 'r%_${suf}' or "eventoId" like 'p%_${suf}'`);
  } catch (e) {}
  sql(`update "ConfigVenda" set "chavePix"='${pixAntes[0]}', "nomeRecebedor"='${pixAntes[1]}', "cidadeRecebedor"='${pixAntes[2]}' where id='config'`);
  sql(`update "Plano" set visivel=${antes[0]}, "precoAtual"=${antes[1]} where id='${PLANO}'`);
  console.log(res.join('\n')); process.exit(res.some((l) => l.startsWith('FALHOU')) ? 1 : 0);
})().catch((e) => { console.error(e); console.log(res.join('\n')); process.exit(1); });
