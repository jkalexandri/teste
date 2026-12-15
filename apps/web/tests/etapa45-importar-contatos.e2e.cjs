// Teste de ponta a ponta da decisão #206: "Importar dos contatos" (seletor do Android simulado e arquivo .vcf), com busca enquanto se digita.
// Uso: node apps/web/tests/etapa45-importar-contatos.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await espera(250); } return false; };
const CONTATOS = [
  { name: ['Tqx Maria Souza'], tel: ['(11) 98234-5678'] },
  { name: ['Tqx Marcos Lima'], tel: ['(21) 99876-5432'] },
  { name: ['Tqx João Pereira'], tel: ['(31) 97777-1234', '(31) 3333-4444'] },
  { name: ['Tqx Ana Paula'], tel: ['(41) 96666-7777'] },
  { name: ['Tqx Sem Número'], tel: ['123'] },
];
const VCF = `BEGIN:VCARD\nVERSION:3.0\nFN:Tqx José Ávila\nTEL;TYPE=CELL:(51) 95555-1111\nEND:VCARD\nBEGIN:VCARD\nVERSION:3.0\nFN:Tqx Carla Dias\nTEL:+55 61 94444-2222\nEND:VCARD\nBEGIN:VCARD\nVERSION:3.0\nFN:Tqx Número Ruim\nTEL:12\nEND:VCARD\n`;

