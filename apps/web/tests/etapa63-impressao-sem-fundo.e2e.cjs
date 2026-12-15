// Teste da decisão #233: TODA impressão sai sem o fundo da plataforma e com o cabeçalho da tabela só no topo de cada folha.
// Gera o PDF como o navegador imprime (mídia "print") para cada tela que imprime, nos temas claro e escuro (o fundo de circuitos aparece
// para o Super Admin em qualquer tema e para os demais no escuro), e confere pelas imagens das páginas.
// Telas: relatórios (Lead Individual e Empresarial), manual da Ajuda e relatórios do Financeiro.
// Uso: node apps/web/tests/etapa63-impressao-sem-fundo.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp'; fs.mkdirSync(OUT, { recursive: true });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const USU = sql(`select id from "Usuario" where email='usuario@disparopro.com.br'`);
const EMP = 'teste-conta-individual';

// Fração de pixels escuros (luminosidade < 120) de cada página do PDF. Texto de tabela fica abaixo de ~4%; o fundo de circuitos passa de 50%.
function escuros(pdf, base) {
  execSync(`pdftoppm -r 40 "${pdf}" "${base}"`);
  const arquivos = fs.readdirSync(OUT).filter((f) => f.startsWith(base.split('/').pop() + '-') && f.endsWith('.ppm')).sort();
  return arquivos.map((f) => {
    const b = fs.readFileSync(`${OUT}/${f}`); fs.unlinkSync(`${OUT}/${f}`);
    // P6\n<largura> <altura>\n255\n<bytes RGB>
    let pos = 0; const campo = () => { while (b[pos] === 0x20 || b[pos] === 0x0a) pos++; let s = ''; while (b[pos] !== 0x20 && b[pos] !== 0x0a) s += String.fromCharCode(b[pos++]); return s; };
    campo(); const w = Number(campo()), h = Number(campo()); campo(); pos++;
    let n = 0; const total = w * h;
    for (let i = 0; i < total; i++) { const r = b[pos + i * 3], g = b[pos + i * 3 + 1], bl = b[pos + i * 3 + 2]; if (0.3 * r + 0.59 * g + 0.11 * bl < 120) n++; }
    return n / total;
  });
}

