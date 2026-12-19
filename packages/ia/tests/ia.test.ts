// Testes da camada de IA (etapa 9a) sem gastar crédito: servidores falsos no lugar da Anthropic
// e do provedor "padrão compatível". Rodar: DATABASE_URL=... CHAVE_CRIPTO=x npx tsx --test tests/*.test.ts
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { prisma } from "@filapro/db";
import { chamarIA, criptografar, custoUsd, gerarMensagens, lerJsonMensagens, testarConfig } from "../src/index";
import { conectorAnthropic } from "../src/conectores/anthropic";
import { conectorCompativel } from "../src/conectores/compativel";

process.env.CHAVE_CRIPTO ??= "teste-ia";

function servidor(responder: (url: string, corpo: any, headers: http.IncomingHttpHeaders) => { status?: number; json: unknown }) {
  const pedidos: { url: string; corpo: any; headers: http.IncomingHttpHeaders }[] = [];
  const s = http.createServer((req, res) => {
    let b = "";
    req.on("data", (d) => (b += d));
    req.on("end", () => {
      const corpo = b ? JSON.parse(b) : null;
      pedidos.push({ url: req.url ?? "", corpo, headers: req.headers });
      const r = responder(req.url ?? "", corpo, req.headers);
      res.writeHead(r.status ?? 200, { "content-type": "application/json" });
      res.end(JSON.stringify(r.json));
    });
  });
  return new Promise<{ url: string; pedidos: typeof pedidos; fechar: () => void }>((ok) =>
    s.listen(0, "127.0.0.1", () => ok({ url: `http://127.0.0.1:${(s.address() as { port: number }).port}`, pedidos, fechar: () => s.close() })),
  );
}

test("custo: entrada, saída e cache (10% leitura, 125% gravação)", () => {
  // Haiku 5.5: US$ 0,10 / 0,50 por milhão
  assert.equal(custoUsd({ entrada: 1_000_000, saida: 0, cacheLeitura: 0, cacheEscrita: 0 }, { entrada: 0.1, saida: 0.5 }), 0.1);
  assert.equal(custoUsd({ entrada: 0, saida: 2_000_000, cacheLeitura: 0, cacheEscrita: 0 }, { entrada: 0.1, saida: 0.5 }), 1);
  assert.ok(Math.abs(custoUsd({ entrada: 0, saida: 0, cacheLeitura: 1_000_000, cacheEscrita: 1_000_000 }, { entrada: 4, saida: 20 }) - (0.4 + 5)) < 1e-9);
});

test("lê o JSON das mensagens, mesmo com texto em volta", () => {
  // Formato novo (decisão #232): versões com estrutura
  const m = lerJsonMensagens('Aqui está:\n{"principal":"Oi {nome}","versoes":[{"estrutura":"PERGUNTA","texto":"A?"},{"estrutura":"DIRETO","texto":"B"},{"estrutura":"XYZ","texto":"C"}]}\nFim');
  assert.deepEqual(m, { principal: "Oi {nome}", versoes: [{ texto: "A?", estrutura: "PERGUNTA" }, { texto: "B", estrutura: "DIRETO" }, { texto: "C", estrutura: "DIRETO" }] });
  // Formato antigo (lista de textos) ainda é aceito
  assert.deepEqual(lerJsonMensagens('{"principal":"P","variacoes":["a","b"]}'), { principal: "P", versoes: [{ texto: "a", estrutura: "DIRETO" }, { texto: "b", estrutura: "DIRETO" }] });
  assert.equal(lerJsonMensagens("sem json"), null);
  assert.equal(lerJsonMensagens('{"principal":""}'), null);
});

test("versões: tira vazias e repetidas e limita a 10 por geração", () => {
  const muitas = Array.from({ length: 15 }, (_, i) => ({ estrutura: "DIRETO", texto: `Versão ${i}` }));
  const m = lerJsonMensagens(JSON.stringify({ principal: "P", versoes: [{ texto: "  " }, { texto: "Igual" }, { texto: "igual " }, ...muitas] }));
  assert.equal(m!.versoes.length, 10);
  assert.equal(m!.versoes.filter((v) => v.texto.toLowerCase() === "igual").length, 1);
  // Só versões (a principal já existe): sem principal no JSON é válido, sem versões não
  assert.deepEqual(lerJsonMensagens('{"versoes":[{"texto":"x","estrutura":"PERGUNTA"}]}', false), { principal: "", versoes: [{ texto: "x", estrutura: "PERGUNTA" }] });
  assert.equal(lerJsonMensagens('{"versoes":[]}', false), null);
});