(async () => {
  // O teste de WhatsApp na importação exige o WhatsApp do dono conectado (#213)
  sql(`insert into "WhatsappSessao"(id,"usuarioId",status,"atualizadoEm") select id,id,'CONECTADO',now() from "Usuario" where email='usuario@disparopro.com.br' on conflict (id) do update set status='CONECTADO'`);
  sql(`delete from "Lead" where nome like 'Tqx %'`);
  const b = await chromium.launch();
  const entrar = async (p) => { await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.fill('#email', 'usuario@disparopro.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard'); };
  const contar = async (p) => Number(await p.locator('[data-testid=contagem-contatos] b').first().innerText());
  // Abre o popup "Adicionar leads" (decisão #366) na aba Contatos e dá nome ao pacote (obrigatório, #355). O popup pode abrir sozinho logo depois de carregar.
  const abrirContatos = async (p, pacote) => {
    await p.locator('[data-testid=abrir-adicionar]').waitFor(); await espera(900);
    if (!(await p.locator('[data-testid=gaveta-adicionar]').isVisible())) await p.click('[data-testid=abrir-adicionar]');
    await p.click('[data-testid=aba-contatos]');
    const nome = p.locator('input[aria-label^="Nome do novo pacote"]');
    if (await nome.isVisible().catch(() => false)) await nome.fill(pacote);
  };
  try {
    // ===== 1. Seletor de contatos do Android (simulado) =====
    // Tela larga (1280): abaixo de 1024 px é o layout de celular, em 3 passos
    const c1 = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p1 = await c1.newPage();
    await p1.addInitScript((lista) => { window.ContactsManager = function () {}; Object.defineProperty(navigator, 'contacts', { value: { select: async () => lista }, configurable: true }); }, CONTATOS);
    await entrar(p1); await p1.goto(BASE + '/leads'); await abrirContatos(p1, 'Pacote T45');
    ok('Botão "Importar dos contatos" na tela de Leads', (await p1.locator('[data-testid=importar-contatos]').count()) === 1);
    ok('No Android há também o botão do arquivo .vcf (busca e marcação livres)', (await p1.locator('[data-testid=importar-vcf]').count()) === 1);
    await p1.click('[data-testid=importar-contatos]'); await espera(600);
    ok('O seletor abre a lista de contatos (com os 2 números do João em linhas separadas)', (await p1.locator('[data-testid=painel-contatos]').count()) === 1 && (await contar(p1)) === 6, String(await contar(p1)));
    ok('O número inválido aparece desabilitado e não conta como marcado', (await p1.locator('text=número inválido').count()) === 1 && (await p1.locator('[data-testid=marcados-contatos]').innerText()) === '5');
    // Busca enquanto digita: os nomes vão sumindo
    const campo = p1.locator('[data-testid=busca-contatos]');
    await campo.pressSequentially('m', { delay: 80 }); await espera(200);
    const comM = await contar(p1);
    await campo.pressSequentially('ar', { delay: 80 }); await espera(200);
    const comMar = await contar(p1);
    await campo.pressSequentially('i', { delay: 80 }); await espera(200);
    const comMari = await contar(p1);
    ok('Os nomes somem à medida que se digita ("m" → "mar" → "mari")', comM > comMar && comMar > comMari && comMari === 1, `${comM} > ${comMar} > ${comMari}`);
    ok('Sobra só a "Maria Souza"', /Maria Souza/.test(await p1.locator('[data-testid=lista-contatos]').innerText()) && !/Marcos/.test(await p1.locator('[data-testid=lista-contatos]').innerText()));
    await campo.fill(''); await espera(200);
    ok('Apagando a busca os nomes voltam a aparecer', (await contar(p1)) === 6);
    await campo.fill('joao'); await espera(200);
    ok('A busca ignora acento e maiúsculas ("joao" acha "João")', (await contar(p1)) === 2);
    await campo.fill('99876'); await espera(200);
    ok('A busca também acha pelo número', (await contar(p1)) === 1 && /Marcos Lima/.test(await p1.locator('[data-testid=lista-contatos]').innerText()));
    await campo.fill('zzzz'); await espera(200);
    ok('Sem resultado mostra o aviso', (await p1.locator('[data-testid=sem-resultado-contatos]').count()) === 1);
    await campo.fill(''); await espera(200);
    await p1.screenshot({ path: OUT + '/importar-contatos.png' });
    // Desmarcar os da busca "ana" e salvar o resto
    await campo.fill('ana'); await espera(200);
    await p1.click('[data-testid=desmarcar-visiveis]'); await campo.fill(''); await espera(200);
    ok('"Desmarcar os da lista" desmarca só os que estão na busca', (await p1.locator('[data-testid=marcados-contatos]').innerText()) === '4');
    await p1.click('[data-testid=salvar-contatos]');
    ok('Salvar cria os leads marcados', await ate(() => sql(`select count(*) from "Lead" where nome like 'Tqx %'`) === '4'), sql(`select string_agg(nome||':'||telefone, ' | ') from "Lead" where nome like 'Tqx %'`));
    ok('Quem foi desmarcado e o número inválido não entram', sql(`select count(*) from "Lead" where nome in ('Tqx Ana Paula','Tqx Sem Número')`) === '0');
    ok('O telefone entra com o código do país', sql(`select telefone from "Lead" where nome='Tqx Maria Souza'`) === '5511982345678');
    ok('O painel fecha depois de salvar', await ate(async () => (await p1.locator('[data-testid=painel-contatos]').count()) === 0));
    await c1.close();
    sql(`delete from "Lead" where nome like 'Tqx %'`);

    // ===== 2. Arquivo .vcf (iPhone, computador) =====
    const c2 = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p2 = await c2.newPage();
    await entrar(p2); await p2.goto(BASE + '/leads'); await abrirContatos(p2, 'Pacote T45b');
    ok('Sem seletor do aparelho, o botão pede o arquivo .vcf', /\.vcf/.test(await p2.locator('text=arquivo de contatos (.vcf)').innerText().catch(() => '')));
    await p2.setInputFiles('[data-testid=arquivo-contatos]', { name: 'contatos.vcf', mimeType: 'text/vcard', buffer: Buffer.from(VCF, 'utf-8') }); await espera(800);
    ok('O arquivo .vcf abre a lista com os contatos lidos', (await p2.locator('[data-testid=painel-contatos]').count()) === 1 && (await contar(p2)) === 3);
    await p2.locator('[data-testid=busca-contatos]').fill('avila'); await espera(200);
    ok('Busca sem acento acha "José Ávila" do arquivo', (await contar(p2)) === 1);
    await p2.locator('[data-testid=busca-contatos]').fill(''); await espera(200);
    await p2.click('[data-testid=salvar-contatos]');
    ok('Salvar cria os leads do arquivo (só os válidos)', await ate(() => sql(`select count(*) from "Lead" where nome like 'Tqx %'`) === '2', 40000));
    await c2.close();
    // Arquivo sem contatos
    const c3 = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p3 = await c3.newPage();
    await entrar(p3); await p3.goto(BASE + '/leads'); await abrirContatos(p3, 'Pacote T45c');
    await p3.setInputFiles('[data-testid=arquivo-contatos]', { name: 'vazio.vcf', mimeType: 'text/vcard', buffer: Buffer.from('nada aqui', 'utf-8') }); await espera(600);
    ok('Arquivo sem contatos mostra o aviso', (await p3.locator('[data-testid=aviso-contatos]').count()) === 1 && (await p3.locator('[data-testid=painel-contatos]').count()) === 0);
    await c3.close();
  } catch (e) { ok('Erro inesperado', false, String(e.message).split('\n')[0].slice(0, 160)); }
  finally { sql(`delete from "Lead" where nome like 'Tqx %'`); sql(`delete from "PacoteLeads" where nome like 'Pacote T45%'`); sql(`delete from "WhatsappSessao" where "usuarioId" in (select id from "Usuario" where email='usuario@disparopro.com.br') and creds is null`); await b.close(); }
  const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(res.join('\n')); console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`);
  process.exit(f ? 1 : 0);
})();