(async () => {
  sql(`delete from "TentativaLogin"`);
  sql(`delete from "Lead" where codigo like 'T63-%'`);
  // 70 leads de teste: a tabela passa de 2 folhas (a última sobra em branco — onde o fundo era impresso)
  sql(`insert into "Lead"(id,codigo,nome,telefone,"usuarioId","empresaId","codigoUsuario","codigoEmpresa","atualizadoEm") select 't63-'||g, 'T63-'||lpad(g::text,3,'0'), 'Lead Teste '||g, '5511977'||lpad(g::text,6,'0'), '${USU}', '${EMP}', 'T63U', 'T63E', now() from generate_series(1,70) g`);
  const b = await chromium.launch();
  try {
    const c = await b.newContext({ viewport: { width: 1250, height: 900 } }); const p = await c.newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.fill('#email', 'superadmin@disparopro.com.br'); await p.fill('#senha', 'Super@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    sql(`update "Sessao" set "cofreAcessoAte"=now()+interval '20 minutes',"plataformaAcessoAte"=now()+interval '20 minutes' where "usuarioId" in (select id from "Usuario" where cargo='SUPERADMIN')`);

    const telas = [
      // [nome, endereço, tabela grande?, limite de pixels escuros por página]. O manual tem imagens de tela do sistema (escuras de verdade):
      // aceita até 50% (o fundo antigo passava de 85% da página); as outras telas são só texto e tabela (até 8%).
      ['Lead Individual', `/relatorios/lead-individual?conta=${USU}&imprimir=1`, true, 0.08],
      ['Relatório Empresarial', `/relatorios/empresarial?imprimir=1`, false, 0.08],
      ['Manual da Ajuda', `/ajuda/usuario?imprimir=1`, false, 0.5],
      ['Financeiro', `/financeiro/relatorios?imprimir=1`, false, 0.08],
    ];
    for (const tema of ['light', 'dark']) {
      for (const [nome, url, comTabelaGrande, limite] of telas) {
        await p.goto(BASE + url, { waitUntil: 'networkidle' }); await espera(1200);
        await p.evaluate((t) => { document.documentElement.setAttribute('data-theme', t); try { localStorage.setItem('theme', t); } catch {} }, tema);
        await p.emulateMedia({ media: 'print' });
        // Direto na página (mídia de impressão): nenhum fundo de circuitos visível, nenhum elemento fixo visível, fundo branco
        const dom = await p.evaluate(() => {
          const vis = (e) => getComputedStyle(e).display !== 'none';
          const circuitos = [...document.querySelectorAll('.fundo-circuitos, [data-testid=fundo-circuitos]')].filter(vis).length;
          const fixos = [...document.querySelectorAll('body *')].filter((e) => getComputedStyle(e).position === 'fixed' && vis(e) && e.getBoundingClientRect().width > 100).length;
          const cor = (e) => getComputedStyle(e).backgroundColor;
          return { circuitos, fixos, body: cor(document.body), html: cor(document.documentElement), fundo: [...document.querySelectorAll('[data-fundo]')].map(cor) };
        });
        ok(`${nome} (${tema}): fundo de circuitos escondido na impressão e página branca`, dom.circuitos === 0 && dom.fixos === 0 && dom.body === 'rgb(255, 255, 255)' && dom.html === 'rgb(255, 255, 255)' && dom.fundo.every((c) => c === 'rgb(255, 255, 255)'), JSON.stringify(dom));
        const pdf = `${OUT}/etapa63-${nome.replace(/\W+/g, '-')}-${tema}.pdf`;
        await p.pdf({ path: pdf, preferCSSPageSize: true, printBackground: true });
        await p.emulateMedia({ media: null });
        const paginas = Number(/Pages:\s+(\d+)/.exec(execSync(`pdfinfo "${pdf}"`).toString())?.[1] ?? 0);
        const fr = escuros(pdf, `${OUT}/etapa63-${nome.replace(/\W+/g, '-')}-${tema}-pg`);
        ok(`${nome} (${tema}): imprime e tem conteúdo`, paginas >= 1, `${paginas} pág.`);
        ok(`${nome} (${tema}): SEM fundo em nenhuma página (no máximo ${limite * 100}% de pixels escuros por página)`, fr.every((x) => x < limite), fr.map((x) => (x * 100).toFixed(1) + '%').join(' '));
        if (comTabelaGrande) {
          ok(`${nome} (${tema}): a tabela ocupa mais de 2 folhas`, paginas >= 3, String(paginas));
          const porPagina = Array.from({ length: paginas }, (_, i) => execSync(`pdftotext -f ${i + 1} -l ${i + 1} -layout "${pdf}" -`).toString());
          ok(`${nome} (${tema}): o cabeçalho da tabela (DATA, CÓDIGO, NOME…) aparece UMA vez em cada folha`, porPagina.every((t) => (t.match(/TELEFONE/g) || []).length === 1));
          ok(`${nome} (${tema}): o cabeçalho vem ANTES da primeira linha de dados (não fica no meio)`, porPagina.every((t) => { const i = t.indexOf('TELEFONE'), j = t.search(/T63-|L00\d\d\d/); return i >= 0 && (j < 0 || i < j); }));
          // Os 70 leads do teste + os que a conta já tiver (não depende mais de um lead fixo "L00796")
          const codigos = sql(`select codigo from "Lead" where "usuarioId"='${USU}'`).split('\n').filter(Boolean);
          const textoTodo = porPagina.join('\n');
          ok(`${nome} (${tema}): nenhuma linha de dados fica coberta pelo cabeçalho (todas as ${codigos.length} linhas legíveis no texto)`, codigos.length >= 70 && codigos.every((cod) => textoTodo.includes(cod)));
        }
      }
    }
  } catch (e) { ok('Teste terminou sem erro', false, String(e).slice(0, 240)); }
  finally { sql(`delete from "Lead" where codigo like 'T63-%'`); await b.close(); }
  console.log(res.join('\n')); const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`); process.exit(f ? 1 : 0);
})();
