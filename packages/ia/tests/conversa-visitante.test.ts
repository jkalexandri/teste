// Fale conosco (decisão #178): o que a IA do chat da tela de Planos recebe — material comercial e script do dono só no chat do site,
// com a ordem de autoridade (dados dos planos > script > material). Servidor falso no lugar do provedor, sem gastar crédito.
// Rodar: DATABASE_URL=... CHAVE_CRIPTO=x npx tsx --test --test-concurrency=1 tests/*.test.ts  (SERIAL: este teste e o status-atendimento mexem na mesma configuração de IA "conversar")
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { prisma } from "@filapro/db";
import { criptografar } from "../src/index";
import { responderConversa } from "../src/conversa";

process.env.CHAVE_CRIPTO ??= "teste-ia";

let pedidos: { corpo: any }[] = [];
let servidor: http.Server;
let url = "";
let antes: Awaited<ReturnType<typeof prisma.configIA.findUnique>> = null;
let JSON_OK = JSON.stringify({ resposta: "Oi! Me conta o que você vende?", temperatura: "MORNO", status: "EM_CONVERSA", naoSei: false, motivo: "teste" });

before(async () => {
  antes = await prisma.configIA.findUnique({ where: { tarefa: "conversar" } });
  servidor = http.createServer((req, res) => {
    let b = "";
    req.on("data", (d) => (b += d));
    req.on("end", () => {
      pedidos.push({ corpo: b ? JSON.parse(b) : null });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ model: "m", choices: [{ message: { content: JSON_OK } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }));
    });
  });
  await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok));
  url = `http://127.0.0.1:${(servidor.address() as { port: number }).port}`;
  const d = { provedor: "compativel", modelo: "m", urlBase: url, chave: criptografar("segredo"), precoEntrada: 0, precoSaida: 0 };
  await prisma.configIA.upsert({ where: { tarefa: "conversar" }, update: d, create: { tarefa: "conversar", ...d } });
});
after(async () => {
  servidor.close();
  if (antes) { const { tarefa, ...r } = antes; await prisma.configIA.update({ where: { tarefa }, data: r }); } else await prisma.configIA.deleteMany({ where: { tarefa: "conversar" } });
  await prisma.usoIA.deleteMany({ where: { usuarioId: "teste-visitante" } });
  await prisma.$disconnect();
});

const base = { ficha: "Empresa: FilaPro Leads\n\nPlanos à venda (valores valem EXATAMENTE como estão aqui):\n- Individual: PROMOÇÃO: de R$ 49,90 por R$ 29,90 por 31 dias", comoQualificar: "", resumo: "", nomeLead: "Visitante", recentes: [{ autor: "LEAD" as const, texto: "quanto custa?" }] };
const quem = { empresaId: null, usuarioId: "teste-visitante" };
const conteudo = () => String(pedidos.at(-1)!.corpo.messages.map((m: any) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content))).join("\n"));

test("chat do site: o material comercial e o script do dono vão para a IA, com a regra de autoridade", async () => {
  pedidos = [];
  const r = await responderConversa({ ...base, visitanteSite: true, comercial: "MATERIAL-COMERCIAL-XYZ: primeiro entenda, depois recomende", orientacoesVisitante: "SCRIPT-DO-DONO-ABC: abra perguntando o ramo" }, quem);
  assert.equal(r.resposta, "Oi! Me conta o que você vende?");
  const c = conteudo();
  assert.match(c, /MATERIAL-COMERCIAL-XYZ/);
  assert.match(c, /SCRIPT-DO-DONO-ABC/);
  assert.match(c, /PROMOÇÃO: de R\$ 49,90 por R\$ 29,90/, "os planos com a promoção cadastrada vão na ficha");
  assert.match(c, /vale mais que o material comercial quando houver conflito, mas NUNCA mais que os dados dos planos/);
  assert.match(c, /use SOMENTE os que constam em "Planos à venda"/, "o canal manda usar só os valores cadastrados");
  assert.ok(c.indexOf("Material comercial (como conduzir") < c.indexOf("Script de atendimento do dono do FilaPro Leads ("), "no contexto, o script vem depois do material (vale mais)");
});