test("conector Claude: biblioteca oficial, cache no bloco fixo, esforço baixo e uso de tokens", async () => {
  const s = await servidor(() => ({
    json: {
      id: "msg_1", type: "message", role: "assistant", model: "claude-haiku-5-5", stop_reason: "end_turn", stop_sequence: null,
      content: [{ type: "text", text: "Conexão OK" }],
      usage: { input_tokens: 120, output_tokens: 8, cache_read_input_tokens: 900, cache_creation_input_tokens: 0 },
    },
  }));
  try {
    const r = await conectorAnthropic.chamar(
      { provedor: "anthropic", modelo: "claude-haiku-5-5", urlBase: s.url, chave: "sk-teste" },
      { sistema: "Instruções", contexto: "Ficha", mensagens: [{ papel: "usuario", texto: "Oi" }], maxTokens: 300 },
    );
    assert.equal(r.texto, "Conexão OK");
    assert.deepEqual(r.uso, { entrada: 120, saida: 8, cacheLeitura: 900, cacheEscrita: 0 });
    const p = s.pedidos[0]!;
    assert.equal(p.url, "/v1/messages");
    // A biblioteca 1.x envia a chave em "authorization: Bearer" (versões antigas usavam x-api-key)
    assert.ok(p.headers.authorization === "Bearer sk-teste" || p.headers["x-api-key"] === "sk-teste");
    assert.equal(p.corpo.max_tokens, 300);
    assert.equal(p.corpo.output_config.effort, "low");
    assert.deepEqual(p.corpo.system.at(-1).cache_control, { type: "ephemeral" });
    assert.equal(p.corpo.fallbacks, undefined); // Haiku não usa fallback
  } finally { s.fechar(); }
});

test("conector Claude: Opus/Sonnet 5.5 pedem o 'plano B' automático em caso de recusa", async () => {
  const s = await servidor(() => ({ json: { id: "m", type: "message", role: "assistant", model: "claude-opus-5-5", stop_reason: "end_turn", stop_sequence: null, content: [{ type: "text", text: "ok" }], usage: { input_tokens: 1, output_tokens: 1 } } }));
  try {
    await conectorAnthropic.chamar({ provedor: "anthropic", modelo: "claude-opus-5-5", urlBase: s.url, chave: "k" }, { sistema: "x", mensagens: [{ papel: "usuario", texto: "y" }], maxTokens: 10 });
    assert.equal(s.pedidos[0]!.corpo.fallbacks, "default");
    assert.match(String(s.pedidos[0]!.headers["anthropic-beta"]), /server-side-fallback-2026-07-01/);
  } finally { s.fechar(); }
});

test("conector Claude: chave inválida vira mensagem clara", async () => {
  const s = await servidor(() => ({ status: 401, json: { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } } }));
  try {
    await assert.rejects(conectorAnthropic.chamar({ provedor: "anthropic", modelo: "claude-haiku-5-5", urlBase: s.url, chave: "errada" }, { sistema: "x", mensagens: [{ papel: "usuario", texto: "y" }], maxTokens: 10 }), /Chave da Anthropic inválida/);
  } finally { s.fechar(); }
});

test("conector padrão compatível: /chat/completions com Bearer", async () => {
  const s = await servidor(() => ({ json: { model: "gemini-x", choices: [{ message: { content: "Olá!" } }], usage: { prompt_tokens: 50, completion_tokens: 5 } } }));
  try {
    const r = await conectorCompativel.chamar({ provedor: "compativel", modelo: "gemini-x", urlBase: s.url + "/v1/", chave: "abc" }, { sistema: "S", contexto: "C", mensagens: [{ papel: "usuario", texto: "Oi" }], maxTokens: 50 });
    assert.equal(r.texto, "Olá!");
    assert.deepEqual(r.uso, { entrada: 50, saida: 5, cacheLeitura: 0, cacheEscrita: 0 });
    assert.equal(s.pedidos[0]!.url, "/v1/chat/completions");
    assert.equal(s.pedidos[0]!.headers.authorization, "Bearer abc");
    assert.equal(s.pedidos[0]!.corpo.messages[0].content, "S\n\nC");
  } finally { s.fechar(); }
});

