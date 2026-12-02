// Testes das camadas 13 e 14 do antibloqueio (decisão #229): carimbo de data e hora, frases de cancelamento e palavras de saída.
// Uso: npx tsx --test apps/web/tests/envio-camadas-unit.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { DESLOCAMENTO_MAX_MIN, PAUSA_LONGA, deslocamentoInicioDia, dentroDaJanela, proximoIntervaloMs, rotuloOrigem, FRASES_DESCADASTRO, MODELOS_CARIMBO, PALAVRAS_SAIR, TEXTO_DESCADASTRO_PADRAO, carimboDataHora, montarMensagem } from "@filapro/db/src/envio";

// Terça-feira, 01/12/2026, 10:32 em Brasília (13:32 UTC)
const QUANDO = new Date("2026-12-01T13:32:00Z");
const base = { nome: "Maria", saudacao: "Oi", descadastro: false, textoDescadastro: "", incluirDataHora: false, quando: QUANDO };

test("carimbo: os 3 modelos, no horário de Brasília", () => {
  assert.equal(MODELOS_CARIMBO, 3);
  assert.equal(carimboDataHora(QUANDO, 0), "Enviado em 01/12/2026 às 10:32");
  assert.equal(carimboDataHora(QUANDO, 1), "Terça-feira, 01/12 às 10:32");
  assert.equal(carimboDataHora(QUANDO, 2), "01/12/2026, 10:32");
  // Modelo fora da faixa dá a volta (nunca quebra)
  assert.equal(carimboDataHora(QUANDO, 3), carimboDataHora(QUANDO, 0));
  assert.equal(carimboDataHora(QUANDO, -1), carimboDataHora(QUANDO, 2));
});

test("carimbo: meia-noite de Brasília não vira 24:00", () => {
  const meiaNoite = new Date("2026-12-02T03:00:00Z");
  assert.match(carimboDataHora(meiaNoite, 0), /às 00:00$/);
});

test("mensagem: linha em branco antes do carimbo e o sorteio escolhe o modelo", () => {
  const a = montarMensagem("Oi {nome}, tudo bem?", { ...base, incluirDataHora: true, sorteioCarimbo: 0.1 });
  assert.equal(a, "Oi Maria, tudo bem?\n\nEnviado em 01/12/2026 às 10:32");
  const b = montarMensagem("Oi {nome}, tudo bem?", { ...base, incluirDataHora: true, sorteioCarimbo: 0.5 });
  assert.equal(b, "Oi Maria, tudo bem?\n\nTerça-feira, 01/12 às 10:32");
  const c = montarMensagem("Oi {nome}, tudo bem?", { ...base, incluirDataHora: true, sorteioCarimbo: 0.99 });
  assert.equal(c, "Oi Maria, tudo bem?\n\n01/12/2026, 10:32");
  // Sorteio 1 e valores estranhos não saem da lista
  assert.match(montarMensagem("x", { ...base, incluirDataHora: true, sorteioCarimbo: 1 }), /01\/12\/2026, 10:32$/);
  assert.match(montarMensagem("x", { ...base, incluirDataHora: true, sorteioCarimbo: NaN }), /Enviado em/);
});

test("carimbo desligado: nada de data na mensagem", () => {
  assert.equal(montarMensagem("Olá", { ...base, sorteioCarimbo: 0.5 }), "Olá");
});

test("cancelamento: 3 frases padrão, todas pedem SAIR, a primeira é a de sempre", () => {
  assert.equal(FRASES_DESCADASTRO.length, 3);
  assert.equal(FRASES_DESCADASTRO[0], TEXTO_DESCADASTRO_PADRAO);
  for (const f of FRASES_DESCADASTRO) assert.match(f, /\*SAIR\*/);
  const textos = [0.1, 0.5, 0.9].map((s) => montarMensagem("Oi", { ...base, descadastro: true, sorteioDescadastro: s }));
  assert.equal(new Set(textos).size, 3, "cada sorteio dá uma frase diferente");
  for (const t of textos) assert.match(t, /^Oi\n\n_.+\*SAIR\*\._$/);
});

test("cancelamento: sem sorteio vale a frase padrão (como antes)", () => {
  assert.equal(montarMensagem("Oi", { ...base, descadastro: true }), `Oi\n\n_${TEXTO_DESCADASTRO_PADRAO}_`);
});

test("cancelamento: texto escrito pelo usuário vale sempre, sem sorteio", () => {
  for (const s of [0, 0.5, 0.99]) {
    assert.equal(montarMensagem("Oi", { ...base, descadastro: true, textoDescadastro: "Não quer mais? Mande *SAIR*.", sorteioDescadastro: s }), "Oi\n\n_Não quer mais? Mande *SAIR*._");
  }
  // Texto só com espaços conta como vazio
  assert.match(montarMensagem("Oi", { ...base, descadastro: true, textoDescadastro: "   ", sorteioDescadastro: 0.5 }), /Para não receber mais/);
});

test("cancelamento desligado: sem frase", () => {
  assert.equal(montarMensagem("Oi", { ...base, descadastro: false, sorteioDescadastro: 0.5 }), "Oi");
});

test("data e cancelamento juntos: data primeiro, cancelamento por último, cada um separado por linha em branco", () => {
  const t = montarMensagem("Oi", { ...base, descadastro: true, incluirDataHora: true, sorteioCarimbo: 0.1, sorteioDescadastro: 0.5 });
  assert.equal(t, "Oi\n\nEnviado em 01/12/2026 às 10:32\n\n_Para não receber mais, responda *SAIR*._");
});

