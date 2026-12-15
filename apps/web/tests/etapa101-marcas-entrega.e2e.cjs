// Marcas de entrega nas mensagens enviadas (decisão #288): ✓ enviada, ✓✓ entregue, ✓✓ azul lida; antigas = ✓ cinza.
// Requer: site em http://localhost:3005 e Postgres com seed. Uso: node apps/web/tests/etapa101-marcas-entrega.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const OUT = process.argv[2] || '/tmp';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const U = sql(`select id from "Usuario" where email='usuario@disparopro.com.br'`);
const limpar = () => sql(`delete from "Lead" where id like 't101-%'`);
const msg = (id, autor, texto, entrega, min) => sql(`insert into "Mensagem"(id,"leadId",autor,texto,entrega,"criadoEm") values ('${id}','t101-l','${autor}','${texto}',${entrega}, now() - ${min} * interval '1 minute')`);
(async () => {
  limpar();
  sql(`insert into "Lead"(id,codigo,nome,telefone,"usuarioId","codigoUsuario","ultimaMensagemEm","atualizadoEm") values ('t101-l','T101L','Lead Marcas','5511911119999','${U}','U',now(),now())`);
  msg('t101-m1', 'LEAD', 'Oi do lead', 0, 6);
  msg('t101-m2', 'IA', 'Antiga sem informacao', 0, 5);
  msg('t101-m3', 'USUARIO', 'So enviada', 1, 4);
  msg('t101-m4', 'CAMPANHA', 'Entregue ao lead', 2, 3);
  msg('t101-m5', 'IA', 'Lida pelo lead', 3, 2);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Individual'); await p.fill('#email', 'usuario@disparopro.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]');
    await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    const ver = async (rotulo) => {
      await p.goto(BASE + '/conversas?lead=t101-l'); await p.waitForSelector('[data-testid=conversa]');
      const balao = (t) => p.locator(`[data-autor]:has-text("${t}")`).first();
      const marca = (t) => balao(t).locator('[data-testid=marcas-entrega]');
      // No celular a marca é um <svg> (#373): sem texto; o símbolo vem do data-entrega e a cor é o "stroke". No computador segue o <span> com ✓.
      const simbolo = (loc) => loc.evaluate((e) => (e instanceof SVGElement ? { enviada: '✓', entregue: '✓✓', lida: '✓✓' }[e.getAttribute('data-entrega')] : e.innerText));
      const corDe = (loc) => loc.evaluate((e) => { const s = getComputedStyle(e); return e instanceof SVGElement ? s.stroke : s.color; });
      const azulLida = rotulo === 'Celular' ? 'rgb(83, 189, 235)' : 'rgb(52, 183, 241)';
      ok(`${rotulo}: mensagem do lead não tem marca`, (await balao('Oi do lead').locator('[data-testid=marcas-entrega]').count()) === 0);
      ok(`${rotulo}: antiga (sem informação) mostra 1 ✓ cinza`, (await simbolo(marca('Antiga sem informacao'))) === '✓' && (await marca('Antiga sem informacao').getAttribute('data-entrega')) === 'enviada');
      ok(`${rotulo}: enviada mostra 1 ✓ cinza`, (await simbolo(marca('So enviada'))) === '✓');
      ok(`${rotulo}: entregue mostra ✓✓ cinza`, (await simbolo(marca('Entregue ao lead'))) === '✓✓' && (await marca('Entregue ao lead').getAttribute('data-entrega')) === 'entregue');
      const corLida = await corDe(marca('Lida pelo lead'));
      const corEntregue = await corDe(marca('Entregue ao lead'));
      // Lista da esquerda (v1.126.0): se a última mensagem é nossa, a prévia leva a marca de entrega
      const lista = p.locator('[data-testid=previa-lista]').first();
      ok(`${rotulo}: prévia da lista mostra a marca (última mensagem é da IA, lida = ✓✓ azul)`, (await lista.locator('[data-testid=marcas-entrega]').getAttribute('data-entrega')) === 'lida' && (await simbolo(lista.locator('[data-testid=marcas-entrega]'))) === '✓✓');
      ok(`${rotulo}: prévia da lista no texto certo`, /Lida pelo lead/.test(await lista.innerText()));
      const suporte = await p.locator('[data-testid=botao-suporte]').isVisible();
      ok(`${rotulo}: ícone do suporte ${rotulo === 'Celular' ? 'escondido' : 'visível'} nas Conversas IA`, rotulo === 'Celular' ? !suporte : suporte);
      const tamPrevia = rotulo === 'Celular' ? '14px' : '13px'; // celular: tamanho do WhatsApp (v1.130.8)
      ok(`${rotulo}: letras da lista com ${tamPrevia}`, (await lista.evaluate((e) => getComputedStyle(e).fontSize)) === tamPrevia);
      ok(`${rotulo}: lida mostra ✓✓ AZUL (diferente do cinza)`, (await simbolo(marca('Lida pelo lead'))) === '✓✓' && corLida === azulLida && corEntregue !== corLida, `${corLida} x ${corEntregue}`);
    };
    await ver('Computador');
    // Última mensagem do lead: a prévia não leva marca
    sql(`insert into "Lead"(id,codigo,nome,telefone,"usuarioId","codigoUsuario","ultimaMensagemEm","atualizadoEm") values ('t101-l2','T101M','Lead Ultimo Dele','5511911110000','${U}','U',now() + interval '1 minute',now())`);
    sql(`insert into "Mensagem"(id,"leadId",autor,texto,entrega) values ('t101-n1','t101-l2','LEAD','Mensagem dele',0)`);
    await p.goto(BASE + '/conversas?lead=t101-l2'); await p.waitForSelector('[data-testid=conversa]');
    ok('prévia com última mensagem do lead: sem marca', (await p.locator('[data-testid=previa-lista]').first().locator('[data-testid=marcas-entrega]').count()) === 0);
    sql(`delete from "Lead" where id='t101-l2'`);
    await p.screenshot({ path: `${OUT}/marcas-pc.png` });
    await p.setViewportSize({ width: 390, height: 844 });
    await ver('Celular');
    await p.screenshot({ path: `${OUT}/marcas-cel.png` });
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 300)); }
  finally { limpar(); await b.close(); }
  console.log(res.join('\n'));
})();