test("chamarIA: usa a configuração do banco, descriptografa a chave e registra uso e custo", async () => {
  const s = await servidor(() => ({ json: { model: "m", choices: [{ message: { content: '{"principal":"Oi {nome}","versoes":[{"estrutura":"DIRETO","texto":"a"},{"estrutura":"PERGUNTA","texto":"b"},{"estrutura":"DIRETO","texto":"c"}]}' } }], usage: { prompt_tokens: 1_000_000, completion_tokens: 0 } } }));
  try {
    await prisma.configIA.upsert({
      where: { tarefa: "gerar_mensagens" },
      update: { provedor: "compativel", modelo: "m", urlBase: s.url, chave: criptografar("segredo"), precoEntrada: 2, precoSaida: 10 },
      create: { tarefa: "gerar_mensagens", provedor: "compativel", modelo: "m", urlBase: s.url, chave: criptografar("segredo"), precoEntrada: 2, precoSaida: 10 },
    });
    const r = await gerarMensagens("Quero apresentar meu serviço", "", { empresaId: null, usuarioId: "teste-ia-u" });
    assert.equal(r.principal, "Oi {nome}");
    assert.equal(r.versoes.length, 3);
    assert.equal(r.versoes[1]!.estrutura, "PERGUNTA");
    assert.equal(s.pedidos[0]!.headers.authorization, "Bearer segredo");
    const uso = await prisma.usoIA.findFirst({ where: { usuarioId: "teste-ia-u" }, orderBy: { criadoEm: "desc" } });
    assert.equal(uso?.custoUsd, 2);
    assert.equal(uso?.ok, true);
  } finally {
    s.fechar();
    await prisma.configIA.deleteMany({ where: { tarefa: "gerar_mensagens" } });
    await prisma.usoIA.deleteMany({ where: { usuarioId: "teste-ia-u" } });
  }
});

test("falha da IA é registrada com custo zero; teste de configuração não salva", async () => {
  await assert.rejects(chamarIA("qualificar", { sistema: "x", mensagens: [{ papel: "usuario", texto: "y" }], maxTokens: 5 }, { usuarioId: "teste-ia-f" }), /Chave da Anthropic não configurada/);
  const u = await prisma.usoIA.findFirst({ where: { usuarioId: "teste-ia-f" } });
  assert.equal(u?.ok, false);
  assert.equal(u?.custoUsd, 0);
  const t = await testarConfig("qualificar", { tarefa: "qualificar", provedor: "simulado", modelo: "simulado", urlBase: "", chave: null, precoEntrada: 0, precoSaida: 0 });
  assert.match(t.texto, /Resposta simulada/);
  assert.equal(await prisma.configIA.count({ where: { tarefa: "qualificar" } }), 0);
  await prisma.usoIA.deleteMany({ where: { usuarioId: "teste-ia-f" } });
  await prisma.usoIA.deleteMany({ where: { tarefa: "qualificar", provedor: "simulado" } });
});

after(() => prisma.$disconnect());

test("Conversas IA: lê o JSON da resposta e corrige valores inválidos", async () => {
  const { lerJsonConversa } = await import("../src/conversa");
  const r = lerJsonConversa('ok {"resposta":"Oi!","temperatura":"quente","status":"QUALIFICADO","naoSei":false,"motivo":"quer agendar"} fim');
  assert.deepEqual(r, { resposta: "Oi!", temperatura: "QUENTE", status: "QUALIFICADO", naoSei: false, motivo: "quer agendar", enviarArquivo: null, pedidoDoLead: false, produtoIdentificado: null, nenhumProdutoServe: false });
  const r2 = lerJsonConversa('{"resposta":"Vou confirmar","temperatura":"X","status":"VENDA","naoSei":true}');
  assert.equal(r2?.temperatura, "MORNO");
  assert.equal(r2?.status, "EM_CONVERSA");
  assert.equal(r2?.naoSei, true);
  assert.equal(lerJsonConversa('{"resposta":""}'), null);
  assert.equal(lerJsonConversa("sem json"), null);
});

