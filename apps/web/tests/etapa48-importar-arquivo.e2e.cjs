// Teste de ponta a ponta da decisão #210: botão "Importar arquivo selecionado" na tela de Leads e mensagem fixa quando o arquivo não tem leads.
// Uso: node apps/web/tests/etapa48-importar-arquivo.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await espera(250); } return false; };
(async () => {
  // O teste de WhatsApp na importação exige o WhatsApp do dono conectado (#213)
  sql(`insert into "WhatsappSessao"(id,"usuarioId",status,"atualizadoEm") select id,id,'CONECTADO',now() from "Usuario" where email='usuario@disparopro.com.br' on conflict (id) do update set status='CONECTADO'`);
  sql(`delete from "Lead" where nome like 'Tqy %'`);
  const b = await chromium.launch();
  try {
    const c = await b.newContext({ viewport: { width: 700, height: 1000 } }); const p = await c.newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.fill('#email', 'usuario@disparopro.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/leads'); await espera(1200);
    await p.fill('input[aria-label^="Nome do novo pacote"]', 'Pacote T48'); // pacote obrigatório (#355)
    ok('Antes de escolher o arquivo não há botão de importar', (await p.locator('[data-testid=importar-arquivo-selecionado]').count()) === 0);
    // Planilha só com o cabeçalho (como um modelo em branco)
    await p.setInputFiles('#arquivo', { name: 'modelo_importacao_leads.csv', mimeType: 'text/csv', buffer: Buffer.from('nome;telefone\n', 'utf-8') }); await espera(500);
    ok('Escolhido o arquivo, aparece o botão "Importar arquivo selecionado" com o nome do arquivo', (await p.locator('[data-testid=importar-arquivo-selecionado]').count()) === 1 && /modelo_importacao_leads\.csv/.test(await p.locator('[data-testid=arquivo-escolhido]').innerText()));
    await p.click('[data-testid=importar-arquivo-selecionado]'); await espera(1200);
    ok('Arquivo sem leads: a mensagem fica na tela (não só num aviso que some)', (await p.locator('[data-testid=erro-arquivo]').count()) === 1 && /Nenhum telefone válido/.test(await p.locator('[data-testid=erro-arquivo]').innerText()));
    await p.screenshot({ path: OUT + '/importar-arquivo-erro.png', fullPage: true });
    // Arquivo com leads
    await p.setInputFiles('#arquivo', { name: 'leads.csv', mimeType: 'text/csv', buffer: Buffer.from('nome;telefone\nTqy Ana;(11) 97000-1111\nTqy Bia;(11) 97000-2222\n', 'utf-8') }); await espera(500);
    ok('Ao trocar de arquivo a mensagem de erro some e o botão volta', (await p.locator('[data-testid=erro-arquivo]').count()) === 0 && (await p.locator('[data-testid=importar-arquivo-selecionado]').count()) === 1);
    await p.click('[data-testid=importar-arquivo-selecionado]'); await espera(1500);
    ok('O botão lê o arquivo e mostra o resumo para conferir', /2 com telefone válido/.test(await p.locator('[data-testid=resumo-arquivo]').innerText()));
    await p.screenshot({ path: OUT + '/importar-arquivo-resumo.png', fullPage: true });
    await p.click('button:has-text("Salvar 2 leads")');
    ok('Salvar cria os leads do arquivo', await ate(() => sql(`select count(*) from "Lead" where nome like 'Tqy %'`) === '2', 30000));
    ok('Depois de salvar o botão some (arquivo limpo)', await ate(async () => (await p.locator('[data-testid=importar-arquivo-selecionado]').count()) === 0));
    await c.close();
  } catch (e) { ok('Erro inesperado', false, String(e.message).split('\n')[0].slice(0, 160)); }
  finally { sql(`delete from "Lead" where nome like 'Tqy %'`); sql(`delete from "PacoteLeads" where nome='Pacote T48'`); sql(`delete from "WhatsappSessao" where "usuarioId" in (select id from "Usuario" where email='usuario@disparopro.com.br') and creds is null`); await b.close(); }
  const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(res.join('\n')); console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`);
  process.exit(f ? 1 : 0);
})();
