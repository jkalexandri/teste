// Importação de leads com teste de WhatsApp (decisão #213): o site grava o pedido (ImportacaoLeads) e este serviço testa os números aos poucos,
// salva SÓ os que têm WhatsApp (repetidos, limites e códigos como sempre) e deixa o relatório pronto para a tela.
import type { Logger } from "pino";
import { prisma, Cargo, StatusImportacao } from "@filapro/db";
import { adicionarLeads, type Ator, type LinhaLead } from "@filapro/db/src/leads.ts";
import { ErroLimiteDiario, ErroSemWhatsapp, type VerificadorWhatsapp } from "./verificador-whatsapp.js";

export type ResultadoImportacao = {
  salvos: number;
  semWhatsapp: number;
  jaEram: number;
  repetidosNaLista: number;
  deOutroUsuario: number;
  acimaDoLimite: number;
  limite: string | null;
  /** Ids dos leads criados (a criação de campanha inclui os novos — decisão #220) */
  idsNovos: string[];
  /** Quem ficou de fora por não ter WhatsApp (para baixar) */
  listaSemWhatsapp: LinhaLead[];
};

export class ImportadorLeads {
  private rodando = new Set<string>();
  private laco: ReturnType<typeof setInterval> | null = null;

  constructor(private log: Logger, private verificador: Pick<VerificadorWhatsapp, "verificar">, private opcoes: { agora?: () => Date } = {}) {}

  /** Retoma pedidos que ficaram no meio (o serviço reiniciou) e pega os que o site avisou. */
  iniciar() {
    const varrer = () => void this.processarPendentes().catch((e) => this.log.error({ e }, "falha ao varrer importações"));
    setTimeout(varrer, 3000);
    this.laco = setInterval(varrer, 30_000);
  }
  parar() { if (this.laco) clearInterval(this.laco); this.laco = null; }

  async processarPendentes() {
    const pendentes = await prisma.importacaoLeads.findMany({ where: { status: StatusImportacao.VERIFICANDO, OR: [{ aguardaAte: null }, { aguardaAte: { lte: this.opcoes.agora?.() ?? new Date() } }] }, orderBy: { criadoEm: "asc" }, take: 20, select: { id: true } });
    for (const p of pendentes) void this.processar(p.id);
  }

  async processar(id: string) {
    if (this.rodando.has(id)) return;
    this.rodando.add(id);
    try { await this.processarAgora(id); }
    catch (e) {
      this.log.error({ e, id }, "falha na importação de leads");
      await prisma.importacaoLeads.updateMany({ where: { id, status: StatusImportacao.VERIFICANDO }, data: { status: StatusImportacao.ERRO, erro: "Não foi possível concluir a importação. Tente de novo.", concluidoEm: new Date(), linhas: [] } });
    } finally { this.rodando.delete(id); }
  }

  private async processarAgora(id: string) {
    const job = await prisma.importacaoLeads.findUnique({ where: { id } });
    if (!job || job.status !== StatusImportacao.VERIFICANDO) return;
    const agoraJob = this.opcoes.agora?.() ?? new Date();
    // Esperando o próximo dia (teto diário de testes): só volta quando chegar a hora
    if (job.aguardaAte && job.aguardaAte.getTime() > agoraJob.getTime()) return;
    // Uma importação por vez por dono (Módulo 5, A3): a mais antiga ainda em andamento (ou esperando o dia) vai primeiro; as outras esperam
    const naFrente = await prisma.importacaoLeads.count({ where: { donoId: job.donoId, status: StatusImportacao.VERIFICANDO, criadoEm: { lt: job.criadoEm } } });
    if (naFrente > 0) {
      await prisma.importacaoLeads.update({ where: { id }, data: { aviso: "Na fila: o WhatsApp está testando outra importação sua. Esta começa quando ela terminar." } });
      return;
    }
    if (job.aguardaAte || job.aviso) await prisma.importacaoLeads.update({ where: { id }, data: { aguardaAte: null, aviso: null } });
    const linhas = (Array.isArray(job.linhas) ? job.linhas : []) as unknown as LinhaLead[];
    const tem = new Map<string, boolean>();
    try {
      const r = await this.verificador.verificar(job.donoId, [...new Set(linhas.map((l) => l.telefone))], async (feitos) => { await prisma.importacaoLeads.update({ where: { id }, data: { verificados: Math.min(feitos, job.total) } }); }, { limiteDiario: true });
      for (const [t, v] of r) tem.set(t, v);
    } catch (e) {
      if (e instanceof ErroLimiteDiario) {
        // Teto do dia: os já testados ficam guardados (cache); a importação continua sozinha no dia seguinte, sem repetir esses
        const dia = e.retomaEm.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
        await prisma.importacaoLeads.update({ where: { id }, data: { aguardaAte: e.retomaEm, aviso: `Limite de testes de WhatsApp do dia atingido (o WhatsApp só testa uma quantidade por dia, para não ser bloqueado). Faltam ${e.restantes.toLocaleString("pt-BR")} números: a importação continua sozinha a partir de ${dia}, e os leads entram quando ela terminar.` } });
        this.log.info({ id, restantes: e.restantes }, "importação aguarda o próximo dia (teto diário)");
        return;
      }
      const msg = e instanceof ErroSemWhatsapp ? `${e.message} Conecte o WhatsApp (menu WhatsApp) e importe de novo.` : "Não foi possível testar os números agora. Tente de novo em instantes.";
      await prisma.importacaoLeads.update({ where: { id }, data: { status: StatusImportacao.ERRO, erro: msg, concluidoEm: new Date(), linhas: [] } });
      return;
    }
    const com = linhas.filter((l) => tem.get(l.telefone));
    const sem = linhas.filter((l) => !tem.get(l.telefone));
    // Quem pediu (para as regras de permissão do cadastro)
    const u = await prisma.usuario.findUnique({ where: { id: job.atorId }, include: { empresa: true } });
    if (!u) { await prisma.importacaoLeads.update({ where: { id }, data: { status: StatusImportacao.ERRO, erro: "Usuário não encontrado.", concluidoEm: new Date(), linhas: [] } }); return; }
    const ator: Ator = { id: u.id, cargo: u.cargo as Cargo, empresaId: u.empresaId, empresa: u.empresa ? { modulo: u.empresa.modulo } : null };
    const agora = this.opcoes.agora?.() ?? new Date();
    const r = com.length ? await adicionarLeads(ator, job.donoId, com, { whatsappVerificadoEm: agora, origem: ({ um: "UM", colados: "COLADOS", arquivo: "PLANILHA", contatos: "CONTATOS" } as Record<string, string>)[job.origem] ?? undefined, pacoteId: job.pacoteId }) : { salvos: 0, repetidosNaLista: 0, jaEram: 0, deOutroUsuario: 0, acimaDoLimite: 0, limite: null, idsNovos: [] };
    if ("erro" in r) { await prisma.importacaoLeads.update({ where: { id }, data: { status: StatusImportacao.ERRO, erro: r.erro, concluidoEm: agora, linhas: [] } }); return; }
    const resultado: ResultadoImportacao = { ...r, semWhatsapp: sem.length, listaSemWhatsapp: sem.slice(0, 5000) };
    await prisma.importacaoLeads.update({ where: { id }, data: { status: StatusImportacao.CONCLUIDA, resultado: resultado as unknown as object, verificados: job.total, concluidoEm: agora, linhas: [] } });
    this.log.info({ id, salvos: r.salvos, semWhatsapp: sem.length }, "importação de leads concluída");
  }
}
