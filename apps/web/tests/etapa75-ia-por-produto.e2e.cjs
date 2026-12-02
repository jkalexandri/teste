// Teste da decisão #247 (Parte 2 dos produtos): "Testar uma pergunta de lead" por produto — a IA recebe os materiais em blocos por produto e o produto do lead.
// Requer: site em :3005, serviço 24/7 em :4000 (IA simulada) e Postgres com seed.
// Uso: node apps/web/tests/etapa75-ia-por-produto.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const EMP = sql(`select "empresaId" from "Usuario" where email='usuario@disparopro.com.br'`);
sql(`insert into "FichaEmpresa"(id,"empresaId",nome,"atualizadoEm") values ('t75ficha','${EMP}','',now()) on conflict ("empresaId") do nothing`);
const FICHA = sql(`select id from "FichaEmpresa" where "empresaId"='${EMP}'`);
const limpar = () => { sql(`delete from "Produto" where nome like 'T75 %'`); };
(async () => {
  limpar(); sql(`delete from "TentativaLogin"`);
  const configIA = sql(`select provedor||'|'||modelo from "ConfigIA" where tarefa='conversar'`);
  if (configIA) sql(`update "ConfigIA" set provedor='simulado', modelo='simulado', chave=null where tarefa='conversar'`);
  else sql(`insert into "ConfigIA"(tarefa,provedor,modelo,"urlBase","precoEntrada","precoSaida","atualizadoEm") values ('conversar','simulado','simulado','',0,0,now())`);
  sql(`insert into "Produto"(id,"fichaId",nome) values ('t75pa','${FICHA}','T75 VM268 Vila Mariana'), ('t75pb','${FICHA}','T75 Jardim Azul')`);
  sql(`insert into "MaterialIA"(id,"fichaId","produtoId",tipo,origem,status,conteudo,resumo,paginas) values ('t75ma','${FICHA}','t75pa','TEXTO','T75 info VM268','PRONTO','Entrega em novembro de 2029.','r',1), ('t75mb','${FICHA}','t75pb','TEXTO','T75 info Jardim','PRONTO','Entrega em março de 2027.','r',1)`);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1250, height: 1000 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.fill('#email', 'usuario@disparopro.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/empresa-ia'); await espera(1200);
    const sel = p.locator('[data-testid=conversa-produto]');
    const opcoes = await sel.locator('option').allInnerTexts();
    ok('O teste tem a escolha do produto do lead, com "Lead sem vínculo" e os produtos', opcoes.includes('Lead sem vínculo') && opcoes.includes('Campanha: T75 VM268 Vila Mariana') && opcoes.includes('Campanha: T75 Jardim Azul'), opcoes.join(' | '));
    const testar = async (pergunta) => { await p.fill('[data-testid=conversa-pergunta]', pergunta); await p.click('[data-testid=conversa-testar]'); await p.locator('[data-testid=conversa-resultado]').waitFor({ timeout: 20000 }); await espera(300); return p.locator('[data-testid=conversa-resultado]').innerText(); };
    let t = await testar('Qual o prazo de entrega?');
    ok('Sem vínculo: as fontes dizem que a IA descobre o produto pela conversa', /Lead sem vínculo/.test(t));
    ok('As fontes listam cada material com o nome do produto', /T75 VM268 Vila Mariana \/ texto: T75 info VM268 — lido inteiro/.test(t) && /T75 Jardim Azul \/ texto: T75 info Jardim — lido inteiro/.test(t), t.replace(/\n/g, ' | ').slice(0, 300));
    await sel.selectOption({ label: 'Campanha: T75 Jardim Azul' });
    await p.fill('[data-testid=conversa-pergunta]', 'E o prazo?'); await p.click('[data-testid=conversa-testar]'); await espera(2500);
    t = await p.locator('[data-testid=conversa-resultado]').innerText();
    ok('Com o produto escolhido, as fontes mostram "Campanha: T75 Jardim Azul"', /Campanha: T75 Jardim Azul/.test(t) && !/vai perguntar/.test(t), t.replace(/\n/g, ' | ').slice(0, 260));
    await p.screenshot({ path: `${OUT}/etapa75-teste-produto.png`, fullPage: true });
    // Produto da campanha E do anúncio diferentes: a IA pergunta qual dos dois (decisão #248)
    await p.locator('[data-testid=conversa-produto-anuncio]').selectOption({ label: 'Anúncio: T75 VM268 Vila Mariana' });
    await p.fill('[data-testid=conversa-pergunta]', 'Qual o preço?'); await p.click('[data-testid=conversa-testar]'); await espera(2500);
    t = await p.locator('[data-testid=conversa-resultado]').innerText();
    ok('Com campanha e anúncio de produtos diferentes as fontes mostram os dois e avisam que a IA pergunta qual', /Campanha: T75 Jardim Azul/.test(t) && /Anúncio: T75 VM268 Vila Mariana/.test(t) && /a IA vai perguntar qual dos dois/.test(t), t.replace(/\n/g, ' | ').slice(0, 300));
    await p.locator('[data-testid=conversa-produto-anuncio]').selectOption('');
    // Material com erro dentro de um produto aparece com o nome do produto
    sql(`insert into "MaterialIA"(id,"fichaId","produtoId",tipo,origem,status,erro,paginas) values ('t75mc','${FICHA}','t75pa','PDF','T75 book.pdf','ERRO','Este PDF não tem texto',0)`);
    await p.fill('[data-testid=conversa-pergunta]', 'E a planta?'); await p.click('[data-testid=conversa-testar]'); await espera(2500);
    const ign = await p.locator('[data-testid=conversa-ignorados]').innerText();
    ok('Material com erro aparece em "não está usando" com o produto', /T75 VM268 Vila Mariana \/ pdf: T75 book\.pdf/.test(ign) && /Este PDF não tem texto/.test(ign), ign.replace(/\n/g, ' | ').slice(0, 200));
    await p.click('[data-testid=ver-ficha]'); await espera(300); // a Ficha da IA abre em popup (prévia aprovada)
    ok('A explicação da Ficha da IA diz que os materiais ficam nos produtos', /Os materiais ficam dentro dos produtos/.test(await p.locator('[role=dialog][aria-label="Ficha da IA"]').innerText()));
  } catch (e) { ok('Teste terminou sem erro', false, String(e).slice(0, 300)); }
  finally { limpar(); sql(`delete from "MaterialIA" where id like 't75m%'`); await b.close(); }
  console.log(res.join('\n')); const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`); process.exit(f ? 1 : 0);
})();
