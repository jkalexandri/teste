// API HTTP do serviço 24/7. Só o site (Vercel) chama, com o WORKER_TOKEN.
// O estado das sessões (QR, conectado...) fica no banco; as telas leem de lá.
import { timingSafeEqual } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { simularSdr, type PedidoSimulacao } from "./sdr-simulador.ts";
import Fastify, { type FastifyBaseLogger } from "fastify";
import type { Logger } from "pino";

/** Fila do número da plataforma (decisão #143): o que a API usa dela. */
export type FilaDaPlataforma = {
  enfileirar(para: string, texto: string, prioridade?: "ALTA" | "NORMAL"): Promise<{ ok: boolean; mensagem: string; id?: string }>;
  aguardar(id: string, ateMs?: number): Promise<{ ok: boolean; mensagem: string }>;
};

/** O que a API precisa do gerenciador (permite testar com um falso). */
export type Sessoes = {
  conectar(id: string, usuarioId?: string): Promise<{ ok: boolean; mensagem: string }>;
  desconectar(id: string): Promise<void>;
  enviarTexto(id: string, para: string, texto: string): Promise<{ ok: boolean; mensagem: string }>;
};

/** Id aceito: id do usuário (cuid) ou "plataforma". */
const ID_VALIDO = /^[a-zA-Z0-9_-]{1,64}$/;