test("sem script, só o material; sem os dois, a conversa segue como antes", async () => {
  pedidos = [];
  await responderConversa({ ...base, visitanteSite: true, comercial: "SO-MATERIAL" }, quem);
  assert.match(conteudo(), /SO-MATERIAL/);
  assert.doesNotMatch(conteudo(), /Script de atendimento do dono do FilaPro Leads \(/, "sem script, o bloco do script não entra no contexto");
  pedidos = [];
  await responderConversa({ ...base, visitanteSite: true }, quem);
  assert.doesNotMatch(conteudo(), /Material comercial \(como conduzir|Script de atendimento do dono do FilaPro Leads \(/);
});

test("conversa de LEAD (WhatsApp dos clientes): o material comercial e o script do Fale conosco NUNCA entram, mesmo se passados", async () => {
  pedidos = [];
  await responderConversa({ ...base, comercial: "MATERIAL-QUE-NAO-PODE-VAZAR", orientacoesVisitante: "SCRIPT-QUE-NAO-PODE-VAZAR" }, quem);
  const c = conteudo();
  assert.doesNotMatch(c, /MATERIAL-QUE-NAO-PODE-VAZAR|SCRIPT-QUE-NAO-PODE-VAZAR/);
  assert.doesNotMatch(c, /Canal: chat da tela de Planos/);
});

test("decisão #179: o chat do site usa o texto-base PRÓPRIO do consultor (sem a regra de usar SOMENTE a ficha, que fazia a IA ignorar o script)", async () => {
  pedidos = [];
  await responderConversa({ ...base, visitanteSite: true, comercial: "MAT", orientacoesVisitante: "SCR" }, quem);
  const c = conteudo();
  assert.match(c, /CONSULTOR COMERCIAL DO FILAPRO LEADS/);
  assert.match(c, /"Script de atendimento do dono": é o ROTEIRO que você SEGUE/);
  assert.match(c, /em ordem de autoridade/);
  assert.match(c, /ÚNICA fonte de valores/);
  assert.match(c, /Em conflito com o material comercial, vale o script/);
  assert.match(c, /nem o script do dono muda isto/);
  assert.doesNotMatch(c, /Use SOMENTE as informações da ficha da empresa/, "essa regra dos leads não pode valer para o visitante");
  assert.doesNotMatch(c, /ATENDENTE DE WHATSAPP/);
  assert.match(c, /O script do dono vale em TODA resposta, não só na primeira/, "o script não vale só na abertura");
  assert.match(c, /escritas ANTES do script existir ou em outro estilo/, "conversa que já tinha respostas antigas passa a seguir o script");
  // E o resto continua igual: JSON com temperatura, status e naoSei
  assert.match(c, /"naoSei": false/);
});

test("conversa de LEAD continua com o texto-base de sempre (só a ficha)", async () => {
  pedidos = [];
  await responderConversa({ ...base }, quem);
  const c = conteudo();
  assert.match(c, /ATENDENTE DE WHATSAPP/);
  assert.match(c, /Use SOMENTE as informações da ficha da empresa/);
  assert.doesNotMatch(c, /CONSULTOR COMERCIAL/);
});

test("conversa de LEAD: o script de atendimento do dono vai para a IA, com a regra de que os dados e a segurança valem acima dele (decisão #243)", async () => {
  pedidos = [];
  await responderConversa({ ...base, scriptAtendimento: "SCRIPT-LEAD-QWE: abra perguntando o nome e faça uma pergunta por vez" }, quem);
  const c = conteudo();
  assert.match(c, /SCRIPT-LEAD-QWE/);
  assert.match(c, /Script de atendimento da empresa \(SIGA este script/);
  assert.match(c, /não inventar preço, prazo ou condição\) continuam valendo acima dele/);
  assert.match(c, /Use SOMENTE as informações da ficha da empresa, dos "Materiais" .* e do "Script de atendimento"/s, "o texto-base reconhece materiais e script como fontes");
});

test("conversa de LEAD sem script (ou só com espaços): o bloco do script não entra", async () => {
  pedidos = [];
  await responderConversa({ ...base }, quem);
  assert.doesNotMatch(conteudo(), /Script de atendimento da empresa \(SIGA/);
  pedidos = [];
  await responderConversa({ ...base, scriptAtendimento: "   \n " }, quem);
  assert.doesNotMatch(conteudo(), /Script de atendimento da empresa \(SIGA/);
});

test("o script dos leads NUNCA entra no chat do site (que tem o script próprio do Fale conosco)", async () => {
  pedidos = [];
  await responderConversa({ ...base, visitanteSite: true, scriptAtendimento: "SCRIPT-LEAD-NAO-DEVE-ENTRAR" }, quem);
  assert.doesNotMatch(conteudo(), /SCRIPT-LEAD-NAO-DEVE-ENTRAR/);
});

test("conversa de LEAD: os materiais completos vão no bloco fixo e os trechos de materiais grandes vão junto da pergunta (decisão #244)", async () => {
  pedidos = [];
  await responderConversa({ ...base, materiais: "MATERIAL-INTEIRO-AIRBNB: locação por temporada", trechosMateriais: "TRECHO-GRANDE-R2V: Ready to Value" }, quem);
  const corpoPedido = pedidos.at(-1)!.corpo.messages;
  const sistema = String(corpoPedido.filter((m: any) => m.role === "system").map((m: any) => m.content).join("\n"));
  const usuario = String(corpoPedido.filter((m: any) => m.role === "user").map((m: any) => m.content).join("\n"));
  assert.match(sistema, /MATERIAL-INTEIRO-AIRBNB/);
  assert.match(sistema, /TEXTO COMPLETO que a empresa enviou/);
  assert.match(sistema, /quando o resumo da ficha e um material divergirem, vale o material/);
  assert.doesNotMatch(sistema, /TRECHO-GRANDE-R2V/, "o trecho muda a cada pergunta: não entra no bloco fixo (cache)");
  assert.match(usuario, /TRECHO-GRANDE-R2V/);
  assert.match(sistema, /Procure a resposta em TODOS esses textos antes de dizer que não sabe/);
});

test("materiais e trechos NUNCA entram no chat do site e, vazios, nada entra", async () => {
  pedidos = [];
  await responderConversa({ ...base, visitanteSite: true, materiais: "MAT-NAO-ENTRA", trechosMateriais: "TRECHO-NAO-ENTRA" }, quem);
  assert.doesNotMatch(conteudo(), /MAT-NAO-ENTRA|TRECHO-NAO-ENTRA/);
  pedidos = [];
  await responderConversa({ ...base, materiais: "  ", trechosMateriais: "" }, quem);
  assert.doesNotMatch(conteudo(), /Materiais da empresa \(TEXTO COMPLETO|Trechos de materiais grandes/);
});

test("conversa de LEAD com produtos: a regra dos produtos vai no bloco fixo e o produto do lead junto da pergunta (decisão #247)", async () => {
  pedidos = [];
  await responderConversa({ ...base, materiais: "=== PRODUTO: VM268 Vila Mariana ===\ntexto", produtos: ["VM268 Vila Mariana", "Jardim Azul"], produtoDoLead: "VM268 Vila Mariana" }, quem);
  const msgs = pedidos.at(-1)!.corpo.messages;
  const sistema = String(msgs.filter((m: any) => m.role === "system").map((m: any) => m.content).join("\n"));
  const usuario = String(msgs.filter((m: any) => m.role === "user").map((m: any) => m.content).join("\n"));
  assert.match(sistema, /Produtos da empresa: VM268 Vila Mariana • Jardim Azul\./);
  assert.match(sistema, /Regra dos produtos: cada bloco "=== PRODUTO: nome ===" dos materiais é SÓ sobre aquele produto/);
  assert.match(sistema, /PERGUNTE de qual produto ele fala antes de dar preço, prazo ou condição/);
  assert.match(usuario, /Produto deste lead: VM268 Vila Mariana \(da campanha que ele recebeu\)\./);
  assert.doesNotMatch(sistema, /Produto deste lead/, "o produto do lead muda de lead para lead: não vai no bloco fixo (cache)");
});

test("com 1 produto só, a IA já sabe de qual se trata; sem produtos, nada de regra; lead sem vínculo não recebe 'Produto deste lead'", async () => {
  pedidos = [];
  await responderConversa({ ...base, produtos: ["Único"] }, quem);
  assert.match(conteudo(), /A empresa tem 1 produto cadastrado \(Único\)/);
  assert.doesNotMatch(conteudo(), /PERGUNTE de qual produto/);
  pedidos = [];
  await responderConversa({ ...base, produtos: ["A", "B"], produtoDoLead: "" }, quem);
  assert.match(conteudo(), /Regra dos produtos/);
  assert.doesNotMatch(conteudo(), /Produto deste lead/);
  pedidos = [];
  await responderConversa({ ...base }, quem);
  assert.doesNotMatch(conteudo(), /Regra dos produtos|Produtos da empresa:/);
});

test("produtos e produto do lead NUNCA entram no chat do site", async () => {
  pedidos = [];
  await responderConversa({ ...base, visitanteSite: true, produtos: ["PROD-NAO-ENTRA", "Outro"], produtoDoLead: "PROD-NAO-ENTRA" }, quem);
  assert.doesNotMatch(conteudo(), /PROD-NAO-ENTRA|Regra dos produtos/);
});

test("campanha E anúncio com produtos diferentes: a IA recebe os dois e a ordem de PERGUNTAR qual (decisão #248)", async () => {
  pedidos = [];
  await responderConversa({ ...base, produtos: ["VM268 Vila Mariana", "Jardim Azul"], produtoDoLead: "Jardim Azul", produtoDoAnuncio: "VM268 Vila Mariana" }, quem);
  const c = conteudo();
  assert.match(c, /Este lead tem DOIS produtos de interesse: Jardim Azul \(da campanha que ele recebeu\) e VM268 Vila Mariana \(do anúncio que ele preencheu\)\. PERGUNTE a ele sobre qual dos dois/);
  assert.doesNotMatch(c, /Produto deste lead:/);
});

test("mesmo produto na campanha e no anúncio, ou só um deles: sem pergunta dupla", async () => {
  pedidos = [];
  await responderConversa({ ...base, produtos: ["A", "B"], produtoDoLead: "A", produtoDoAnuncio: "A" }, quem);
  assert.match(conteudo(), /Produto deste lead: A \(da campanha e do anúncio\)/);
  assert.doesNotMatch(conteudo(), /DOIS produtos/);
  pedidos = [];
  await responderConversa({ ...base, produtos: ["A", "B"], produtoDoAnuncio: "B" }, quem);
  assert.match(conteudo(), /Produto deste lead: B \(do anúncio que ele preencheu\)/);
});

test("anúncio com nome de produto que não casou: a IA recebe o que o lead escreveu e a ordem de ligar ou perguntar", async () => {
  pedidos = [];
  await responderConversa({ ...base, produtos: ["A", "B"], produtoInformado: "Lançamento X" }, quem);
  assert.match(conteudo(), /No formulário do anúncio o lead escreveu o produto "Lançamento X", que não bate com nenhum produto cadastrado/);
  assert.match(conteudo(), /PERGUNTE de qual produto ele fala/);
  pedidos = [];
  await responderConversa({ ...base, produtos: ["A", "B"], produtoDoAnuncio: "A", produtoInformado: "Lançamento X" }, quem);
  assert.doesNotMatch(conteudo(), /não bate com nenhum produto/, "se o anúncio já ligou a um produto, não mostra o texto não casado");
});

test("produto do anúncio NUNCA entra no chat do site", async () => {
  pedidos = [];
  await responderConversa({ ...base, visitanteSite: true, produtos: ["X", "Y"], produtoDoAnuncio: "ANUNCIO-NAO-ENTRA", produtoInformado: "INFORMADO-NAO-ENTRA" }, quem);
  assert.doesNotMatch(conteudo(), /ANUNCIO-NAO-ENTRA|INFORMADO-NAO-ENTRA/);
});

test("o nome do atendente vem do Script de atendimento, nunca de outro campo (decisão #249)", async () => {
  pedidos = [];
  await responderConversa({ ...base, ficha: "Empresa: Jackson\nAtendente: Camila", comoQualificar: "Quem atende é a Camila.", scriptAtendimento: "Você é a Bia, consultora da Jackson. Apresente-se como Bia." }, quem);
  const msgs = pedidos.at(-1)!.corpo.messages;
  const sistema = String(msgs.filter((m: any) => m.role === "system").map((m: any) => m.content).join("\n"));
  assert.match(sistema, /QUEM VOCÊ É: se houver um "Script de atendimento", o NOME do atendente \(ou da atendente\), a apresentação e o jeito de atender vêm DELE/);
  assert.match(sistema, /IGNORE esse outro nome e use o do script/);
  assert.match(sistema, /Se a ficha, o "Como qualificar" ou os materiais citarem OUTRO nome de atendente, use SEMPRE o do script/);
  assert.match(sistema, /Para os FATOS \(preço, prazo, condições, dados do produto\) valem a ficha e os materiais/);
  assert.ok(sistema.indexOf("Você é a Bia") > sistema.indexOf("Quem atende é a Camila"), "o script vem DEPOIS dos outros campos (o que vem por último pesa mais)");
});

// ===== Arquivos que a IA pode enviar (decisão #250) =====
const ARQ = [{ id: "ap1", nome: "Book VM268.pdf", tipo: "application/pdf", produto: "VM268", descricao: "Book completo com plantas e valores" }];
const JSON_PADRAO = JSON_OK;

test("arquivos: o bloco entra só em LEADS, com a regra de nunca oferecer nas primeiras mensagens, e o script continua por último (#249)", async () => {
  pedidos = [];
  await responderConversa({ ...base, arquivosParaEnviar: ARQ, scriptAtendimento: "SCRIPT-FINAL-ZZZ" }, quem);
  const c = conteudo();
  assert.match(c, /Arquivos que você pode enviar ao lead/);
  assert.match(c, /id "ap1" \| produto: VM268 \| Book VM268\.pdf/);
  assert.match(c, /Book completo com plantas e valores/);
  assert.match(c, /NUNCA nas primeiras mensagens/);
  assert.match(c, /ACEITAR sua oferta ou PEDIR/);
  assert.ok(c.indexOf("SCRIPT-FINAL-ZZZ") > c.indexOf("Arquivos que você pode enviar"), "o script vem depois do bloco de arquivos");
  assert.match(JSON.stringify(pedidos[0]!.corpo), /enviarArquivo/, "o esquema pede os campos novos");
});

test("arquivos: nunca entram no chat do site e, sem lista, o bloco e o esquema novo não existem", async () => {
  pedidos = [];
  await responderConversa({ ...base, visitanteSite: true, arquivosParaEnviar: ARQ }, quem);
  assert.doesNotMatch(conteudo(), /Arquivos que você pode enviar|Book VM268/);
  pedidos = [];
  await responderConversa({ ...base }, quem);
  assert.doesNotMatch(conteudo(), /Arquivos que você pode enviar/);
  assert.doesNotMatch(JSON.stringify(pedidos[0]!.corpo), /enviarArquivo/);
});

test("arquivos: lê enviarArquivo/pedidoDoLead; ausentes = nenhum; id fora da lista é descartado", async () => {
  const { lerJsonConversa } = await import("../src/conversa");
  assert.equal(lerJsonConversa('{"resposta":"Oi"}')?.enviarArquivo, null);
  assert.equal(lerJsonConversa('{"resposta":"Oi"}')?.pedidoDoLead, false);
  const r = lerJsonConversa('{"resposta":"Segue","enviarArquivo":"ap1","pedidoDoLead":true}');
  assert.equal(r?.enviarArquivo, "ap1");
  assert.equal(r?.pedidoDoLead, true);
  try {
    JSON_OK = JSON.stringify({ resposta: "Segue o book", temperatura: "QUENTE", status: "QUALIFICADO", naoSei: false, motivo: "", enviarArquivo: "ap1", pedidoDoLead: true });
    assert.equal((await responderConversa({ ...base, arquivosParaEnviar: ARQ }, quem)).enviarArquivo, "ap1");
    JSON_OK = JSON.stringify({ resposta: "Segue", temperatura: "QUENTE", status: "QUALIFICADO", naoSei: false, motivo: "", enviarArquivo: "inventado", pedidoDoLead: true });
    assert.equal((await responderConversa({ ...base, arquivosParaEnviar: ARQ }, quem)).enviarArquivo, null, "id desconhecido é descartado");
    assert.equal((await responderConversa({ ...base }, quem)).enviarArquivo, null, "sem lista nunca há envio");
  } finally {
    JSON_OK = JSON_PADRAO;
  }
});

test("nome do lead (#254): a linha de fato do sistema entra; sem nome e sem aviso, nada entra", async () => {
  pedidos = [];
  await responderConversa({ ...base, nomeLead: "Maria", avisoNome: "Você ainda NÃO usou o nome do lead hoje: pode usar o nome dele uma vez nesta resposta." }, quem);
  assert.match(conteudo(), /Nome do lead: Maria/); assert.match(conteudo(), /ainda NÃO usou o nome do lead hoje/);
  pedidos = [];
  await responderConversa({ ...base, nomeLead: "", avisoNome: "Você JÁ usou o nome do lead hoje: não use o nome dele de novo hoje." }, quem);
  assert.doesNotMatch(conteudo(), /Nome do lead:/); assert.match(conteudo(), /JÁ usou o nome do lead hoje/);
});
