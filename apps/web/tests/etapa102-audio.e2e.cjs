// Áudio nas Conversas IA (decisão #290): balões (voz x anexo "Encaminhada"), bolinha verde→azul, expirado, gravador de microfone.
// Requer: site em http://localhost:3005, serviço 24/7 em :4000 (pasta ./arquivos) e Postgres com seed. Uso: node apps/web/tests/etapa102-audio.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const OUT = process.argv[2] || '/tmp';
const TOKEN = (fs.readFileSync(require('path').resolve(__dirname, '../.env.local'), 'utf8').match(/^WORKER_TOKEN="?([^"\n]+)"?/m) || [])[1];
const worker = (met, id, corpo) => fetch(`http://127.0.0.1:4000/arquivos/${id}`, { method: met, headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/octet-stream' }, body: corpo }).catch(() => null);
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const U = sql(`select id from "Usuario" where email='usuario@disparopro.com.br'`);
const limpar = async () => { sql(`delete from "SdrLead" where id='t102-sl'`); sql(`delete from "SdrAcao" where id='t102-ac'`); sql(`delete from "SdrScript" where id='t102-sc'`); sql(`delete from "Lead" where id like 't102-%'`); sql(`delete from "Arquivo" where id like 't102-%'`); sql(`delete from "Arquivo" where "usuarioId"='${U}' and efemero = true and nome in ('voz.webm','voz.m4a')`); for (const id of ['t102-a1', 't102-a2', 't102-a3']) await worker('DELETE', id); };
/** Espera o banco ter o valor (a ação do servidor demora mais logo depois de reiniciar o site de teste) */
const esperar = async (consulta, esperado = 't') => { for (let i = 0; i < 30; i++) { if (sql(consulta) === esperado) return true; await new Promise((r) => setTimeout(r, 300)); } return false; };
const msg = (id, autor, extra, min) => sql(`insert into "Mensagem"(id,"leadId",autor,texto,tipo,"arquivoId","arquivoNome",voz,"audioSeg","ouvidoEm","criadoEm") values ('${id}','t102-l','${autor}','','audio',${extra.arq ? `'${extra.arq}'` : 'null'},'a.ogg',${!!extra.voz},${extra.seg ?? 'null'},${extra.ouvido ? 'now()' : 'null'}, now() - ${min} * interval '1 minute')`);
(async () => {
  await limpar();
  for (const id of ['t102-a1', 't102-a2', 't102-a3']) {
    await worker('PUT', id, execSync('ffmpeg -y -v error -f lavfi -i "sine=frequency=440:duration=3" -c:a libopus -f ogg pipe:1', { maxBuffer: 1 << 20 }));
    sql(`insert into "Arquivo"(id,"usuarioId",nome,tipo,tamanho,efemero) values ('${id}','${U}','a.ogg','audio/ogg',100,true)`);
  }
  sql(`insert into "Lead"(id,codigo,nome,telefone,"usuarioId","codigoUsuario","ultimaMensagemEm","atualizadoEm") values ('t102-l','T102L','Lead Audio','5511911118888','${U}','U',now(),now())`);
  msg('t102-m1', 'LEAD', { arq: 't102-a1', voz: true, seg: 3 }, 6);          // voz do lead, não ouvida
  msg('t102-m2', 'LEAD', { arq: 't102-a2', voz: false, seg: 3, ouvido: true }, 5); // anexo do lead, ouvido
  msg('t102-m3', 'USUARIO', { arq: 't102-a3', voz: true, seg: 3 }, 4);       // voz minha
  msg('t102-m4', 'LEAD', { voz: true, seg: 9 }, 3);                          // expirado
  msg('t102-m5', 'USUARIO', { arq: 't102-a3', voz: false, seg: 3 }, 2);      // anexo meu
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  try {
    const ctx = await b.newContext({ viewport: { width: 1300, height: 900 }, permissions: ['microphone'] });
    const p = await ctx.newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Individual'); await p.fill('#email', 'usuario@disparopro.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]');
    await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    await p.goto(BASE + '/conversas?lead=t102-l'); await p.waitForSelector('[data-testid=conversa]');
    const bal = (id) => p.locator(`xpath=//*[@data-testid="balao-audio"]`).nth(id);
    ok('5 mensagens de áudio na conversa', (await p.locator('[data-testid=balao-audio]').count()) === 4 && (await p.locator('[data-testid=audio-expirado]').count()) === 1, 'balões + expirado');
    // 1) voz do lead (padrão WhatsApp)
    const voz = bal(0);
    ok('voz do lead: padrão WhatsApp (foto + microfone, sem "Encaminhada")', (await voz.getAttribute('data-modo')) === 'voz' && (await voz.locator('[data-testid=microfone-voz]').count()) === 1 && (await voz.locator('[data-testid=audio-encaminhada]').count()) === 0);
    ok('voz do lead não ouvida: bolinha VERDE', (await voz.locator('[data-testid=bolinha-audio]').getAttribute('data-ouvido')) === 'nao' && (await voz.locator('[data-testid=bolinha-audio]').evaluate((e) => getComputedStyle(e).backgroundColor)) === 'rgb(37, 211, 102)');
    // 2) anexo do lead: laranja + Encaminhada, ouvido = azul
    const anexo = bal(1);
    ok('anexo: "Encaminhada" + ícone LARANJA', (await anexo.getAttribute('data-modo')) === 'anexo' && (await anexo.locator('[data-testid=audio-encaminhada]').count()) === 1 && (await anexo.locator('[data-testid=icone-anexo]').evaluate((e) => getComputedStyle(e).backgroundColor)) === 'rgb(244, 105, 58)');
    ok('anexo ouvido: bolinha AZUL', (await anexo.locator('[data-testid=bolinha-audio]').evaluate((e) => getComputedStyle(e).backgroundColor)) === 'rgb(83, 189, 235)');
    ok('duração aparece (0:03)', (await voz.locator('[data-testid=duracao-audio]').innerText()) === '0:03');
    ok('áudio expirado mostra aviso de 30 dias', /expirado/.test(await p.locator('[data-testid=audio-expirado]').innerText()));
    // 3) tocar marca como ouvido (verde → azul) e grava no banco
    await voz.locator('[data-testid=tocar-audio]').click();
    await p.waitForTimeout(1200);
    ok('ao tocar: bolinha vira AZUL', (await voz.locator('[data-testid=bolinha-audio]').getAttribute('data-ouvido')) === 'sim');
    ok('ao tocar: banco guarda "ouvido"', await esperar(`select "ouvidoEm" is not null from "Mensagem" where id='t102-m1'`));
    const tempo = await p.locator('audio').first().evaluate((a) => a.currentTime);
    ok('o áudio realmente toca (tempo avança)', tempo > 0.3, `${tempo.toFixed(2)} s`);
    await voz.locator('[data-testid=tocar-audio]').click(); // pausa
    await p.screenshot({ path: `${OUT}/audio-pc.png` });
    // 4) gravador de microfone (computador: clique grava, 🗑 cancela, ➤ envia)
    ok('sem texto: botão de microfone visível', (await p.locator('[data-testid=gravar-audio]').count()) === 1);
    await p.locator('[data-testid=gravar-audio]').click();
    await p.waitForSelector('[data-testid=barra-gravacao][data-estado=travado]', { timeout: 8000 });
    await p.waitForTimeout(2300);
    const t = await p.locator('[data-testid=tempo-gravacao]').innerText();
    ok('gravando: barra com relógio andando', /^0:0[1-9]$/.test(t), t);
    await p.screenshot({ path: `${OUT}/audio-gravando-pc.png` });
    await p.locator('[data-testid=cancelar-gravacao]').click();
    ok('🗑 cancela e volta à barra normal', (await p.locator('[data-testid=barra-gravacao]').count()) === 0 && (await p.locator('[data-testid=gravar-audio]').count()) === 1);
    await p.locator('[data-testid=gravar-audio]').click();
    await p.waitForSelector('[data-testid=barra-gravacao]');
    await p.waitForTimeout(1800);
    const antes = sql(`select count(*) from "Arquivo" where "usuarioId"='${U}' and efemero=true and nome='voz.webm'`);
    await p.locator('[data-testid=enviar-gravacao]').click();
    await p.waitForTimeout(2500);
    const depois = sql(`select count(*) from "Arquivo" where "usuarioId"='${U}' and efemero=true and nome in ('voz.webm','voz.m4a')`);
    ok('➤ envia: a gravação chega ao servidor como arquivo de conversa', Number(depois) >= 1 && Number(antes) === 0, `antes ${antes}, depois ${depois}`);
    ok('barra de gravação fecha ao enviar', (await p.locator('[data-testid=barra-gravacao]').count()) === 0);
    // 5) digitando texto: microfone some e aparece Enviar
    await p.fill('#conv-texto', 'Oi');
    ok('com texto digitado: o microfone some', (await p.locator('[data-testid=gravar-audio]').count()) === 0);
    await p.fill('#conv-texto', '');
    // 6) celular
    await p.setViewportSize({ width: 390, height: 844 });
    await p.goto(BASE + '/conversas?lead=t102-l'); await p.waitForSelector('[data-testid=conversa]');
    ok('celular: sem rolagem horizontal', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
    ok('celular: microfone na barra de mensagem', (await p.locator('[data-testid=gravar-audio]').isVisible()));
    await p.screenshot({ path: `${OUT}/audio-cel.png` });
    await p.locator('[data-testid=gravar-audio]').click();
    await p.waitForSelector('[data-testid=barra-gravacao]');
    await p.waitForTimeout(1200);
    await p.screenshot({ path: `${OUT}/audio-gravando-cel.png` });
    // (o aviso vermelho "Issue" do modo de desenvolvimento do Next cobre o canto: clique direto no botão)
    await p.locator('[data-testid=cancelar-gravacao]').evaluate((e) => e.click());
    ok('celular: 🗑 cancela a gravação', (await p.locator('[data-testid=barra-gravacao]').count()) === 0);
    // Gestos do celular (toque simulado): segurar e soltar envia; deslizar à esquerda cancela; deslizar para cima trava
    const toque = (tipo, dx = 0, dy = 0) => p.locator('[data-testid=gravar-audio], [aria-label=Gravando], [data-testid=enviar-gravacao]').first().evaluate((e, [t, x, y]) => {
      const r = e.getBoundingClientRect();
      e.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerType: 'touch', pointerId: 7, button: 0, clientX: r.x + r.width / 2 + x, clientY: r.y + r.height / 2 + y }));
    }, [tipo, dx, dy]);
    const total = () => Number(sql(`select count(*) from "Arquivo" where "usuarioId"='${U}' and efemero=true and nome in ('voz.webm','voz.m4a')`));
    const base = total();
    await toque('pointerdown'); await p.waitForSelector('[data-testid=barra-gravacao][data-estado=segurando]', { timeout: 8000 });
    await p.waitForTimeout(1600); await toque('pointermove', -120, 0);
    ok('segurando e deslizando à esquerda: avisa "Solte para cancelar"', /Solte para cancelar/.test(await p.locator('[data-testid=barra-gravacao]').innerText()));
    await toque('pointerup');
    await p.waitForTimeout(800);
    ok('soltar depois de deslizar cancela (nada enviado)', (await p.locator('[data-testid=barra-gravacao]').count()) === 0 && total() === base);
    await toque('pointerdown'); await p.waitForSelector('[data-testid=barra-gravacao][data-estado=segurando]', { timeout: 8000 });
    await p.waitForTimeout(1600); await toque('pointermove', 0, -90);
    ok('deslizar para cima trava a gravação (mãos livres)', (await p.locator('[data-testid=barra-gravacao]').getAttribute('data-estado')) === 'travado');
    await toque('pointerup');
    ok('soltar depois de travar continua gravando', (await p.locator('[data-testid=barra-gravacao]').count()) === 1);
    await p.locator('[data-testid=cancelar-gravacao]').evaluate((e) => e.click());
    await toque('pointerdown'); await p.waitForSelector('[data-testid=barra-gravacao][data-estado=segurando]', { timeout: 8000 });
    await p.waitForTimeout(1800); await toque('pointerup');
    await p.waitForTimeout(2500);
    ok('segurar e soltar envia a mensagem de voz', total() === base + 1 && (await p.locator('[data-testid=barra-gravacao]').count()) === 0, `${base} → ${total()}`);
    // ===== SDR (v1.125.1): o histórico da ficha também toca o áudio do cliente =====
    const EMP = sql(`select "empresaId" from "Usuario" where id='${U}'`);
    const sdrAntes = sql(`select coalesce("sdrAte"::text,'') from "Empresa" where id='${EMP}'`);
    sql(`update "Empresa" set "sdrAte"=now() + interval '20 days' where id='${EMP}'`);
    sql(`insert into "SdrScript"(id,"empresaId","usuarioId",nome,"conteudoScript",status,"atualizadoEm") values ('t102-sc','${EMP}','${U}','T102','Passo 1','ATIVO',now())`);
    sql(`insert into "SdrAcao"(id,"empresaId","usuarioId",nome,"sdrScriptId",status) values ('t102-ac','${EMP}','${U}','T102 Acao','t102-sc','ATIVA')`);
    sql(`insert into "SdrLead"(id,"empresaId","usuarioId","sdrAcaoId",nome,telefone,status,"atualizadoEm") values ('t102-sl','${EMP}','${U}','t102-ac','Cliente SDR','11988886666','EM_CONVERSA',now())`);
    sql(`insert into "SdrConversa"(id,"sdrLeadId",remetente,mensagem,tipo,"arquivoId",voz,"audioSeg") values ('t102-s1','t102-sl','CLIENTE','(áudio)','audio','t102-a1',true,3)`);
    sql(`insert into "SdrConversa"(id,"sdrLeadId",remetente,mensagem,tipo,voz) values ('t102-s2','t102-sl','CLIENTE','(áudio)','audio',false)`);
    sql(`insert into "SdrConversa"(id,"sdrLeadId",remetente,mensagem,entrega) values ('t102-s3','t102-sl','IA','Pode me escrever?',2)`);
    await p.setViewportSize({ width: 1300, height: 900 });
    await p.goto(BASE + '/sdr/leads/t102-sl'); await p.waitForSelector('[data-testid=papel-sdr]');
    ok('SDR: áudio do cliente aparece com player (voz) e bolinha verde', (await p.locator('[data-testid=papel-sdr] [data-testid=balao-audio]').count()) === 1 && (await p.locator('[data-testid=papel-sdr] [data-testid=bolinha-audio]').getAttribute('data-ouvido')) === 'nao');
    ok('SDR: áudio sem arquivo mostra "expirado"', (await p.locator('[data-testid=papel-sdr] [data-testid=audio-expirado]').count()) === 1);
    ok('SDR: o texto da IA segue em balão normal', /Pode me escrever/.test(await p.locator('[data-testid=papel-sdr]').innerText()));
    await p.locator('[data-testid=papel-sdr] [data-testid=tocar-audio]').click(); await p.waitForTimeout(1200);
    ok('SDR: ao tocar, a bolinha vira azul e o banco guarda "ouvido"', (await p.locator('[data-testid=papel-sdr] [data-testid=bolinha-audio]').getAttribute('data-ouvido')) === 'sim' && await esperar(`select "ouvidoEm" is not null from "SdrConversa" where id='t102-s1'`));
    ok('SDR: o áudio realmente toca', (await p.locator('[data-testid=papel-sdr] audio').evaluate((a) => a.currentTime)) > 0.3);
    await p.screenshot({ path: `${OUT}/audio-sdr.png` });
    sql(`update "Empresa" set "sdrAte"=${sdrAntes ? `'${sdrAntes}'` : 'null'} where id='${EMP}'`);
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 400)); }
  finally { await limpar(); await b.close(); }
  console.log(res.join('\n'));
})();