function tokenConfere(recebido: string | undefined, esperado: string) {
  const a = Buffer.from(recebido ?? "");
  const b = Buffer.from(`Bearer ${esperado}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Maior arquivo aceito pelo worker. Fica acima do maior limite da tela (PDF de treinamento = 20 MB, decisão #280);
 *  o limite POR TIPO (imagem 5 MB, vídeo 16 MB, PDF 20 MB) é conferido no site antes de enviar. */
export const MAX_ARQUIVO = 22 * 1024 * 1024;

/** Empresa | IA (etapa 9b): o que a API precisa do processamento de materiais. */
export type Aprender = { processar(materialId: string): Promise<void>; agendarFicha(fichaId: string, esperaMs?: number): void };

/** Conversas IA (etapa 10): mensagem escrita pelo usuário na tela. */
export type Atender = {
  enviarManual(leadId: string, usuarioId: string, texto: string, arquivoId?: string | null, opcoes?: { gravado?: boolean; audioSeg?: number }): Promise<{ ok: boolean; mensagem: string }>;
  atenderAnuncio(id: string): Promise<void>;
  /** Teste da tela Empresa | IA (decisão #244) */
  testar(usuarioId: string, pergunta: string, produtoId?: string | null, produtoAnuncioId?: string | null): Promise<unknown>;
};

export function criarApi(sessoes: Sessoes, token: string, logger: Logger, pastaArquivos = "./arquivos", aprender?: Aprender, atender?: Atender, interessados?: { agendar(id: string): void; testar(superAdminId: string, pergunta: string): Promise<unknown> }, filaPlataforma?: FilaDaPlataforma, suporteIA?: { agendar(usuarioId: string): void; testar(superAdminId: string, pergunta: string): Promise<unknown> }, vigiaIA?: { verificar(): Promise<unknown> }, encerradorSuporte?: { verificar(): Promise<number> }, roleta?: { processar(): Promise<void> }, importador?: { processar(id: string): Promise<void> }) {
  const app = Fastify({ loggerInstance: logger as FastifyBaseLogger, bodyLimit: 64 * 1024 });
  // Anexos chegam como bytes puros (application/octet-stream)
  app.addContentTypeParser("application/octet-stream", { parseAs: "buffer", bodyLimit: MAX_ARQUIVO }, (_req, corpo, feito) => feito(null, corpo));

  // Verificação de saúde (sem token) — usada para saber se o serviço está no ar.
  // Também diz se o motor de envios está ligado (pílula "Fila Ativa" do login — decisão #109); não expõe dados
  app.get("/saude", async () => ({ ok: true, disparos: process.env.DISPAROS !== "desligado" }));

  // Todas as outras rotas exigem o token
  app.addHook("onRequest", async (req, res) => {
    if (req.url === "/saude") return;
    if (!tokenConfere(req.headers.authorization, token)) return res.code(401).send({ ok: false, mensagem: "Não autorizado." });
  });

  app.addHook("preHandler", async (req, res) => {
    const id = (req.params as { id?: string } | undefined)?.id;
    if (id !== undefined && !ID_VALIDO.test(id)) return res.code(400).send({ ok: false, mensagem: "Sessão inválida." });
  });

  app.post<{ Params: { id: string }; Body: { usuarioId?: string } | null }>("/sessoes/:id/conectar", async (req, res) => {
    const r = await sessoes.conectar(req.params.id, req.body?.usuarioId);
    return res.code(r.ok ? 200 : 429).send(r); // 429: pediu de novo cedo demais (decisão #155 — B5)
  });

  app.post<{ Params: { id: string } }>("/sessoes/:id/desconectar", async (req) => {
    await sessoes.desconectar(req.params.id);
    return { ok: true, mensagem: "WhatsApp desconectado." };
  });

  app.post<{ Params: { id: string }; Body: { para?: string; texto?: string; prioridade?: string; aguardar?: boolean } | null }>("/sessoes/:id/enviar", async (req, res) => {
    const para = String(req.body?.para ?? "");
    const texto = String(req.body?.texto ?? "").trim();
    if (!para || !texto) return res.code(400).send({ ok: false, mensagem: "Informe o número e o texto." });
    if (texto.length > 4000) return res.code(400).send({ ok: false, mensagem: "Texto muito longo." });
    // Número da plataforma: tudo passa pela fila (cadência, limite por dia e validade — decisão #143).
    // prioridade "alta" = Super Admin/suporte/segurança; o resto é "normal". "aguardar" devolve o resultado real (botões de teste).
    if (req.params.id === "plataforma" && filaPlataforma) {
      const f = await filaPlataforma.enfileirar(para, texto, req.body?.prioridade === "alta" ? "ALTA" : "NORMAL");
      if (!f.ok || !f.id || !req.body?.aguardar) return res.code(f.ok ? 200 : 409).send(f);
      const r = await filaPlataforma.aguardar(f.id, 12_000); // o site desiste em 15 s
      return res.code(r.ok ? 200 : 409).send(r);
    }
    const r = await sessoes.enviarTexto(req.params.id, para, texto);
    return res.code(r.ok ? 200 : 409).send(r);
  });

  // ===== Anexos das campanhas (decisão #67): guardados na VPS, um arquivo por id =====
  app.put<{ Params: { id: string }; Body: Buffer }>("/arquivos/:id", async (req, res) => {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) return res.code(400).send({ ok: false, mensagem: "Arquivo vazio." });
    await mkdir(pastaArquivos, { recursive: true });
    await writeFile(join(pastaArquivos, req.params.id), req.body);
    return { ok: true, mensagem: "Arquivo guardado." };
  });

  app.get<{ Params: { id: string } }>("/arquivos/:id", async (req, res) => {
    const caminho = join(pastaArquivos, req.params.id);
    const info = await stat(caminho).catch(() => null);
    if (!info) return res.code(404).send({ ok: false, mensagem: "Arquivo não encontrado." });
    res.header("content-length", info.size).type("application/octet-stream");
    return res.send(createReadStream(caminho));
  });

  app.delete<{ Params: { id: string } }>("/arquivos/:id", async (req) => {
    await rm(join(pastaArquivos, req.params.id), { force: true });
    return { ok: true, mensagem: "Arquivo apagado." };
  });

  // ===== Empresa | IA (etapa 9b): leitura de materiais e montagem da ficha, em segundo plano =====
  app.post<{ Params: { id: string } }>("/ia/materiais/:id/processar", async (req, res) => {
    if (!aprender) return res.code(503).send({ ok: false, mensagem: "Aprendizado indisponível." });
    void aprender.processar(req.params.id).catch((e) => logger.error({ e }, "falha ao processar material"));
    return { ok: true, mensagem: "Lendo o material…" };
  });
  app.post<{ Params: { id: string } }>("/ia/fichas/:id/montar", async (req, res) => {
    if (!aprender) return res.code(503).send({ ok: false, mensagem: "Aprendizado indisponível." });
    aprender.agendarFicha(req.params.id, 1_000);
    return { ok: true, mensagem: "Atualizando a ficha…" };
  });

  // ===== Conversas IA (etapa 10): o usuário escreve para o lead =====
  app.post<{ Params: { id: string }; Body: { usuarioId?: string; texto?: string; arquivoId?: string | null; gravado?: boolean; audioSeg?: number } | null }>("/conversas/:id/enviar", async (req, res) => {
    if (!atender) return res.code(503).send({ ok: false, mensagem: "Conversas indisponíveis." });
    const usuarioId = String(req.body?.usuarioId ?? "");
    const texto = String(req.body?.texto ?? "").trim();
    const arquivoId = req.body?.arquivoId ? String(req.body.arquivoId) : null;
    if (!ID_VALIDO.test(usuarioId) || (arquivoId && !ID_VALIDO.test(arquivoId))) return res.code(400).send({ ok: false, mensagem: "Pedido inválido." });
    if (texto.length > 4000) return res.code(400).send({ ok: false, mensagem: "Texto muito longo." });
    const audioSeg = Math.min(3600, Math.max(0, Math.round(Number(req.body?.audioSeg ?? 0)) || 0));
    const r = await atender.enviarManual(req.params.id, usuarioId, texto, arquivoId, { gravado: req.body?.gravado === true, audioSeg });
    return res.code(r.ok ? 200 : 409).send(r);
  });

  // ===== Leads de anúncios (etapa 10b): a IA começa o atendimento =====
  app.post<{ Params: { id: string } }>("/anuncios/:id/atender", async (req, res) => {
    if (!atender) return res.code(503).send({ ok: false, mensagem: "Conversas indisponíveis." });
    void atender.atenderAnuncio(req.params.id).catch((e) => logger.error({ e }, "falha ao atender lead de anúncio"));
    return { ok: true, mensagem: "Atendendo o lead." };
  });

  // ===== Roleta de leads das redes sociais (decisão #198): entrega agora os leads da fila =====
  app.post("/roleta/processar", async (_req, res) => {
    if (!roleta) return res.code(503).send({ ok: false, mensagem: "Roleta indisponível." });
    void roleta.processar().catch((e) => logger.error({ e }, "falha na roleta"));
    return { ok: true, mensagem: "Roleta processando." };
  });

  // ===== Importação de leads com teste de WhatsApp (decisão #213) =====
  app.post<{ Params: { id: string } }>("/importacoes/:id/processar", async (req, res) => {
    if (!importador) return res.code(503).send({ ok: false, mensagem: "Importação indisponível." });
    if (!ID_VALIDO.test(req.params.id)) return res.code(400).send({ ok: false, mensagem: "Pedido inválido." });
    void importador.processar(req.params.id).catch((e) => logger.error({ e }, "falha na importação de leads"));
    return { ok: true, mensagem: "Importando." };
  });

  // ===== Chat para interessados (decisão #104): a IA responde o visitante =====
  app.post<{ Params: { id: string } }>("/interessados/:id/responder", async (req, res) => {
    if (!interessados) return res.code(503).send({ ok: false, mensagem: "Chat indisponível." });
    interessados.agendar(req.params.id);
    return { ok: true, mensagem: "A IA vai responder." };
  });

  // ===== IA no suporte dos clientes (decisão #146): a IA responde quem escreveu pelo botão Suporte =====
  app.post<{ Params: { id: string } }>("/suporte/:id/responder", async (req, res) => {
    if (!suporteIA) return res.code(503).send({ ok: false, mensagem: "Suporte indisponível." });
    suporteIA.agendar(req.params.id);
    return { ok: true, mensagem: "A IA vai responder." };
  });

  // Atendimento por IA (decisão #149): o site avisa que uma chave mudou; confere já (avisa e, ao religar, a IA atende quem esperou)
  app.post("/ia/verificar", async (_req, res) => {
    if (!vigiaIA) return res.code(503).send({ ok: false, mensagem: "Vigia indisponível." });
    await vigiaIA.verificar();
    return { ok: true, mensagem: "Conferido." };
  });

  // Atendimento do suporte encerrado por inatividade (decisão #156): confere já (o relógio do serviço confere a cada minuto; usado nos testes)
  app.post("/suporte/encerrar-inativos", async (_req, res) => {
    if (!encerradorSuporte) return res.code(503).send({ ok: false, mensagem: "Indisponível." });
    return { ok: true, mensagem: "Conferido.", encerrados: await encerradorSuporte.verificar() };
  });

  // Simulador do SDR (decisão #260): uma rodada do motor com o script salvo; não envia WhatsApp nem grava conversa
  app.post<{ Body: Partial<PedidoSimulacao> | null }>("/sdr/simular", async (req, res) => {
    const b: Partial<PedidoSimulacao> = req.body ?? {};
    if (!ID_VALIDO.test(String(b.usuarioId ?? "")) || !ID_VALIDO.test(String(b.scriptId ?? ""))) return res.code(400).send({ ok: false, mensagem: "Pedido inválido." });
    return simularSdr(b as PedidoSimulacao);
  });

  // Teste da tela Empresa | IA (decisão #244): o que a IA do Conversas IA (leads) responderia a esta pergunta, com os materiais usados
  app.post<{ Body: { usuarioId?: string; pergunta?: string; produtoId?: string | null; produtoAnuncioId?: string | null } | null }>("/conversas/testar", async (req, res) => {
    if (!atender) return res.code(503).send({ ok: false, mensagem: "Conversas indisponíveis." });
    const id = String(req.body?.usuarioId ?? "");
    if (!ID_VALIDO.test(id)) return res.code(400).send({ ok: false, mensagem: "Pedido inválido." });
    return atender.testar(id, String(req.body?.pergunta ?? ""), req.body?.produtoId ? String(req.body.produtoId) : null, req.body?.produtoAnuncioId ? String(req.body.produtoAnuncioId) : null);
  });

  // Teste da tela Empresa | IA (decisão #148): o que a IA do suporte responderia a esta pergunta
  app.post<{ Body: { superAdminId?: string; pergunta?: string } | null }>("/suporte/testar", async (req, res) => {
    if (!suporteIA) return res.code(503).send({ ok: false, mensagem: "Suporte indisponível." });
    const id = String(req.body?.superAdminId ?? "");
    if (!ID_VALIDO.test(id)) return res.code(400).send({ ok: false, mensagem: "Pedido inválido." });
    return suporteIA.testar(id, String(req.body?.pergunta ?? ""));
  });

  // Teste do script do Fale conosco (decisão #178): só o Super Admin chama (pelo site); não cria conversa
  app.post<{ Body: { superAdminId?: string; pergunta?: string } | null }>("/interessados/testar", async (req, res) => {
    if (!interessados) return res.code(503).send({ ok: false, mensagem: "Fale conosco indisponível." });
    const id = String(req.body?.superAdminId ?? "");
    if (!ID_VALIDO.test(id)) return res.code(400).send({ ok: false, mensagem: "Pedido inválido." });
    return interessados.testar(id, String(req.body?.pergunta ?? ""));
  });

  // ===== Notificações no celular (decisão #99): teste a partir da tela Avisos =====
  // Notificação no celular avulsa (suporte — decisão #102)
  // `tipo` (opcional) = tipo do painel de Avisos (decisão #439): com ele, o celular sai só se esse aviso está ligado
  // no celular da pessoa; sem ele, continua valendo a chave geral antiga "Receber também no celular".
  app.post<{ Params: { id: string }; Body: { texto?: string; url?: string; tipo?: string } | null }>("/push/:id/enviar", async (req) => {
    const { enviarPush } = await import("./push.js");
    const url = String(req.body?.url ?? "/dashboard");
    const tipo = typeof req.body?.tipo === "string" ? req.body.tipo : "";
    if (tipo) {
      const { canaisDoAviso, TIPOS_AVISO } = await import("@filapro/db/src/avisos-tipos.ts");
      if (!TIPOS_AVISO.some((t) => t.id === tipo)) return { ok: false, mensagem: "Tipo de aviso desconhecido." };
      if (!(await canaisDoAviso(req.params.id, tipo)).celular) return { ok: true, mensagem: "Aviso desligado no celular." };
    }
    const n = await enviarPush(req.params.id, String(req.body?.texto ?? "").slice(0, 300), url.startsWith("/") ? url : "/dashboard", { canalDecidido: !!tipo });
    return { ok: true, mensagem: `${n} aparelho(s)` };
  });
  app.post<{ Params: { id: string } }>("/push/:id/teste", async (req) => {
    const { enviarPush } = await import("./push.js");
    const n = await enviarPush(req.params.id, "✅ Notificação de teste: os avisos do FilaPro Leads chegam neste aparelho.", "/avisos");
    return { ok: n > 0, mensagem: n > 0 ? `Notificação enviada para ${n} aparelho${n > 1 ? "s" : ""}.` : "Nenhum aparelho com notificações ativas." };
  });

  return app;
}
