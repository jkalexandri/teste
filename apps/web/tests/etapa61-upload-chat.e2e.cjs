// Teste da decisão #231: o envio de mensagens/arquivos do chat do suporte e dos interessados funciona com várias requisições
// ao mesmo tempo (antes: "Response body object should not be disturbed or locked" / "Escolha um arquivo") e respeita a manutenção.
// Rotas: /api/suporte (cliente), /api/suporte/[usuarioId] (Super Admin), /api/interessados/mensagens (visitante), /api/interessados/[id] (Super Admin).
// Uso: node apps/web/tests/etapa61-upload-chat.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const imagem = Buffer.alloc(600 * 1024, 9); // ~600 KB: vários pedaços de rede, como uma imagem de verdade
const limpar = () => {
  sql(`delete from "SuporteMensagem" where texto like 'T61%'`);
  sql(`delete from "InteressadoMensagem" where texto like 'T61%'`);
  sql(`delete from "Interessado" where nome like 'T61%'`);
  sql(`update "Manutencao" set ligada=false where id='geral'`);
};
// Envia texto (e, se pedido, um arquivo) como formulário
const enviar = async (url, cookie, texto, comArquivo) => {
  const fd = new FormData(); fd.set('texto', texto);
  if (comArquivo) fd.set('arquivo', new Blob([imagem], { type: 'image/png' }), 't61.png');
  const r = await fetch(BASE + url, { method: 'POST', headers: { cookie }, body: fd });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { status: r.status, j };
};
const certos = (r) => r.filter((x) => x.status === 200 && x.j && x.j.ok).length;
// várias requisições ao mesmo tempo, em rodadas separadas por uma pausa (o cache da manutenção vence em 3 s)
async function rodadas(nome, url, cookie, qtd, voltas, comArquivo) {
  for (let v = 1; v <= voltas; v++) {
    await espera(4000);
    const r = await Promise.all(Array.from({ length: qtd }, (_, i) => enviar(url, cookie, `T61 ${nome} ${v}-${i}`, comArquivo)));
    ok(`${nome}: rodada ${v}, ${qtd} envios ao mesmo tempo, todos certos`, certos(r) === qtd, `${certos(r)}/${qtd}`);
  }
}
(async () => {
  limpar(); sql(`delete from "TentativaLogin"`);
  const b = await chromium.launch();
  try {
    const entrar = async (email, senha) => {
      const c = await b.newContext(); const p = await c.newPage();
      await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
      const ck = (await c.cookies()).map((k) => `${k.name}=${k.value}`).join('; '); await c.close(); return ck;
    };
    const cookieC = await entrar('usuario@disparopro.com.br', 'User@12345678');
    const cookieS = await entrar('superadmin@disparopro.com.br', 'Super@12345678');
    const idCliente = sql(`select id from "Usuario" where email='usuario@disparopro.com.br'`);

    // 1) Cliente → suporte (com arquivo)
    await rodadas('Cliente→suporte', '/api/suporte', cookieC, 12, 3, true);
    // 2) Super Admin → cliente (com arquivo)
    await rodadas('Super Admin→cliente', `/api/suporte/${idCliente}`, cookieS, 12, 3, true);

    // 3) Visitante: começa a conversa (cadastro) e manda mensagens só de texto (limite: 6 por minuto)
    const reg = await fetch(BASE + '/api/interessados', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nome: 'T61 Visitante', whatsapp: '(11) 98888-6161', email: '', aceite: true }) });
    const cookieV = (reg.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
    ok('Visitante começou a conversa', reg.status === 200 && !!cookieV);
    await espera(4000);
    const rv = await Promise.all(Array.from({ length: 5 }, (_, i) => enviar('/api/interessados/mensagens', cookieV, `T61 visitante ${i}`, false)));
    ok('Visitante: 5 mensagens ao mesmo tempo, todas certas', certos(rv) === 5, `${certos(rv)}/5`);
    // 4) Super Admin → interessado (com arquivo)
    const idInt = sql(`select id from "Interessado" where nome='T61 Visitante'`);
    await rodadas('Super Admin→interessado', `/api/interessados/${idInt}`, cookieS, 12, 3, true);

    // 5) Sem login é recusado
    const sem = await enviar('/api/suporte', '', 'T61 sem login', false);
    ok('Suporte sem login: acesso negado (403)', sem.status === 403);
    const semV = await enviar('/api/interessados/mensagens', '', 'T61 sem cadastro', false);
    ok('Visitante sem cadastro: recusado (403)', semV.status === 403);

    // 6) Manutenção ligada: cliente e visitante recebem 503; Super Admin continua
    sql(`insert into "Manutencao" (id, ligada) values ('geral', true) on conflict (id) do update set ligada=true`);
    await espera(4000);
    const m1 = await enviar('/api/suporte', cookieC, 'T61 manutencao cliente', false);
    ok('Em manutenção: cliente recebe 503', m1.status === 503 && m1.j && m1.j.manutencao === true, `status ${m1.status}`);
    const m2 = await enviar('/api/interessados/mensagens', cookieV, 'T61 manutencao visitante', false);
    ok('Em manutenção: visitante recebe 503', m2.status === 503, `status ${m2.status}`);
    const g = await fetch(BASE + '/api/suporte', { headers: { cookie: cookieC } });
    ok('Em manutenção: a leitura do chat do cliente (GET) também recebe 503', g.status === 503, `status ${g.status}`);
    const m3 = await enviar(`/api/suporte/${idCliente}`, cookieS, 'T61 manutencao super', false);
    ok('Em manutenção: o Super Admin continua respondendo', m3.status === 200 && m3.j && m3.j.ok, `status ${m3.status}`);
    const m4 = await enviar(`/api/interessados/${idInt}`, cookieS, 'T61 manutencao super 2', false);
    ok('Em manutenção: o Super Admin continua respondendo o interessado', m4.status === 200 && m4.j && m4.j.ok, `status ${m4.status}`);
    sql(`update "Manutencao" set ligada=false where id='geral'`);
    await espera(4000);
    const volta = await enviar('/api/suporte', cookieC, 'T61 volta', false);
    ok('Manutenção desligada: o cliente volta a enviar', volta.status === 200 && volta.j && volta.j.ok);
  } catch (e) { ok('Teste terminou sem erro', false, String(e).slice(0, 200)); }
  finally { limpar(); await b.close(); }
  console.log(res.join('\n')); const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`); process.exit(f ? 1 : 0);
})();