test("palavras de saída: REMOVER entrou, as antigas continuam", () => {
  for (const p of ["SAIR", "PARAR", "STOP", "CANCELAR", "REMOVER"]) assert.ok(PALAVRAS_SAIR.includes(p), p);
  assert.equal(PALAVRAS_SAIR.length, 5);
});

test("marca: nenhum carimbo nem frase de cancelamento cita a plataforma (decisão #235)", () => {
  for (let m = 0; m < MODELOS_CARIMBO; m++) assert.doesNotMatch(carimboDataHora(QUANDO, m), /fila\s*pro/i);
  for (const f of FRASES_DESCADASTRO) assert.doesNotMatch(f, /fila\s*pro/i);
  const completa = montarMensagem("Oi {nome}, tudo bem?", { ...base, descadastro: true, incluirDataHora: true, sorteioCarimbo: 0.9, sorteioDescadastro: 0.9 });
  assert.doesNotMatch(completa, /fila\s*pro/i);
});

test("{origem}: vira Facebook ou Google para lead de anúncio e o trecho some para os demais (decisão #239)", () => {
  assert.equal(rotuloOrigem("facebook"), "Facebook");
  assert.equal(rotuloOrigem("GOOGLE"), "Google");
  assert.equal(rotuloOrigem("outro"), "");
  assert.equal(rotuloOrigem(null), "");
  const t = "Oi {nome}, vi que você veio pelo {origem}. Posso ajudar?";
  assert.equal(montarMensagem(t, { ...base, origem: "Facebook" }), "Oi Maria, vi que você veio pelo Facebook. Posso ajudar?");
  assert.equal(montarMensagem(t, { ...base, origem: "" }), "Oi Maria, vi que você veio pelo. Posso ajudar?");
  assert.equal(montarMensagem(t, base), "Oi Maria, vi que você veio pelo. Posso ajudar?");
  assert.doesNotMatch(montarMensagem(t, { ...base, origem: "   " }), /\{origem\}/);
});

// ===== Camadas 3 e 9 (decisão #241) =====
const global = { horaMinima: 480, horaMaxima: 1200, feriados: [] as string[] };
const janela = { inicio: 480, fim: 1200 };

test("Camada 9: o deslocamento do início fica entre 0 e 30 min, é igual no mesmo dia e varia de um dia para o outro", () => {
  const dias = Array.from({ length: 60 }, (_, i) => `2026-12-${String((i % 28) + 1).padStart(2, "0")}-${i}`);
  const valores = dias.map(deslocamentoInicioDia);
  assert.ok(valores.every((v) => v >= 0 && v <= DESLOCAMENTO_MAX_MIN));
  assert.ok(new Set(valores).size >= 10, "varia bastante");
  assert.equal(deslocamentoInicioDia("2026-12-02"), deslocamentoInicioDia("2026-12-02"));
});

test("Camada 9: com início variável a janela abre só depois do deslocamento; sem a opção abre na hora de sempre", () => {
  const dia = ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26"].find((d) => deslocamentoInicioDia(d) >= 1)!;
  const off = deslocamentoInicioDia(dia);
  const em = (min: number) => new Date(new Date(`${dia}T11:00:00Z`).getTime() + min * 60_000); // 08h00 SP + min
  assert.equal(dentroDaJanela(janela, global, em(0)).pode, true);
  assert.equal(dentroDaJanela(janela, global, em(off - 1), { inicioVariavel: true }).pode, false);
  assert.equal(dentroDaJanela(janela, global, em(off), { inicioVariavel: true }).pode, true);
  // janela curta (menos de 2 h) não anda
  assert.equal(dentroDaJanela({ inicio: 480, fim: 540 }, global, em(0), { inicioVariavel: true }).pode, true);
});

test("Camada 9: pausa de almoço só das 12h às 13h e só quando pedida", () => {
  const seg = (h: number, m: number) => new Date(Date.UTC(2026, 10, 23, h + 3, m)); // segunda, horário de Brasília
  assert.equal(dentroDaJanela(janela, global, seg(12, 30)).pode, true);
  const r = dentroDaJanela(janela, global, seg(12, 30), { pausaAlmoco: true });
  assert.deepEqual([r.pode, r.motivo], [false, "pausa de almoço"]);
  assert.equal(dentroDaJanela(janela, global, seg(11, 59), { pausaAlmoco: true }).pode, true);
  assert.equal(dentroDaJanela(janela, global, seg(13, 0), { pausaAlmoco: true }).pode, true);
});

test("Camada 3: o intervalo nunca repete o anterior e fica sempre dentro da faixa do modo", () => {
  for (const modo of ["CONSERVADOR", "EQUILIBRADO", "RAPIDO"] as const) {
    const faixa = { CONSERVADOR: [30, 60], EQUILIBRADO: [20, 40], RAPIDO: [10, 25] }[modo]!;
    for (const anterior of [null, 30_000, 45_000, 25_000, 60_000, 10_000]) {
      for (const s of [0, 0.01, 0.5, 0.99, 1, NaN]) {
        const ms = proximoIntervaloMs(modo, s, anterior);
        assert.ok(ms >= faixa[0]! * 1000 && ms <= faixa[1]! * 1000, `${modo} ${s} ${ms}`);
        if (anterior !== null) assert.ok(Math.abs(ms - anterior) >= 2000 || anterior < faixa[0]! * 1000 || anterior > faixa[1]! * 1000, `${modo} ${s} repetiu ${anterior}`);
      }
    }
  }
  assert.deepEqual([PAUSA_LONGA.cada, PAUSA_LONGA.minMin, PAUSA_LONGA.maxMin], [100, 15, 30]);
});
