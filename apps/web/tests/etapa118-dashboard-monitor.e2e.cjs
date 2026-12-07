// Dashboard do Super Admin (v1.143.0, decisão #325): duas visões (Monitoramento e Sala de controle) com abas e dados reais.
// Requer: app em :3005 e Postgres com seed. Uso: node apps/web/tests/etapa118-dashboard-monitor.e2e.cjs
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const logar = async (b, email, senha, aba) => {
  const p = await (await b.newContext({ viewport: { width: 1500, height: 1000 } })).newPage();
  await p.goto(BASE + '/login', { waitUntil: 'networkidle' });
  if (aba) await p.click(`text=${aba}`);
  await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  return p;
};
(async () => {
  sql(`delete from "IpWhatsapp" where id like 't118-%'`);
  const b = await chromium.launch();
  try {
    const p = await logar(b, 'superadmin@disparopro.com.br', 'Super@12345678');
    await p.goto(BASE + '/dashboard', { waitUntil: 'networkidle' });
    await p.waitForSelector('[data-testid=visao-monitoramento]', { timeout: 60000 });
    ok('Abas Monitoramento e Sala de controle', (await p.locator('[data-testid=aba-monitoramento]').count()) === 1 && (await p.locator('[data-testid=aba-sala]').count()) === 1);
    ok('Indicador "Ao vivo" (2 linhas) no cabeçalho, à direita das abas', await p.evaluate(() => { const e = document.querySelector('[data-testid=ao-vivo]'), a = document.querySelector('[data-testid=aba-sala]'); return !!e && /Ao vivo/.test(e.textContent) && /atualizado às \d\d:\d\d:\d\d/.test(e.textContent) && e.getBoundingClientRect().left > a.getBoundingClientRect().right; }));
    ok('Visão padrão: Monitoramento (clara)', (await p.locator('[data-testid=visao-sala]').count()) === 0);
    ok('Farol geral presente', (await p.locator('[data-testid=farol-geral]').count()) === 1);
    ok('6 indicadores de saúde', (await p.locator('[data-testid=kpis-saude] > div').count()) === 6);
    for (const id of ['atencao-agora', 'saude-numeros', 'envios-24h', 'receita-vendas', 'contas-atividade', 'eventos']) ok(`Bloco ${id}`, (await p.locator(`[data-testid=${id}]`).count()) === 1);
    ok('Serviço 24/7 mostra o estado real', /Online|Sem sinal/.test(await p.locator('[data-testid=kpi-servico]').innerText()));
    ok('Grupos Empresas e Usuários Individuais não aparecem mais', !/Grupo “Empresas”/.test(await p.locator('body').innerText()) && !/Grupo “Usuários Individuais”/.test(await p.locator('body').innerText()));
    ok('Card da IA (4 LEDs) está no Monitoramento', (await p.locator('[data-testid=ia-leds]').count()) === 1 && (await p.locator('[data-testid^=ia-status-]').count()) === 4);
    ok('Faixa de totais (8 indicadores) antes dos eventos', (await p.locator('[data-testid^=total-]').count()) === 8 && (await p.evaluate(() => { const a = document.querySelector('[data-testid=totais-plataforma]'), b = document.querySelector('[data-testid=eventos]'); return !!a && !!b && !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); })));

    // IP em queda aparece como crítico
    sql(`insert into "IpWhatsapp"(id,endereco,porta,tipo,vagas,estado,"quedaEm","quedaConfirmadaEm","atualizadoEm") values ('t118-ip1','10.118.0.1',8000,'INDIVIDUAL',2,'FALHA',now() - interval '8 minutes',now(),now())`);
    await espera(5200); // a leitura fica em cache por alguns segundos
    await p.reload({ waitUntil: 'networkidle' });
    ok('IP em queda vira item crítico', /10\.118\.0\.1/.test(await p.locator('[data-testid=atencao-agora]').innerText()));
    ok('Farol geral fica vermelho', (await p.locator('[data-testid=farol-geral]').getAttribute('data-farol')) === 'critico');
    ok('Indicador IPs mostra a queda', /em queda/.test(await p.locator('[data-testid=kpi-ips]').innerText()));

    // Navegar para a Sala de controle e voltar
    await p.click('[data-testid=aba-sala]'); await p.waitForSelector('[data-testid=visao-sala]', { timeout: 60000 });
    ok('Aba leva à Sala de controle (?visao=sala)', /visao=sala/.test(p.url()) && (await p.locator('[data-testid=visao-monitoramento]').count()) === 0);
    ok('Sala sem o quadro de IA nem os totais (agora ficam só no Monitoramento)', (await p.locator('[data-testid=status-ia]').count()) === 0 && (await p.locator('[data-testid=totais-plataforma]').count()) === 0 && (await p.locator('[data-testid^=ia-status-]').count()) === 0);
    ok('Semáforos (pílulas) presentes', (await p.locator('[data-testid=pilulas] > span').count()) >= 7);
    for (const id of ['frota', 'mapa-ips', 'tendencias', 'atencao-agora', 'feed', 'seguranca', 'financeiro-mes']) ok(`Sala: ${id}`, (await p.locator(`[data-testid=${id}]`).count()) === 1);
    ok('Mapa de IPs mostra o IP em queda', /0\/2/.test(await p.locator('[data-testid=mapa-ips]').innerText()));
    const fundoSala = () => p.locator('[data-testid=visao-sala]').evaluate((e) => getComputedStyle(e).backgroundColor.replace(/\s/g, ''));
    await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
    ok('Sala fica clara no tema claro', (await fundoSala()) === 'rgb(238,242,240)');
    await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    ok('Sala escurece quando o tema do app é escuro', (await fundoSala()) === 'rgb(7,13,11)');
    await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
    await p.click('[data-testid=aba-monitoramento]'); await p.waitForSelector('[data-testid=visao-monitoramento]', { timeout: 60000 });
    ok('Voltar ao Monitoramento', (await p.locator('[data-testid=visao-sala]').count()) === 0);
    await p.goto(BASE + '/dashboard?visao=invalida', { waitUntil: 'networkidle' });
    ok('Visão inválida cai no Monitoramento', (await p.locator('[data-testid=visao-monitoramento]').count()) === 1);

    // Outros perfis não mudam
    const a = await logar(b, 'admin-empresa@empresaexemplo.com.br', 'Admin@12345678', 'Módulo Business');
    await a.goto(BASE + '/dashboard', { waitUntil: 'networkidle' });
    ok('Admin da Empresa: sem abas de monitoramento', (await a.locator('[data-testid=abas-dashboard]').count()) === 0);
    const u = await logar(b, 'usuario@disparopro.com.br', 'User@12345678');
    await u.goto(BASE + '/dashboard', { waitUntil: 'networkidle' });
    ok('Usuário: sem abas de monitoramento', (await u.locator('[data-testid=abas-dashboard]').count()) === 0);
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 400)); }
  finally { sql(`delete from "IpWhatsapp" where id like 't118-%'`); await b.close(); }
  console.log(res.join('\n'));
})();
