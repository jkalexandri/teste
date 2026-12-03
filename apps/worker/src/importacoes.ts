// Importação de leads com teste de WhatsApp (decisão #213): o site grava o pedido (ImportacaoLeads) e este serviço testa os números aos poucos,
// salva SÓ os que têm WhatsApp (repetidos, limites e códigos como sempre) e deixa o relatório pronto para a tela.
import type { Logger } from "pino";
import { prisma, Cargo, StatusImportacao } from "@filapro/db";
import { adicionarLeads, type Ator, type LinhaLead } from "@filapro/db/src/leads.ts";
import { ErroSemWhatsapp, type VerificadorWhatsapp } from "./verificador-whatsapp.js";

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
    const pendentes = await prisma.importacaoLeads.findMany({ where: { status: StatusImportacao.VERIFICANDO }, orderBy: { criadoEm: "asc" }, take: 20, select: { id: true } });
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
    const linhas = (Array.isArray(job.linhas) ? job.linhas : []) as unknown as LinhaLead[];
    const tem = new Map<string, boolean>();
    try {
      const r = await this.verificador.verificar(job.donoId, [...new Set(linhas.map((l) => l.telefone))], async (feitos) => { await prisma.importacaoLeads.update({ where: { id }, data: { verificados: Math.min(feitos, job.total) } }); });
      for (const [t, v] of r) tem.set(t, v);
    } catch (e) {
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
    const r = com.length ? await adicionarLeads(ator, job.donoId, com, { whatsappVerificadoEm: agora, origem: ({ um: "UM", colados: "COLADOS", arquivo: "PLANILHA", contatos: "CONTATOS" } as Record<string, string>)[job.origem] ?? undefined }) : { salvos: 0, repetidosNaLista: 0, jaEram: 0, deOutroUsuario: 0, acimaDoLimite: 0, limite: null, idsNovos: [] };
    if ("erro" in r) { await prisma.importacaoLeads.update({ where: { id }, data: { status: StatusImportacao.ERRO, erro: r.erro, concluidoEm: agora, linhas: [] } }); return; }
    const resultado: ResultadoImportacao = { ...r, semWhatsapp: sem.length, listaSemWhatsapp: sem.slice(0, 5000) };
    await prisma.importacaoLeads.update({ where: { id }, data: { status: StatusImportacao.CONCLUIDA, resultado: resultado as unknown as object, verificados: job.total, concluidoEm: agora, linhas: [] } });
    this.log.info({ id, salvos: r.salvos, semWhatsapp: sem.length }, "importação de leads concluída");
  }
}
