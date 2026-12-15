// Conversa aberta no celular, estilo WhatsApp: balões com pontinha só no primeiro, selos de dia, hora com checks,
// imagem inline, emojis, câmera com prévia/legenda e botão de ir ao fim.
// Requer: site em http://localhost:3005 e Postgres com seed. Uso: node apps/web/tests/etapa110-conversa-aberta-whatsapp.e2e.cjs
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const zlib = require('zlib');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const SAIDA = process.env.SAIDA || '/tmp';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const U = sql(`select id from "Usuario" where email='usuario@disparopro.com.br'`);
const limpar = () => { sql(`delete from "Mensagem" where "leadId"='t110-1'`); sql(`delete from "Arquivo" where id in ('t110-arq','t110-vid','t110-doc')`); sql(`delete from "Lead" where id='t110-1'`); };
// PNG simples (cor sólida) para a "foto" da câmera
function png(w, h) {
  const crc = (b) => { let c, n, t = []; for (n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let r = 0xffffffff; for (const x of b) r = t[(r ^ x) & 255] ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0; };
  const ch = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = 230; raw[o + 1] = 190; raw[o + 2] = 40; }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', ih), ch('IDAT', zlib.deflateSync(raw)), ch('IEND', Buffer.alloc(0))]);
}
(async () => {
  limpar();
  sql(`insert into "Lead"(id,codigo,nome,telefone,"usuarioId","codigoUsuario","ultimaMensagemEm","naoLidas","atualizadoEm") values ('t110-1','T1101','Contato Teste','5511999990001','${U}',9901,now(),0,now())`);
  const msgs = [['LEAD', 'Oi, tudo bem?', '2 days'], ['LEAD', 'Quero saber o preço', '2 days'], ['IA', 'Olá! Claro, posso ajudar 😊', '1 day'], ['USUARIO', 'Segue a proposta', '1 day'], ['USUARIO', 'Qualquer dúvida me chame', '1 day'], ['LEAD', 'Fechado!', '1 hour']];
  msgs.forEach(([a, t, ago], i) => sql(`insert into "Mensagem"(id,"leadId",autor,texto,"criadoEm",entrega,voz,tipo) values ('t110-1-m${i}','t110-1','${a}','${t}', now() - interval '${ago}', ${a === 'LEAD' ? 0 : 3}, false, 'texto')`));
  for (let i = 0; i < 25; i++) sql(`insert into "Mensagem"(id,"leadId",autor,texto,"criadoEm",entrega,voz,tipo) values ('t110-1-x${i}','t110-1','LEAD','Linha de enchimento ${i}', now() - interval '50 minutes' + interval '${i} seconds', 0, false, 'texto')`);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ ...devices['Pixel 7'], viewport: { width: 360, height: 780 } })).newPage();
    const erros = []; p.on('pageerror', (e) => erros.push(e.message));
    await p.goto(BASE + '/login'); await p.fill('input[type=email]', 'usuario@disparopro.com.br'); await p.fill('input[type=password]', 'User@12345678');
    await p.click('button[type=submit]:has-text("Entrar")'); await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 });
    await p.goto(BASE + '/conversas?lead=t110-1'); await p.waitForSelector('[data-testid=balao]'); await p.evaluate(() => { document.querySelector('[data-testid=popup-sem-conexao]')?.remove(); document.querySelector('nextjs-portal')?.remove(); });
    await p.waitForTimeout(600);
    ok('Barra "FilaPro Leads" some com a conversa aberta', !(await p.locator('header.cm-barra').isVisible()));
    ok('Há selos de dia (Hoje e Ontem)', (await p.locator('[data-testid=selo-dia]').allInnerTexts()).join('|').includes('Ontem'));
    // pontinha: só no primeiro de cada sequência
    const pontas = await p.$$eval('[data-testid=balao]', (els) => els.slice(0, 5).map((e) => e.classList.contains('cm-ponta')));
    ok('Só o primeiro balão da sequência tem a pontinha', JSON.stringify(pontas) === JSON.stringify([true, false, true, false, false]), JSON.stringify(pontas));
    ok('Meus balões têm checks de entrega', (await p.locator('[data-testid=balao] [data-testid=marcas-entrega]').count()) >= 2);
    ok('Botão de telefone abre o discador (tel:)', /^tel:\+5511999990001$/.test((await p.locator('[data-testid=ligar-contato]').getAttribute('href')) || ''));
    ok('Sem rolagem lateral', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    ok('Botão de ir ao fim aparece só quando rola para cima', (await p.locator('[data-testid=ir-ao-fim]').count()) === 0);
    await p.evaluate(() => { const a = document.querySelector('[data-testid=area-mensagens]'); a.scrollTop = 0; }); await p.waitForTimeout(400);
    ok('Rolou para cima: botão aparece', await p.locator('[data-testid=ir-ao-fim]').isVisible());
    await p.click('[data-testid=ir-ao-fim]'); await p.waitForTimeout(900);
    ok('Clicar leva ao fim e o botão some', (await p.locator('[data-testid=ir-ao-fim]').count()) === 0);
    await p.screenshot({ path: `${SAIDA}/c110-conversa.png` });
    // emojis
    await p.locator('[data-testid=abrir-emojis]').click({ force: true }); await p.waitForTimeout(300);
    ok('Painel de emojis abre', await p.locator('[data-testid=painel-emojis]').isVisible());
    await p.locator('[data-testid=emoji]').nth(0).click(); await p.locator('[data-testid=emoji]').nth(1).click();
    ok('Emoji entra na caixa de texto', (await p.inputValue('#conv-texto')).length >= 2, await p.inputValue('#conv-texto'));
    await p.click('[data-testid=emoji-apagar]');
    ok('Apagar tira um emoji inteiro', (await p.inputValue('#conv-texto')) === '😀', await p.inputValue('#conv-texto'));
    await p.screenshot({ path: `${SAIDA}/c110-emojis.png` });
    await p.locator('[data-testid=abrir-emojis]').click({ force: true }); await p.fill('#conv-texto', '');
    // câmera
    ok('Ícone da câmera aparece com a caixa vazia', await p.locator('[data-testid=abrir-camera]').isVisible());
    await p.click('[data-testid=abrir-camera]');
    ok('Câmera pergunta foto ou vídeo', await p.locator('[data-testid=camera-foto]').isVisible() && await p.locator('[data-testid=camera-video]').isVisible());
    await p.setInputFiles('[data-testid=entrada-camera-foto]', { name: 'foto.png', mimeType: 'image/png', buffer: png(800, 600) });
    await p.waitForSelector('[data-testid=previa-foto-img]');
    ok('Foto tirada abre a prévia com legenda', await p.locator('[data-testid=legenda-foto]').isVisible());
    await p.screenshot({ path: `${SAIDA}/c110-previa.png` });
    // O envio real depende do serviço 24/7 (não roda no teste local): confere que o pedido de envio sai
    const envio = p.waitForRequest((r) => r.method() === 'POST' && r.url().includes('/conversas?lead=t110-1'), { timeout: 8000 }).then(() => true, () => false);
    await p.fill('[data-testid=legenda-foto]', 'Foto de teste'); await p.click('[data-testid=enviar-foto]');
    ok('Enviar a foto dispara o envio da mensagem', await envio);
    await p.waitForSelector('[data-testid=erro-foto-envio]', { timeout: 15000 }).catch(() => {});
    ok('Se o envio falhar, o motivo aparece DENTRO da tela da foto, que continua aberta', (await p.locator('[data-testid=erro-foto-envio]').isVisible()) && (await p.locator('[data-testid=previa-foto]').isVisible()), await p.locator('[data-testid=erro-foto-envio]').innerText().catch(() => ''));
    await p.screenshot({ path: `${SAIDA}/c110-erro-envio.png` });
    await p.click('button[aria-label=Cancelar]');
    ok('Cancelar fecha a tela da foto', (await p.locator('[data-testid=previa-foto]').count()) === 0);
    // Folha de anexos (clipe): botões, escolher documento -> tela de confirmação; Meus arquivos; "voltar" fecha só a folha
    await p.evaluate(() => document.querySelector('nextjs-portal')?.remove());
    await p.click('[data-testid=abrir-anexos]');
    ok('Clipe abre a folha com Galeria, Câmera, Documento, Vídeo, Áudio e Meus arquivos', (await p.locator('[data-testid=folha-anexos] button[data-testid^=anexo-]').count()) === 6);
    await p.goBack(); await p.waitForTimeout(400);
    ok('"Voltar" fecha só a folha e continua na conversa', (await p.locator('[data-testid=folha-anexos]').count()) === 0 && /lead=t110-1/.test(p.url()));
    await p.click('[data-testid=abrir-anexos]');
    await p.setInputFiles('[data-testid=entrada-documento]', { name: 'proposta.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 teste') });
    await p.waitForSelector('[data-testid=previa-arquivo]', { timeout: 8000 }).catch(() => {});
    ok('Documento escolhido abre a confirmação com nome e legenda', (await p.locator('[data-testid=previa-arquivo]').innerText().catch(() => '')).includes('proposta.pdf') && (await p.locator('[data-testid=legenda-foto]').isVisible()));
    await p.click('button[aria-label=Cancelar]');
    await p.click('[data-testid=abrir-anexos]'); await p.click('[data-testid=anexo-meus-arquivos]');
    ok('Meus arquivos mostra a lista (ou o aviso de vazia)', await p.locator('[data-testid=lista-meus-arquivos]').isVisible());
    await p.goBack(); await p.waitForTimeout(400);
    // Imagem já recebida aparece dentro do balão
    sql(`insert into "Arquivo"(id,"usuarioId",nome,tipo,tamanho) values ('t110-arq','${U}','bananas.png','image/png',100) on conflict do nothing`);
    sql(`insert into "Mensagem"(id,"leadId",autor,texto,"criadoEm",entrega,voz,tipo,"arquivoId") values ('t110-1-img','t110-1','LEAD','Olha só', now(), 0, false, 'imagem','t110-arq')`);
    await p.goto(BASE + '/conversas?lead=t110-1'); await p.waitForSelector('[data-testid=imagem-inline]', { timeout: 8000 }).catch(() => {});
    ok('A imagem aparece dentro do balão', (await p.locator('[data-testid=imagem-inline]').count()) >= 1);
    // Tocar na imagem abre o visor dentro do app; o "voltar" fecha o visor e NÃO sai da conversa
    await p.evaluate(() => document.querySelector('nextjs-portal')?.remove());
    await p.locator('[data-testid=abrir-imagem]').first().click();
    ok('Tocar na imagem abre o visor dentro do app', await p.locator('[data-testid=visor-imagem]').isVisible());
    await p.goBack(); await p.waitForTimeout(600);
    ok('"Voltar" fecha o visor e continua na conversa', (await p.locator('[data-testid=visor-imagem]').count()) === 0 && /\/conversas\?lead=t110-1/.test(p.url()) && (await p.locator('[data-testid=area-mensagens]').isVisible()));
    await p.locator('[data-testid=abrir-imagem]').first().click(); await p.click('[data-testid=fechar-visor]'); await p.waitForTimeout(600);
    ok('O ✕ também fecha o visor e continua na conversa', (await p.locator('[data-testid=visor-imagem]').count()) === 0 && /\/conversas\?lead=t110-1/.test(p.url()));
    // Vídeo e documento também abrem dentro do app, e o "voltar" fecha só o visor
    sql(`insert into "Arquivo"(id,"usuarioId",nome,tipo,tamanho) values ('t110-vid','${U}','video.mp4','video/mp4',100),('t110-doc','${U}','proposta.pdf','application/pdf',100) on conflict do nothing`);
    sql(`insert into "Mensagem"(id,"leadId",autor,texto,"criadoEm",entrega,voz,tipo,"arquivoId","arquivoNome") values ('t110-1-vid','t110-1','USUARIO','', now(), 3, false, 'video','t110-vid','video.mp4'),('t110-1-doc','t110-1','USUARIO','', now(), 3, false, 'documento','t110-doc','proposta.pdf')`);
    await p.goto(BASE + '/conversas?lead=t110-1'); await p.waitForSelector('[data-testid=abrir-anexo]', { timeout: 8000 }).catch(() => {});
    await p.evaluate(() => document.querySelector('nextjs-portal')?.remove());
    await p.locator('[data-testid=abrir-anexo]').first().click();
    await p.locator('[data-testid=visor-video]').waitFor({ timeout: 5000 }).catch(() => {}); // o visor abre um instante depois do toque
    ok('Vídeo abre no visor com player', (await p.locator('[data-testid=visor-video]').count()) === 1);
    await p.goBack(); await p.waitForTimeout(500);
    ok('"Voltar" fecha o visor do vídeo e continua na conversa', (await p.locator('[data-testid=visor-imagem]').count()) === 0 && /lead=t110-1/.test(p.url()));
    await p.locator('[data-testid=abrir-anexo]').last().click();
    await p.locator('[data-testid=baixar-documento]').waitFor({ timeout: 5000 }).catch(() => {});
    ok('Documento abre no visor com botão de baixar', await p.locator('[data-testid=baixar-documento]').isVisible());
    await p.goBack(); await p.waitForTimeout(500);
    ok('"Voltar" fecha o visor do documento e continua na conversa', (await p.locator('[data-testid=visor-imagem]').count()) === 0 && /lead=t110-1/.test(p.url()));
    await p.waitForTimeout(800); await p.screenshot({ path: `${SAIDA}/c110-imagem.png` });
    ok('Sem erros de página', erros.length === 0, erros.join(' | '));
    // computador inalterado
    const pc = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    await pc.goto(BASE + '/login'); await pc.fill('input[type=email]', 'usuario@disparopro.com.br'); await pc.fill('input[type=password]', 'User@12345678');
    await pc.click('button[type=submit]:has-text("Entrar")'); await pc.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 });
    await pc.goto(BASE + '/conversas?lead=t110-1'); await pc.waitForSelector('[data-testid=conversa]');
    ok('Computador: sem câmera/emoji do celular e sem selos', (await pc.locator('[data-testid=abrir-emojis]').count()) === 0 && (await pc.locator('[data-testid=selo-dia]').count()) === 0);
  } finally { await b.close(); limpar(); }
  console.log(res.join('\n')); process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})().catch((e) => { console.error(e); try { limpar(); } catch {} process.exit(1); });
