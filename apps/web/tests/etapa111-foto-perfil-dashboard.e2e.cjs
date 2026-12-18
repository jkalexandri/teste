// Foto do perfil no topo (quadrado arredondado, "Foto" quando vazio, trocar/remover) e Dashboard com título e rótulo azul.
// Requer: site em http://localhost:3005 e Postgres com seed. Uso: node apps/web/tests/etapa111-foto-perfil-dashboard.e2e.cjs
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const zlib = require('zlib');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const SAIDA = process.env.SAIDA || '/tmp';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
function png(w, h) {
  const crc = (b) => { let c, n, t = []; for (n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let r = 0xffffffff; for (const x of b) r = t[(r ^ x) & 255] ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0; };
  const ch = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = x % 255; raw[o + 1] = 120; raw[o + 2] = y % 255; }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', ih), ch('IDAT', zlib.deflateSync(raw)), ch('IEND', Buffer.alloc(0))]);
}
(async () => {
  sql(`delete from "FotoUsuario" where "usuarioId" in (select id from "Usuario" where email='usuario@disparopro.com.br')`);
  sql(`update "Usuario" set "fotoEm"=null where email='usuario@disparopro.com.br'`);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 700 } })).newPage();
    const erros = []; p.on('pageerror', (e) => erros.push(e.message));
    await p.goto(BASE + '/login'); await p.fill('input[type=email]', 'usuario@disparopro.com.br'); await p.fill('input[type=password]', 'User@12345678');
    await p.click('button[type=submit]:has-text("Entrar")'); await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 });
    await p.goto(BASE + '/dashboard'); await p.waitForSelector('[data-testid=foto-perfil]');
    await p.evaluate(() => { document.querySelector('[data-testid=popup-sem-conexao]')?.remove(); document.querySelector('nextjs-portal')?.remove(); });
    const h1 = await p.locator('h1').first().innerText();
    ok('Dashboard: título "Dashboard", sem saudação', h1.trim() === 'Dashboard' && !/Bom dia|Boa tarde|Boa noite/.test(await p.locator('main').innerText()), h1);
    const rot = p.locator('.cab-rotulo').first();
    const corRot = await rot.evaluate((e) => getComputedStyle(e).color); ok('Rótulo "Visão geral • data" na cor escura da paleta, legível no fundo claro (decisões #443/#444, tema claro; antes #436 = azul-claro no fundo escuro)', /^visão geral/i.test(await rot.innerText()) && corRot === 'rgb(11, 27, 58)', corRot + ' ' + (await rot.innerText()));
    ok('Sem foto: mostra o texto "Foto"', (await p.locator('[data-testid=foto-perfil]').innerText()).trim() === 'Foto');
    const r = await p.locator('[data-testid=foto-perfil]').evaluate((e) => getComputedStyle(e).borderRadius);
    ok('Quadrado de cantos arredondados', r === '13px', r);
    await p.screenshot({ path: `${SAIDA}/c111-semfoto.png`, clip: { x: 0, y: 0, width: 1280, height: 330 } });
    await p.setInputFiles('[data-testid=foto-perfil-arquivo]', { name: 'eu.png', mimeType: 'image/png', buffer: png(600, 400) });
    await p.waitForSelector('[data-testid=foto-perfil] img', { timeout: 15000 }).catch(() => {});
    ok('Foto enviada aparece no topo', (await p.locator('[data-testid=foto-perfil] img').count()) === 1);
    ok('Foto fica guardada (JPEG reduzido)', sql(`select count(*) from "FotoUsuario" where "usuarioId" in (select id from "Usuario" where email='usuario@disparopro.com.br') and length(dados) < 60000`) === '1');
    const st = await p.evaluate(async () => (await fetch('/api/eu/foto')).status);
    ok('Endereço da foto responde 200', st === 200);
    await p.screenshot({ path: `${SAIDA}/c111-comfoto.png`, clip: { x: 0, y: 0, width: 1280, height: 330 } });
    await p.click('[data-testid=foto-perfil]'); await p.click('[data-testid=remover-foto]'); await p.waitForTimeout(2000);
    ok('Remover volta ao "Foto"', (await p.locator('[data-testid=foto-perfil]').innerText()).trim() === 'Foto' && sql(`select count(*) from "FotoUsuario"`) === '0');
    ok('Sem erros de página', erros.length === 0, erros.join(' | '));
  } finally { await b.close(); }
  console.log(res.join('\n')); process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
