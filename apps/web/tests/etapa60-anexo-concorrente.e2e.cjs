// Teste da decisão #230: o envio do anexo da campanha funciona com várias requisições ao mesmo tempo
// (antes dava "Response body object should not be disturbed or locked" ou "Escolha um arquivo") e respeita a manutenção.
// Uso: node apps/web/tests/etapa60-anexo-concorrente.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
// Arquivo de teste com ~600 KB (vários pedaços de rede, como uma imagem de verdade)
const imagem = Buffer.alloc(600 * 1024, 9);
// Desde a decisão #236 arquivos de conteúdo igual reaproveitam o mesmo arquivo (SHA-256): cada envio leva o nome gravado no começo para ter conteúdo próprio
const imagemUnica = (nome) => { const b = Buffer.from(imagem); b.write(nome, 0); return b; };
const enviar = async (cookie, nome) => {
  const fd = new FormData(); fd.set('arquivo', new Blob([imagemUnica(nome)], { type: 'image/png' }), nome);
  const r = await fetch(BASE + '/api/campanhas/arquivo', { method: 'POST', headers: { cookie }, body: fd });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { status: r.status, j };
};
(async () => {
  sql(`delete from "Arquivo" where nome like 't60-%'`); sql(`delete from "TentativaLogin"`);
  const b = await chromium.launch();
  try {
    const c = await b.newContext(); const p = await c.newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', 'ana@empresaexemplo.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    const cookie = (await c.cookies()).map((k) => `${k.name}=${k.value}`).join('; ');

    // 1) Vários envios ao mesmo tempo, depois de uma pausa (o cache da manutenção vence em 3 s)
    for (let rodada = 1; rodada <= 3; rodada++) {
      await espera(4000);
      const r = await Promise.all(Array.from({ length: 15 }, (_, i) => enviar(cookie, `t60-r${rodada}-${i}.png`)));
      const certos = r.filter((x) => x.status === 200 && x.j && x.j.ok).length;
      ok(`Rodada ${rodada}: 15 envios ao mesmo tempo, todos certos`, certos === 15, `${certos}/15`);
    }
    ok('Os 45 arquivos foram gravados', sql(`select count(*) from "Arquivo" where nome like 't60-%'`) === '45');

    // 2) Sem login é recusado
    const sem = await fetch(BASE + '/api/campanhas/arquivo', { method: 'POST', body: (() => { const f = new FormData(); f.set('arquivo', new Blob([imagem], { type: 'image/png' }), 't60-sem-login.png'); return f; })() });
    ok('Sem login: acesso negado (403)', sem.status === 403);

    // 3) Durante a manutenção, usuário comum recebe 503 (a regra que o middleware aplicava antes)
    sql(`insert into "Manutencao" (id, ligada) values ('geral', true) on conflict (id) do update set ligada=true`);
    await espera(4000);
    const man = await enviar(cookie, 't60-manutencao.png');
    ok('Em manutenção: usuário comum recebe 503 e o arquivo não é gravado', man.status === 503 && sql(`select count(*) from "Arquivo" where nome='t60-manutencao.png'`) === '0', `status ${man.status}`);
    sql(`update "Manutencao" set ligada=false where id='geral'`);
    await espera(4000);
    const volta = await enviar(cookie, 't60-volta.png');
    ok('Manutenção desligada: o envio volta a funcionar', volta.status === 200 && volta.j && volta.j.ok);
  } catch (e) { ok('Teste terminou sem erro', false, String(e).slice(0, 160)); }
  finally { sql(`update "Manutencao" set ligada=false where id='geral'`); sql(`delete from "Arquivo" where nome like 't60-%'`); await b.close(); }
  console.log(res.join('\n')); const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`); process.exit(f ? 1 : 0);
})();
