// Teste de ponta a ponta da decisão #224 (Passo 5 da #128): "Gerar mensagem com IA" com confirmação/Desfazer e Voltar/Avançar com validação.
// Uso: node apps/web/tests/etapa56-ia-avancar.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const limpar = () => sql(`delete from "Campanha" where assunto like 'T56 %'`);
(async () => {
  limpar(); sql(`delete from "TentativaLogin"`);
  // IA simulada (sem custo) só para este teste; depois volta ao que estava
  const iaAntes = sql(`select provedor||'|'||modelo from "ConfigIA" where tarefa='gerar_mensagens'`);
  sql(`insert into "ConfigIA"(tarefa,provedor,modelo,"atualizadoEm") values ('gerar_mensagens','simulado','simulado',now()) on conflict (tarefa) do update set provedor='simulado', modelo='simulado'`);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1200, height: 1000 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', 'ana@empresaexemplo.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/campanhas?aba=nova'); await espera(1000);
    const passoAtual = async () => (await p.locator('text=/Passo \\d de 4/').first().innerText()).trim();
    const gerar = p.locator('[data-testid=gerar-ia]');

    // ===== A. Botão da IA =====
    ok('Botão renomeado para "Gerar mensagem com IA"', (await gerar.innerText()).includes('Gerar mensagem com IA'));
    ok('Sem referência: botão desativado COM o motivo visível', (await gerar.isDisabled()) && /Mensagem de Referência/.test(await p.locator('[data-testid=motivo-ia]').innerText()));
    await p.fill('#referencia', 'Quero apresentar nosso serviço de limpeza para clínicas e consultórios');
    ok('Com referência o botão é liberado', !(await gerar.isDisabled()));
    await p.fill('#msg', 'Mensagem minha, escrita à mão para o teste');
    await gerar.click();
    ok('Já existe mensagem: pede confirmação antes de substituir', (await p.locator('[data-testid=confirmar-ia]').count()) === 1 && /Já existe uma mensagem/.test(await p.locator('[data-testid=confirmar-ia]').innerText()));
    await p.click('[data-testid=confirmar-ia-manter]');
    ok('"Manter a minha" não mexe no texto', (await p.inputValue('#msg')) === 'Mensagem minha, escrita à mão para o teste' && (await p.locator('[data-testid=confirmar-ia]').count()) === 0);
    await gerar.click(); await p.click('[data-testid=confirmar-ia-substituir]');
    let trocou = false; for (let i = 0; i < 40; i++) { if ((await p.inputValue('#msg')) !== 'Mensagem minha, escrita à mão para o teste') { trocou = true; break; } await espera(300); }
    ok('"Substituir" troca pela mensagem da IA', trocou);
    // O Desfazer aparece um instante depois do texto (quando a IA termina de gerar): espera até 3 s
    for (let i = 0; i < 10 && (await p.locator('[data-testid=desfazer-ia]').count()) === 0; i++) await espera(300);
    ok('Depois de substituir aparece Desfazer', (await p.locator('[data-testid=desfazer-ia]').count()) === 1);
    await p.click('[data-testid=desfazer-ia]');
    ok('Desfazer devolve o texto anterior', (await p.inputValue('#msg')) === 'Mensagem minha, escrita à mão para o teste');

    // ===== B. Avançar com validação =====
    await p.fill('#assunto', ''); await p.selectOption('#produto-campanha', '__sem_vinculo'); await p.fill('#msg', '');
    await p.click('[data-testid=avancar-passo]'); await espera(500);
    ok('Sem assunto: não avança e explica', (await passoAtual()) === 'Passo 1 de 4' && /assunto/i.test(await p.locator('[data-testid=erro-avancar]').innerText()));
    ok('O foco vai para o campo que falta', await p.evaluate(() => document.activeElement && document.activeElement.id) === 'assunto');
    await p.fill('#assunto', 'T56 Validação'); await p.selectOption('#produto-campanha', '__sem_vinculo'); await p.fill('#msg', 'Oi');
    await p.click('[data-testid=avancar-passo]'); await espera(500);
    ok('Mensagem com menos de 5 letras: não avança', (await passoAtual()) === 'Passo 1 de 4' && /5 letras/.test(await p.locator('[data-testid=erro-avancar]').innerText()));
    await p.fill('#msg', 'Olá, tudo bem? Temos uma novidade para você.');
    await p.click('[data-testid=avancar-passo]'); await espera(900);
    ok('Com tudo preenchido avança para Leads', (await passoAtual()) === 'Passo 2 de 4');
    ok('Aviso (não bloqueia): mensagem sem {nome}', /não usa \{nome\}/.test(await p.locator('[data-testid=avisos-passo]').innerText()));

    // Leads: sem marcar nenhum pacote nem lead, bloqueia (decisão #357: pacotes e leads avulsos valem juntos)
    await p.click('[data-testid=avancar-passo]'); await espera(800);
    ok('Sem pacote nem lead marcado: não avança', (await passoAtual()) === 'Passo 2 de 4' && /Escolha pelo menos um pacote de leads ou um lead/.test(await p.locator('[data-testid=erro-avancar]').innerText()));
    await p.click('text=Marcar todos'); await espera(900); // #355: a campanha escolhe pacotes
    await p.click('[data-testid=avancar-passo]'); await espera(1200);
    ok('Todos os leads ativos: avança para Antibloqueio', (await passoAtual()) === 'Passo 3 de 4');
    await p.click('[data-testid=voltar-passo]'); await espera(400);
    ok('Voltar volta um passo (não cancela)', (await passoAtual()) === 'Passo 2 de 4');
    await p.click('[data-testid=avancar-passo]'); await espera(900); await p.click('[data-testid=avancar-passo]'); await espera(900);
    ok('Chega na Prévia|envio sem pendências', (await passoAtual()) === 'Passo 4 de 4' && (await p.locator('[data-testid=pendencias]').count()) === 0);
    ok('Na Prévia o botão Avançar fica desativado', await p.locator('[data-testid=avancar-passo]').isDisabled());

    // ===== Prévia com pendências: abre a aba direto, com a campanha vazia =====
    await p.goto(BASE + '/campanhas?aba=nova'); await espera(1000);
    await p.click('[role=tab]:has-text("Prévia|envio")'); await espera(1200);
    const pend = await p.locator('[data-testid=pendencias]').innerText();
    ok('Prévia vazia lista as pendências (assunto e mensagem)', /assunto/i.test(pend) && /mensagem principal/i.test(pend), pend.replace(/\s+/g, ' ').slice(0, 120));
    ok('Agendar e Iniciar ficam desativados enquanto houver pendência', (await p.locator('button:has-text("Iniciar disparo")').isDisabled()) && (await p.locator('button:has-text("Agendar envio")').isDisabled()));
    await p.screenshot({ path: `${OUT}/etapa56-pendencias.png`, fullPage: true });
    await p.click('[data-testid=pendencias] >> text=Ir para Mensagem').then(() => undefined, () => undefined);
    await p.locator('[data-testid=pendencias] button:has-text("Ir para Mensagem")').first().click().catch(() => undefined);
    await espera(500);
    ok('"Ir para Mensagem" leva direto ao passo com o problema', (await passoAtual()) === 'Passo 1 de 4');
  } finally {
    limpar();
    if (iaAntes) { const [pv, md] = iaAntes.split('|'); sql(`update "ConfigIA" set provedor='${pv}', modelo='${md}' where tarefa='gerar_mensagens'`); } else sql(`delete from "ConfigIA" where tarefa='gerar_mensagens'`);
    await b.close();
  }
  console.log(res.join('\n')); console.log(`Resultado: ${res.filter((x) => x.startsWith('PASSOU')).length} passaram, ${res.filter((x) => x.startsWith('FALHOU')).length} falharam`);
})();
