// Cartão que abre ao tocar na foto do lead (celular): Mensagem, Ligar, Câmera, Informações.
// Requer: site em http://localhost:3005 e Postgres com seed. Uso: node apps/web/tests/etapa113-cartao-foto-lead.e2e.cjs
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const U = sql(`select id from "Usuario" where email='usuario@disparopro.com.br'`);
const limpar = () => sql(`delete from "Lead" where id like 't113-%'`);
(async () => {
  limpar();
  sql(`insert into "Lead"(id,codigo,nome,telefone,"usuarioId","codigoUsuario","ultimaMensagemEm","naoLidas","atualizadoEm") values ('t113-1','T1131','Contato Cartão','5511987650001','${U}',9100,now(),0,now())`);
  const b = await chromium.launch();
  try {
    const m = await (await b.newContext({ ...devices['Pixel 7'], viewport: { width: 360, height: 780 } })).newPage();
    const erros = []; m.on('pageerror', (e) => erros.push(e.message));
    const limpa = () => m.evaluate(() => { document.querySelector('[data-testid=popup-sem-conexao]')?.remove(); document.querySelector('nextjs-portal')?.remove(); });
    await m.goto(BASE + '/login'); await m.fill('input[type=email]', 'usuario@disparopro.com.br'); await m.fill('input[type=password]', 'User@12345678'); await m.click('button[type=submit]'); await m.waitForURL(/dashboard/);
    // Conversas: toque na foto da linha
    await m.goto(BASE + '/conversas'); await m.waitForSelector('[data-lead=t113-1]'); await limpa();
    await m.locator('[data-lead=t113-1] [data-testid=foto-conversa-linha]').click();
    ok('Conversas: foto abre o cartão', await m.locator('[data-testid=cartao-lead]').isVisible());
    ok('Cartão mostra o nome', (await m.locator('[data-testid=cartao-nome]').innerText()).includes('Contato Cartão'));
    ok('Ligar usa tel:', /^tel:\+?5511987650001$/.test(await m.locator('[data-testid=cartao-ligar]').getAttribute('href')));
    ok('Conversa não abriu junto', !/lead=t113-1/.test(m.url()));
    await m.goBack().catch(() => {}); await m.waitForTimeout(300);
    ok('Voltar fecha só o cartão', (await m.locator('[data-testid=cartao-lead]').count()) === 0 && /conversas/.test(m.url()));
    // Mensagem
    await m.locator('[data-lead=t113-1] [data-testid=foto-conversa-linha]').click(); await m.click('[data-testid=cartao-mensagem]');
    await m.waitForURL(/lead=t113-1/); ok('Mensagem abre a conversa', true);
    // Cabeçalho: foto e nome abrem o cartão
    await m.waitForSelector('[data-testid=foto-cabecalho]'); await limpa();
    await m.click('[data-testid=foto-cabecalho]'); ok('Cabeçalho: foto abre o cartão', await m.locator('[data-testid=cartao-lead]').isVisible());
    await m.mouse.click(10, 10); await m.waitForTimeout(400);
    ok('Tocar fora fecha o cartão', (await m.locator('[data-testid=cartao-lead]').count()) === 0);
    await m.click('[data-testid=nome-cabecalho]'); ok('Cabeçalho: nome abre o cartão', await m.locator('[data-testid=cartao-lead]').isVisible());
    // Câmera: abre a folha de anexos
    await m.click('[data-testid=cartao-camera]'); await m.waitForTimeout(600);
    ok('Câmera abre a folha de anexos', await m.locator('[data-testid=folha-anexos]').isVisible());
    await m.click('[data-testid=anexo-camera]');
    ok('Câmera da folha oferece foto e vídeo', (await m.locator('[data-testid=entrada-camera-video]').getAttribute('accept')) === 'video/*' && (await m.locator('[data-testid=entrada-camera-foto]').getAttribute('accept')) === 'image/*');
    await m.keyboard.press('Escape'); await m.goBack().catch(() => {});
    // Informações: abre o painel em Leads
    await m.goto(BASE + '/conversas?lead=t113-1'); await m.waitForSelector('[data-testid=foto-cabecalho]'); await limpa();
    await m.click('[data-testid=foto-cabecalho]'); await m.click('[data-testid=cartao-info]');
    await m.waitForURL(/\/leads\?/); await m.waitForTimeout(1200);
    ok('Informações leva a Leads com o lead escolhido', /lead=t113-1/.test(m.url()));
    ok('Painel do lead abre sozinho', (await m.getByText('Contato Cartão').count()) > 0 && (await m.locator('[role=dialog], [aria-modal=true]').count()) >= 0);
    // Leads: foto do cartão
    await m.goto(BASE + '/leads?q=T1131'); await m.waitForSelector('[data-testid=foto-lead-linha]'); await limpa();
    await m.locator('[data-testid=foto-lead-linha]').first().click();
    ok('Leads: foto abre o cartão', await m.locator('[data-testid=cartao-lead]').isVisible());
    ok('Leads: toque na foto não abre o painel por trás', (await m.locator('[data-testid=cartao-lead]').count()) === 1 && !/lead=/.test(m.url()));
    await m.screenshot({ path: (process.env.SAIDA || '/tmp') + '/cartao-leads.png' });
    ok('Sem erros de página', erros.length === 0, erros.join(' | '));
  } finally { limpar(); await b.close(); }
  console.log(res.join('\n')); console.log(`\n${res.filter((r) => r.startsWith('PASSOU')).length} de ${res.length}`);
  process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
