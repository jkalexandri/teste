// Testes do motor do SDR (decisão #260): só as regras puras, sem chamar IA.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ESTADO_SDR_INICIAL, conferirRegras, corpoSdr, lerJsonSdr, travarEstado, type MensagemSdr, type OpcaoSdr, type RespostaSdr } from "../src/sdr";

const lead = { nome: "Carlos Silva", produtoOrigem: "Apto" };
const op = (n: string): OpcaoSdr => ({ nomeEmpreendimento: n, valor: "R$ 1", regiao: "X", diferencial: "Y" });
const resp = (o: Partial<RespostaSdr>): RespostaSdr => ({ resposta: "ok", passoAtual: 1, totalPassos: 5, opcaoAtual: 0, ultimaPergunta: "", status: "EM_CONVERSA", ...o });

test("lerJsonSdr lê o JSON mesmo com texto em volta e limita os números", () => {
  const r = lerJsonSdr('blá {"resposta":" Oi! ","passoAtual":2,"totalPassos":900,"opcaoAtual":-3,"status":"interessado"} fim');
  assert.equal(r?.resposta, "Oi!");
  assert.equal(r?.passoAtual, 2);
  assert.equal(r?.totalPassos, 50);
  assert.equal(r?.opcaoAtual, 0);
  assert.equal(r?.status, "INTERESSADO");
  assert.equal(lerJsonSdr("sem json"), null);
  assert.equal(lerJsonSdr('{"resposta":""}'), null);
});

test("travarEstado: começa no passo 1 e nunca pula passo", () => {
  assert.equal(travarEstado(ESTADO_SDR_INICIAL, resp({ passoAtual: 3 }), 0).estado.passoAtual, 1);
  const ant = { ...ESTADO_SDR_INICIAL, passoAtual: 2 };
  const t = travarEstado(ant, resp({ passoAtual: 5 }), 0);
  assert.equal(t.estado.passoAtual, 3);
  assert.equal(t.ajustes.length, 1);
  assert.equal(travarEstado(ant, resp({ passoAtual: 1 }), 0).estado.passoAtual, 2); // não volta
});

test("travarEstado: opção só avança de 1 em 1 e não passa do total", () => {
  const ant = { ...ESTADO_SDR_INICIAL, passoAtual: 3, opcaoAtual: 1 };
  assert.equal(travarEstado(ant, resp({ passoAtual: 3, opcaoAtual: 4 }), 5).estado.opcaoAtual, 2);
  assert.equal(travarEstado(ant, resp({ passoAtual: 3, opcaoAtual: 2 }), 1).estado.opcaoAtual, 1);
});

test("conferirRegras: linhas, perguntas, citações proibidas, saudação e opções juntas", () => {
  const ia: MensagemSdr = { autor: "IA", texto: "Oi Carlos", dia: 0 };
  const base = { mensagens: [ia], opcoes: [op("Aurora"), op("Horizonte")], lead, diaAtual: 0 };
  assert.deepEqual(conferirRegras({ ...base, resposta: "Faz sentido?" }), []);
  assert.ok(conferirRegras({ ...base, resposta: "a\nb\nc\nd" }).some((a) => /4 linhas/.test(a)));
  assert.ok(conferirRegras({ ...base, resposta: "a\nb\nc\nd\ne\nf" }).some((a) => /máximo é 3/.test(a)));
  assert.ok(conferirRegras({ ...base, resposta: "Gosta? Quer ver?" }).some((a) => /Mais de uma pergunta/.test(a)));
  assert.ok(conferirRegras({ ...base, resposta: "Conforme o script, vamos lá" }).some((a) => /cita fonte/.test(a)));
  assert.ok(conferirRegras({ ...base, resposta: "Bom dia! Tudo bem?" }).some((a) => /Saudação repetida/.test(a)));
  assert.ok(conferirRegras({ ...base, resposta: "Temos Aurora e Horizonte" }).some((a) => /Mais de uma opção/.test(a)));
});

test("conferirRegras: nome do lead só uma vez por dia (e de novo no dia seguinte)", () => {
  const ia: MensagemSdr = { autor: "IA", texto: "Oi Carlos, tudo bem?", dia: 0 };
  const base = { mensagens: [ia], opcoes: [], lead };
  assert.ok(conferirRegras({ ...base, resposta: "Carlos, posso te mostrar?", diaAtual: 0 }).some((a) => /nome do cliente/.test(a)));
  assert.ok(!conferirRegras({ ...base, resposta: "Carlos, posso te mostrar?", diaAtual: 1 }).some((a) => /nome do cliente/.test(a)));
});

test("corpoSdr: primeira mensagem, saudação já feita e volta em outro dia", () => {
  const e = ESTADO_SDR_INICIAL;
  assert.match(corpoSdr({ lead, estado: e, mensagens: [], diaAtual: 0 }), /PRIMEIRA mensagem/);
  const m: MensagemSdr[] = [{ autor: "IA", texto: "Oi", dia: 0 }, { autor: "CLIENTE", texto: "sim", dia: 1 }];
  const c = corpoSdr({ lead, estado: e, mensagens: m, diaAtual: 1 });
  assert.match(c, /JÁ foi feita/);
  assert.match(c, /OUTRO DIA/);
});