test("gerarMensagens: pede 10 versões, regras de prova social e só usa fatos reais (decisão #232)", async () => {
  const s = await servidor(() => ({ json: { model: "m", choices: [{ message: { content: '{"principal":"P","versoes":[{"estrutura":"DIRETO","texto":"a"}]}' } }], usage: { prompt_tokens: 1, completion_tokens: 1 } } }));
  try {
    await prisma.configIA.upsert({
      where: { tarefa: "gerar_mensagens" },
      update: { provedor: "compativel", modelo: "m", urlBase: s.url, chave: criptografar("segredo"), precoEntrada: 0, precoSaida: 0 },
      create: { tarefa: "gerar_mensagens", provedor: "compativel", modelo: "m", urlBase: s.url, chave: criptografar("segredo"), precoEntrada: 0, precoSaida: 0 },
    });
    await gerarMensagens("Quero apresentar meu serviço", "", { empresaId: null, usuarioId: "teste-ia-u2" });
    const sistema = JSON.stringify(s.pedidos[0]!.corpo);
    assert.match(sistema, /10 versões/);
    assert.match(sistema, /PROVA_SOCIAL/);
    assert.match(sistema, /NÃO escreva versões PROVA_SOCIAL/);
    assert.match(sistema, /não invente/);
  } finally {
    s.fechar();
    await prisma.configIA.deleteMany({ where: { tarefa: "gerar_mensagens" } });
    await prisma.usoIA.deleteMany({ where: { usuarioId: "teste-ia-u2" } });
  }
});

test("gerarMensagens com principal escolhida: só versões, a principal fica como está", async () => {
  const s = await servidor(() => ({ json: { model: "m", choices: [{ message: { content: '{"versoes":[{"estrutura":"PERGUNTA","texto":"v1"},{"estrutura":"DIRETO","texto":"v2"}]}' } }], usage: { prompt_tokens: 1, completion_tokens: 1 } } }));
  try {
    await prisma.configIA.upsert({
      where: { tarefa: "gerar_mensagens" },
      update: { provedor: "compativel", modelo: "m", urlBase: s.url, chave: criptografar("segredo"), precoEntrada: 0, precoSaida: 0 },
      create: { tarefa: "gerar_mensagens", provedor: "compativel", modelo: "m", urlBase: s.url, chave: criptografar("segredo"), precoEntrada: 0, precoSaida: 0 },
    });
    const r = await gerarMensagens("ref", "", { empresaId: null, usuarioId: "teste-ia-u3" }, "  Minha principal  ");
    assert.equal(r.principal, "Minha principal");
    assert.equal(r.versoes.length, 2);
    const corpo = JSON.stringify(s.pedidos[0]!.corpo);
    assert.match(corpo, /SOMENTE VERSÕES/);
    assert.match(corpo, /Minha principal/);
  } finally {
    s.fechar();
    await prisma.configIA.deleteMany({ where: { tarefa: "gerar_mensagens" } });
    await prisma.usoIA.deleteMany({ where: { usuarioId: "teste-ia-u3" } });
  }
});

