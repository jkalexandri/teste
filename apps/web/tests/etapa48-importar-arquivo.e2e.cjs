// Teste de ponta a ponta da decisão #210: importação de arquivo na tela de Leads e mensagem fixa quando o arquivo não tem leads.
// Atualizado para o popup "Adicionar leads" (decisão #366): o arquivo é lido assim que é escolhido (sem botão de importar) e o resumo traz "Salvar N leads".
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
    // Tela larga: o cadastro do PC fica num painel só (abaixo de 1024 px é o layout de celular, em 3 passos)
    const c = await b.newContext({ viewport: { width: 1280, height: 1000 } }); const p = await c.newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.fill('#email', 'usuario@disparopro.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/leads'); await p.locator('[data-testid=abrir-adicionar]').waitFor(); await espera(900); // o popup pode abrir sozinho logo depois de carregar
    if (!(await p.locator('[data-testid=gaveta-adicionar]').isVisible())) await p.click('[data-testid=abrir-adicionar]');
    await p.fill('input[aria-label^="Nome do novo pacote"]', 'Pacote T48'); // pacote obrigatório (#355)
    ok('Antes de escolher o arquivo não há resumo para conferir', (await p.locator('[data-testid=resumo-arquivo]').count()) === 0);
    // Planilha só com o cabeçalho (como um modelo em branco): o arquivo é lido na hora, sem botão
    await p.setInputFiles('#arquivo', { name: 'modelo_importacao_leads.csv', mimeType: 'text/csv', buffer: Buffer.from('nome;telefone\n', 'utf-8') });
    ok('Arquivo sem leads: a mensagem fica na tela (não só num aviso que some)', await ate(async () => (await p.locator('[data-testid=erro-arquivo]').count()) === 1 && /Nenhum telefone válido/.test(await p.locator('[data-testid=erro-arquivo]').innerText())));
    ok('O nome do arquivo escolhido aparece no campo', /modelo_importacao_leads\.csv/.test(await p.locator('[data-testid=nome-arquivo]').innerText()));
    await p.screenshot({ path: OUT + '/importar-arquivo-erro.png', fullPage: true });
    await p.click('[data-testid=popup-erro-arquivo-ok]'); // fecha o aviso (botão OK)
    // Arquivo com leads
    await p.setInputFiles('#arquivo', { name: 'leads.csv', mimeType: 'text/csv', buffer: Buffer.from('nome;telefone\nTqy Ana;(11) 97000-1111\nTqy Bia;(11) 97000-2222\n', 'utf-8') });
    ok('O arquivo novo é lido sozinho: o resumo mostra 2 telefones válidos e não há mensagem de erro', await ate(async () => (await p.locator('[data-testid=erro-arquivo]').count()) === 0 && /2\s+telefones válidos/.test(await p.locator('[data-testid=resumo-arquivo]').innerText().catch(() => ''))));
    await p.screenshot({ path: OUT + '/importar-arquivo-resumo.png', fullPage: true });
    await p.click('[data-testid=salvar-importacao]');
    ok('Salvar cria os leads do arquivo', await ate(() => sql(`select count(*) from "Lead" where nome like 'Tqy %'`) === '2', 30000));
    ok('Depois de salvar o resumo some (arquivo limpo)', await ate(async () => (await p.locator('[data-testid=resumo-arquivo]').count()) === 0));
    await c.close();
  } catch (e) { ok('Erro inesperado', false, String(e.message).split('\n')[0].slice(0, 160)); }
  finally { sql(`delete from "Lead" where nome like 'Tqy %'`); sql(`delete from "PacoteLeads" where nome='Pacote T48'`); sql(`delete from "WhatsappSessao" where "usuarioId" in (select id from "Usuario" where email='usuario@disparopro.com.br') and creds is null`); await b.close(); }
  const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(res.join('\n')); console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`);
  process.exit(f ? 1 : 0);
})();
