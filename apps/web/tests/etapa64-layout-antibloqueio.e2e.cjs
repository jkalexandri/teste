// Teste da decisão #234: layout da prévia aprovada no passo Antibloqueio (painel por camada, sem os 3 quadros antigos, Prévia real, rodapé).
// Requer: site em http://localhost:3005 e Postgres com seed.
// Uso: node apps/web/tests/etapa64-layout-antibloqueio.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch {} await espera(250); } return false; };
const ANA = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
const limpar = () => { sql(`delete from "Campanha" where assunto like 'T64 %'`); sql(`delete from "WhatsappSessao" where id like 't64-%'`); };
(async () => {
  limpar(); sql(`delete from "TentativaLogin"`);
  const tinha = sql(`select count(*) from "WhatsappSessao" where id='${ANA}'`) === '1';
  sql(`insert into "WhatsappSessao"(id,"usuarioId",status,numero,"primeiraConexaoEm","atualizadoEm") values ('${ANA}','${ANA}','CONECTADO','5511999990000', now() - interval '20 days', now()) on conflict (id) do update set status='CONECTADO', "primeiraConexaoEm"=now() - interval '20 days'`);
  const nomes = sql(`select split_part(trim(nome),' ',1) from "Lead" where "usuarioId"='${ANA}' and ativo and nome <> '' order by "criadoEm" desc limit 2`).split('\n').filter(Boolean);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1250, height: 1000 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', 'ana@empresaexemplo.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/campanhas?aba=nova'); await espera(1000);
    await p.fill('#assunto', 'T64 Layout'); await p.selectOption('#produto-campanha', '__sem_vinculo');
    await p.fill('#msg', '{saudacao} {nome}, tudo bem? Temos uma novidade para você.');
    await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(1000);
    const dbc = (q) => sql(`select ${q} from "Campanha" where assunto='T64 Layout'`);

    // ===== Estrutura: partes, sem os quadros antigos =====
    const partes = await p.locator('.chip:has-text("PARTE")').allInnerTexts();
    ok('Os cartões têm os rótulos PARTE 1, PARTE 2 e PARTE 3', ['PARTE 1', 'PARTE 2', 'PARTE 3'].every((t) => partes.includes(t)), partes.join(','));
    ok('A Parte 1 diz que usa todos os números conectados e livres (sem "máximo 4", #406)', /todos os que estão conectados e livres/.test(await p.locator('[data-testid=numeros-campanha] h2').innerText()));
    ok('O quadro antigo "Bloqueio de 24h" não existe mais como bloco solto', (await p.locator('h2:text-is("Bloqueio de 24h")').count()) === 0);
    ok('O quadro antigo "Antibloqueio" (modo + opções) não existe mais como bloco solto', (await p.locator('h2:text-is("Antibloqueio")').count()) === 0);
    ok('As caixas antigas repetidas sumiram (só existem dentro das camadas)', (await p.locator('label:has-text("Randomização de Mensagens")').count()) === 0 && (await p.locator('label:has-text("Eliminação de Duplicados")').count()) === 0 && (await p.locator('label:has-text("Incluir data e hora")').count()) === 0);
    ok('Cada camada tem o seu painel (11 painéis tracejados + o das versões da Camada 1 + o das imagens da Camada 6 + o do risco da Camada 11)', (await p.locator('[data-testid=painel-camada]').count()) === 11 && (await p.locator('[data-testid=painel-risco]').count()) === 1 && (await p.locator('[data-testid=painel-versoes]').count()) === 1 && (await p.locator('[data-testid=painel-midias]').count()) === 1);
    ok('Os painéis ficam dentro da camada certa (ex.: modo na 3, Bloqueio 24h na 9, cancelamento na 14)',
      (await p.locator('[data-testid=camada][data-camada="3"] [role=radiogroup]').count()) === 1 && (await p.locator('[data-testid=camada][data-camada="9"] [data-testid=bloqueio24h]').count()) === 1 && (await p.locator('[data-testid=camada][data-camada="14"] [data-testid=editar-cancelamento]').count()) === 1);

    // ===== Camada 3: modos com escudo e resumo das regras =====
    const radios = p.locator('[data-testid=camada][data-camada="3"] [role=radio]');
    ok('Camada 3 tem os 3 modos (Conservador recomendado, Equilibrado e Rápido)', (await radios.count()) === 3 && (await radios.nth(0).innerText()).includes('Conservador (recomendado)'));
    await p.click('[data-testid=camada][data-camada="3"] [role=radio]:has-text("Rápido")'); await espera(300);
    const regras = await p.locator('[data-testid=resumo-regras]').innerText();
    ok('O resumo das regras ativas mora na Camada 3 e muda com o modo (Rápido)', (await p.locator('[data-testid=camada][data-camada="3"] [data-testid=resumo-regras]').count()) === 1 && regras.includes('de 10 a 25 seg.') && regras.includes('500 por dia'));
    ok('O escudo do modo usa a cor do modo (Rápido = vermelho)', await radios.nth(2).evaluate((e) => getComputedStyle(e).borderTopColor === 'rgb(158, 29, 47)'));
    await p.click('[data-testid=camada][data-camada="3"] [role=radio]:has-text("Conservador")'); await espera(300);
    await p.locator('[data-testid=camada][data-camada="3"] [data-testid=camada-i]').hover(); await espera(300);
    const tip3 = await p.locator('[data-testid=camada-tooltip]').innerText();
    ok('O tooltip da Camada 3 não promete mais "mínimo absoluto de 30 s" (vale a faixa do modo)', !/mínimo absoluto/.test(tip3) && /depende do modo/.test(tip3));
    await p.mouse.move(5, 5);

    // ===== Camada 9: Bloqueio de 24h =====
    await p.locator('[data-testid=bloqueio24h]').uncheck(); await espera(300);
    ok('Camada 9: o Bloqueio de 24h desliga e o resumo acompanha', /Bloqueio 24h:\s*desligado/.test(await p.locator('[data-testid=resumo-regras]').innerText()));
    ok('O Bloqueio de 24h desligado é salvo no rascunho', await ate(() => dbc(`"bloqueio24h"::text`) === 'false'));
    await p.locator('[data-testid=bloqueio24h]').check(); await espera(300);

    // ===== Camada 14: texto de cancelamento com Editar =====
    ok('Camada 14 mostra o texto padrão (varia entre 3 modelos)', /varia entre 3 modelos/.test(await p.locator('[data-testid=texto-cancelamento-atual]').innerText()));
    await p.click('[data-testid=editar-cancelamento]'); await espera(300);
    await p.fill('textarea[aria-label="Texto de cancelamento de subscrição"]', 'Não quer mais? Mande *SAIR*.');
    await p.click('[aria-label="Texto de cancelamento"] >> button:text-is("Salvar")'); // exato: "Fechar sem salvar" também contém "salvar" await espera(400);
    const painelTxt = await p.locator('[data-testid=texto-cancelamento-atual]').innerText(); const salvou = await ate(() => dbc(`"textoDescadastro"`) === 'Não quer mais? Mande *SAIR*.');
    ok('Salvar o texto próprio aparece na Camada 14 e vale sempre', painelTxt.includes('Não quer mais?') && salvou, `painel: ${painelTxt.slice(0, 60)} | banco: ${dbc('"textoDescadastro"')}`);

    // ===== Prévia real =====
    const baloes = p.locator('[data-testid=previa-real-balao]');
    ok('Aparece o cartão "Prévia real" com 2 balões', (await p.locator('[data-testid=previa-real]').count()) === 1 && (await baloes.count()) === 2);
    const b1 = await baloes.nth(0).innerText(); const b2 = await baloes.nth(1).innerText();
    ok('Os balões mostram o texto do usuário e o cancelamento próprio (camada 14)', b1.includes('tudo bem?') && b1.includes('Não quer mais? Mande SAIR.') && b2.includes('Não quer mais? Mande SAIR.'), JSON.stringify(b1.slice(-70)));
    const nome1 = nomes[0] ?? 'Maria';
    ok(`O primeiro balão usa o nome de um lead da lista (${nome1})`, (await p.locator('[data-testid=previa-real]').innerText()).includes(`“${nome1}”`) && b1.includes(nome1));
    await p.locator('[data-testid=camada][data-camada="13"] > div input[type=checkbox]').first().check(); await espera(400);
    const comData = await baloes.nth(0).innerText();
    ok('Ligando a camada 13, o carimbo de data e hora aparece numa linha separada', /\n\n(Enviado em \d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}|[A-Za-zçÇ-]+, \d{2}\/\d{2} às \d{2}:\d{2}|\d{2}\/\d{2}\/\d{4}, \d{2}:\d{2})/.test(comData), comData.replace(/\n/g, '⏎').slice(0, 120));
    await p.locator('[data-testid=camada][data-camada="14"] > div input[type=checkbox]').first().uncheck(); await espera(400);
    ok('Desligando a camada 14, o balão não leva mais o cancelamento', !(await baloes.nth(0).innerText()).includes('SAIR'));
    await p.locator('[data-testid=camada][data-camada="14"] > div input[type=checkbox]').first().check(); await espera(300);
    await p.screenshot({ path: `${OUT}/etapa64-layout.png`, fullPage: true });

    // ===== Nível de proteção: Alto / Médio / Baixo =====
    const nivel = () => p.locator('[data-testid=resumo-nivel]').innerText();
    ok('O nível usa os nomes Alto / Médio / Baixo (nunca Bom ou Básico)', ['Alto', 'Médio', 'Baixo'].includes(await nivel()));
    // a 10 (Higienização) é "Sempre ativa" e não se desliga (#346/#406): fora da lista
    for (const n of [1, 8, 13, 14]) { const c = p.locator(`[data-testid=camada][data-camada="${n}"] > div input[type=checkbox]`).first(); if (await c.isChecked()) await c.uncheck(); }
    await espera(400);
    ok('Com poucas camadas ligadas o nível cai para Baixo', (await nivel()) === 'Baixo', `${await p.locator('[data-testid=resumo-camadas]').innerText()}`);

    // ===== Rodapé =====
    ok('O rodapé tem Voltar, Cancelar campanha e Avançar', (await p.locator('[data-testid=navegacao-passos] [data-testid=voltar-passo]').count()) === 1 && (await p.locator('[data-testid=navegacao-passos] [data-testid=cancelar-campanha-rodape]').count()) === 1 && (await p.locator('[data-testid=navegacao-passos] [data-testid=avancar-passo]').count()) === 1);
    await p.click('[data-testid=cancelar-campanha-rodape]'); await espera(500);
    ok('O Cancelar campanha do rodapé abre o mesmo aviso (3 saídas)', (await p.locator('[aria-label="Cancelar campanha"]').count()) >= 1);
    await p.click('button:has-text("Continuar editando")'); await espera(400);

    // ===== Sem mensagem principal =====
    await p.click('[role=tab]:has-text("Mensagem")'); await p.fill('#msg', ''); await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(700);
    ok('Sem mensagem principal a Prévia real pede para escrevê-la', (await p.locator('[data-testid=previa-real-vazia]').count()) === 1 && (await baloes.count()) === 0);
    ok('O salvamento automático continua funcionando', (await p.locator('[data-testid=indicador-salvamento]:visible').count()) === 1);
  } catch (e) { ok('Teste terminou sem erro', false, String(e).slice(0, 240)); }
  finally { limpar(); if (!tinha) sql(`delete from "WhatsappSessao" where id='${ANA}' and creds is null`); await b.close(); }
  console.log(res.join('\n')); const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`); process.exit(f ? 1 : 0);
})();
