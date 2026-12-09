// Etapa 137 (#369): importação inteligente de planilha — resumo, lista dos que não entram e DDD informado pelo usuário.
// Uso: node apps/web/tests/etapa137-importacao-inteligente.e2e.cjs [pasta-prints]
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || require('os').tmpdir();
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, ms = 40000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await espera(250); } return false; };
// Colunas fora de ordem, sem cabeçalho: nome com 2 telefones, fixo, sem DDD, sem nome
const CSV = 'Tqz Ana;(11) 97000-1111;(11) 97000-2222\n(11) 97000-3331;Tqz Bia\nTqz Caio;(11) 3456-7890\nTqz Dani;97000-4441\n';
(async () => {
  sql(`insert into "WhatsappSessao"(id,"usuarioId",status,"atualizadoEm") select id,id,'CONECTADO',now() from "Usuario" where email='usuario@disparopro.com.br' on conflict (id) do update set status='CONECTADO'`);
  const limpa = () => { sql(`delete from "Lead" where "pacoteId" in (select id from "PacoteLeads" where nome='Pacote T137')`); sql(`delete from "ImportacaoLeads" where "pacoteId" in (select id from "PacoteLeads" where nome='Pacote T137')`); sql(`delete from "PacoteLeads" where nome='Pacote T137'`); };
  limpa();
  const b = await chromium.launch();
  try {
    const c = await b.newContext({ viewport: { width: 700, height: 1100 } }); const p = await c.newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.fill('#email', 'usuario@disparopro.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/leads'); await espera(1200);
    await p.fill('input[aria-label^="Nome do novo pacote"]', 'Pacote T137');
    await p.setInputFiles('#arquivo', { name: 'planilha.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV, 'utf-8') }); await espera(400);
    await p.click('[data-testid=importar-arquivo-selecionado]'); await espera(1500);
    const cont = await p.locator('[data-testid=contagem-arquivo]').innerText();
    ok('Resumo: 3 válidos (nome com 2 telefones + 1 sem nome na ordem trocada)', /3 com telefone válido/.test(cont), cont.replace(/\n/g, ' | ').slice(0, 200));
    ok('Resumo: conta fixo e sem DDD como não importados', /2 não serão importados/.test(cont) && /1 sem DDD/.test(cont) && /1 fixo/.test(cont));
    await p.click('[data-testid=lista-nao-importados] summary');
    const lista = await p.locator('[data-testid=lista-nao-importados]').innerText();
    ok('A lista mostra linha, telefone e motivo', /Sem DDD/.test(lista) && /Fixo/.test(lista) && /Tqz Dani/.test(lista));
    ok('O botão de DDD só aparece com número sem DDD e começa desabilitado', (await p.locator('[data-testid=ddd-arquivo]').count()) === 1 && await p.locator('[data-testid=aplicar-ddd]').isDisabled());
    await p.screenshot({ path: OUT + '/importacao-inteligente-resumo.png', fullPage: true });
    await p.fill('[data-testid=ddd-campo]', '21'); await p.click('[data-testid=aplicar-ddd]'); await espera(1500);
    const cont2 = await p.locator('[data-testid=contagem-arquivo]').innerText();
    ok('Com o DDD informado o número sem DDD entra (4 válidos, 1 usou o DDD)', /4 com telefone válido/.test(cont2) && /usa o DDD 21|usam o DDD 21/.test(cont2) && !/sem DDD/.test(cont2), cont2.replace(/\n/g, ' | ').slice(0, 220));
    await p.click('button:has-text("Salvar 4 leads")');
    ok('Salvar cria os 4 leads (digitos com 55)', await ate(() => sql(`select count(*) from "Lead" where telefone in ('5511970001111','5511970002222','5511970003331','5521970004441')`) === '4'));
    ok('Mesmo nome com 2 telefones: "Tqz Ana" e "Tqz Ana - Tel 2"', sql(`select count(*) from "Lead" where nome in ('Tqz Ana','Tqz Ana - Tel 2')`) === '2');
    await c.close();
  } catch (e) { ok('Erro inesperado', false, String(e.message).split('\n')[0].slice(0, 160)); }
  finally { try { limpa(); sql(`delete from "Lead" where nome like 'Tqz %'`); } catch {} await b.close(); }
  const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(res.join('\n')); console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`);
  process.exit(f ? 1 : 0);
})();