test("gerarMensagens: resposta cortada tenta de novo com limite maior (4.000 → 8.000)", async () => {
  let chamada = 0;
  const anth = (texto: string, parada: string) => ({ json: { id: "m", type: "message", role: "assistant", model: "claude-haiku-5-5", stop_reason: parada, stop_sequence: null, content: [{ type: "text", text: texto }], usage: { input_tokens: 1, output_tokens: 1 } } });
  const s = await servidor(() => (++chamada === 1
    ? anth('{"principal":"P","versoes":[{"texto":"cor', "max_tokens")
    : anth('{"principal":"P","versoes":[{"estrutura":"DIRETO","texto":"completa"}]}', "end_turn")));
  try {
    await prisma.configIA.upsert({
      where: { tarefa: "gerar_mensagens" },
      update: { provedor: "anthropic", modelo: "claude-haiku-5-5", urlBase: s.url, chave: criptografar("segredo"), precoEntrada: 0, precoSaida: 0 },
      create: { tarefa: "gerar_mensagens", provedor: "anthropic", modelo: "claude-haiku-5-5", urlBase: s.url, chave: criptografar("segredo"), precoEntrada: 0, precoSaida: 0 },
    });
    const r = await gerarMensagens("ref", "", { empresaId: null, usuarioId: "teste-ia-u4" });
    assert.equal(r.versoes[0]!.texto, "completa");
    assert.equal(s.pedidos.length, 2);
    assert.equal(s.pedidos[0]!.corpo.max_tokens, 4000);
    assert.equal(s.pedidos[1]!.corpo.max_tokens, 8000);
  } finally {
    s.fechar();
    await prisma.configIA.deleteMany({ where: { tarefa: "gerar_mensagens" } });
    await prisma.usoIA.deleteMany({ where: { usuarioId: "teste-ia-u4" } });
  }
});

// ===== Regra da marca (decisão #235): o lead nunca vê o nome da plataforma =====
async function comResposta(conteudo: string, usuario: string, fn: (s: Awaited<ReturnType<typeof servidor>>) => Promise<void>) {
  const s = await servidor(() => ({ json: { model: "m", choices: [{ message: { content: conteudo } }], usage: { prompt_tokens: 1, completion_tokens: 1 } } }));
  try {
    await prisma.configIA.upsert({
      where: { tarefa: "gerar_mensagens" },
      update: { provedor: "compativel", modelo: "m", urlBase: s.url, chave: criptografar("segredo"), precoEntrada: 0, precoSaida: 0 },
      create: { tarefa: "gerar_mensagens", provedor: "compativel", modelo: "m", urlBase: s.url, chave: criptografar("segredo"), precoEntrada: 0, precoSaida: 0 },
    });
    await fn(s);
  } finally { s.fechar(); await prisma.configIA.deleteMany({ where: { tarefa: "gerar_mensagens" } }); await prisma.usoIA.deleteMany({ where: { usuarioId: usuario } }); }
}

test("marca: o pedido à IA proíbe citar a plataforma", async () => {
  await comResposta('{"principal":"Oi {nome}","versoes":[{"estrutura":"DIRETO","texto":"a"}]}', "teste-ia-m1", async (s) => {
    await gerarMensagens("ref", "", { empresaId: null, usuarioId: "teste-ia-m1" });
    const corpo = JSON.stringify(s.pedidos[0]!.corpo);
    assert.match(corpo, /NUNCA cite o nome da plataforma/);
    assert.match(corpo, /FilaPro Leads/);
  });
});

test("marca: versão que cita FilaPro é descartada; as outras ficam", async () => {
  await comResposta('{"principal":"Oi {nome}, tudo bem?","versoes":[{"estrutura":"DIRETO","texto":"Aqui é do FilaPro Leads, tudo bem?"},{"estrutura":"PERGUNTA","texto":"Posso te ajudar?"},{"estrutura":"DIRETO","texto":"Mensagem da Fila Pro para você"}]}', "teste-ia-m2", async () => {
    const r = await gerarMensagens("ref", "", { empresaId: null, usuarioId: "teste-ia-m2" });
    assert.deepEqual(r.versoes.map((v) => v.texto), ["Posso te ajudar?"]);
  });
});

test("marca: se a principal citar a plataforma, a geração é recusada com mensagem clara", async () => {
  await comResposta('{"principal":"Oi, aqui é o FilaPro!","versoes":[{"estrutura":"DIRETO","texto":"a"}]}', "teste-ia-m3", async () => {
    await assert.rejects(gerarMensagens("ref", "", { empresaId: null, usuarioId: "teste-ia-m3" }), /citou o nome da plataforma/);
  });
});

test("marca: só as versões (principal já escolhida) — todas citando a plataforma é erro", async () => {
  await comResposta('{"versoes":[{"estrutura":"DIRETO","texto":"FilaPro Leads aqui"}]}', "teste-ia-m4", async () => {
    await assert.rejects(gerarMensagens("ref", "", { empresaId: null, usuarioId: "teste-ia-m4" }, "Minha principal"), /citou o nome da plataforma/);
  });
});
