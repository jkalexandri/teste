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

/** Quantas linhas por vez: testa, libera os leads com WhatsApp e só então segue para o próximo grupo */
const LOTE_IMPORTACAO = 100;

export class ImportadorLeads {
  private rodando = new Set<string>();
  private laco: ReturnType<typeof setInterval> | null = null;

  constructor(private log: Logger, private verificador: Pick<VerificadorWhatsapp, "verificar" | "temFolga" | "sessoesDoDono">, private opcoes: { agora?: () => Date } = {}) {}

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

  /**
   * Processa em lotes: testa o WhatsApp de cada lote e já LIBERA os leads com WhatsApp (não espera a lista inteira).
   * `linhas` guarda só o que falta testar; os contadores (liberados, descartados, resultado) vão sendo somados.
   * Teto diário: o que já foi testado fica liberado e o resto continua no dia seguinte, sozinho.
   * Sem conexão com o WhatsApp: pausa e espera o usuário confirmar (OK) na tela.
   */
  private async processarAgora(id: string) {
    const job = await prisma.importacaoLeads.findUnique({ where: { id } });
    if (!job || job.status !== StatusImportacao.VERIFICANDO) return;
    // Pausada por falta de conexão: continua sozinha assim que o dono tiver um WhatsApp conectado (sem precisar importar de novo)
    if (job.pausada) {
      if (!(await this.verificador.sessoesDoDono(job.donoId)).length) return;
      await prisma.importacaoLeads.update({ where: { id }, data: { pausada: false, aviso: null } });
      job.pausada = false; job.aviso = null;
    }
    const agoraJob = this.opcoes.agora?.() ?? new Date();
    // Esperando o próximo dia (teto diário de testes): só volta quando chegar a hora, OU quando houver outro WhatsApp conectado com teste sobrando.
    // Pedidos antigos (feitos antes da liberação aos poucos, sem `resultado`) passam uma vez por aqui: o que já foi testado (cache) é liberado sem gastar o teto.
    if (job.aguardaAte && job.aguardaAte.getTime() > agoraJob.getTime() && job.resultado !== null && !(await this.verificador.temFolga(job.donoId))) return;
    // Uma importação por vez por dono (Módulo 5, A3): a mais antiga ainda em andamento (ou esperando o dia) vai primeiro; as outras esperam
    const naFrente = await prisma.importacaoLeads.count({ where: { donoId: job.donoId, status: StatusImportacao.VERIFICANDO, criadoEm: { lt: job.criadoEm } } });
    if (naFrente > 0) {
      await prisma.importacaoLeads.update({ where: { id }, data: { aviso: "Na fila: o WhatsApp está testando outra importação sua. Esta começa quando ela terminar." } });
      return;
    }
    if (job.aguardaAte || job.aviso) await prisma.importacaoLeads.update({ where: { id }, data: { aguardaAte: null, aviso: null } });
    // Quem pediu (para as regras de permissão do cadastro)
    const u = await prisma.usuario.findUnique({ where: { id: job.atorId }, include: { empresa: true } });
    if (!u) { await prisma.importacaoLeads.update({ where: { id }, data: { status: StatusImportacao.ERRO, erro: "Usuário não encontrado.", concluidoEm: new Date(), linhas: [] } }); return; }
    const ator: Ator = { id: u.id, cargo: u.cargo as Cargo, empresaId: u.empresaId, empresa: u.empresa ? { modulo: u.empresa.modulo } : null };
    const origem = ({ um: "UM", colados: "COLADOS", arquivo: "PLANILHA", contatos: "CONTATOS" } as Record<string, string>)[job.origem] ?? undefined;

    // Rede de segurança: se o pacote da lista foi apagado (pedidos feitos antes de o sistema bloquear isso), cria outro para não perder a importação
    if (job.pacoteId && !(await prisma.pacoteLeads.findUnique({ where: { id: job.pacoteId }, select: { id: true } }))) {
      const dono = await prisma.usuario.findUnique({ where: { id: job.donoId }, select: { id: true, empresaId: true } });
      const dia = (this.opcoes.agora?.() ?? new Date()).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
      if (dono) {
        const novo = await prisma.pacoteLeads.create({ data: { nome: `Importação de ${dia}`, usuarioId: dono.id, empresaId: dono.empresaId } });
        await prisma.importacaoLeads.update({ where: { id }, data: { pacoteId: novo.id } });
        job.pacoteId = novo.id;
        this.log.warn({ id }, "pacote da importação não existe mais: criado um pacote novo");
      }
    }
    let pendentes = (Array.isArray(job.linhas) ? job.linhas : []) as unknown as LinhaLead[];
    // Somas do que já foi feito (a importação pode ter sido retomada depois de dias)
    const acc = (job.resultado ?? {}) as Partial<ResultadoImportacao>;
    const res: ResultadoImportacao = {
      salvos: acc.salvos ?? 0, semWhatsapp: acc.semWhatsapp ?? 0, jaEram: acc.jaEram ?? 0, repetidosNaLista: acc.repetidosNaLista ?? 0, deOutroUsuario: acc.deOutroUsuario ?? 0,
      acimaDoLimite: acc.acimaDoLimite ?? 0, limite: acc.limite ?? null, idsNovos: acc.idsNovos ?? [], listaSemWhatsapp: acc.listaSemWhatsapp ?? [],
    };
    const gravar = async (extra: Record<string, unknown> = {}) => {
      const descartados = job.invalidos + res.semWhatsapp + res.jaEram + res.repetidosNaLista + res.deOutroUsuario + res.acimaDoLimite;
      await prisma.importacaoLeads.update({ where: { id }, data: { linhas: pendentes as unknown as object, resultado: res as unknown as object, liberados: res.salvos, descartados, verificados: Math.min(job.total - pendentes.length, job.total), ...extra } });
    };

    let teto: ErroLimiteDiario | null = null;
    const fila = [...pendentes];
    for (let ini = 0; ini < fila.length; ini += LOTE_IMPORTACAO) {
      const lote = fila.slice(ini, ini + LOTE_IMPORTACAO);
      const feitosAntes = job.total - pendentes.length;
      const tem = new Map<string, boolean>();
      try {
        const r = await this.verificador.verificar(job.donoId, [...new Set(lote.map((l) => l.telefone))], async (feitos) => { await prisma.importacaoLeads.update({ where: { id }, data: { verificados: Math.min(feitosAntes + feitos, job.total) } }); }, { limiteDiario: true });
        for (const [t, v] of r) tem.set(t, v);
      } catch (e) {
        // Teto do dia: segue pelos próximos grupos só para liberar os que já estão em cache (sem gastar teste novo)
        if (e instanceof ErroLimiteDiario) { teto = e; for (const [t, v] of e.parcial) tem.set(t, v); }
        else if (e instanceof ErroSemWhatsapp) {
          // Sem conexão: não perde nada; pausa e espera o usuário confirmar na tela
          await gravar({ pausada: true, aviso: `${e.message} Reconecte o WhatsApp (menu WhatsApp) e confirme na tela para continuar.` });
          this.log.info({ id }, "importação pausada: sem conexão com o WhatsApp");
          return;
        } else {
          this.log.warn({ e, id }, "falha ao testar os números");
          await gravar({ aguardaAte: new Date((this.opcoes.agora?.() ?? new Date()).getTime() + 5 * 60_000), aviso: "Não foi possível testar os números agora. A importação tenta de novo em alguns minutos." });
          return;
        }
      }
      // Libera já o que foi testado neste lote (no teto do dia, só as linhas que chegaram a ser testadas)
      const testadas = lote.filter((l) => tem.has(l.telefone));
      const com = testadas.filter((l) => tem.get(l.telefone));
      const sem = testadas.filter((l) => !tem.get(l.telefone));
      if (com.length) {
        const r = await adicionarLeads(ator, job.donoId, com, { whatsappVerificadoEm: this.opcoes.agora?.() ?? new Date(), origem, pacoteId: job.pacoteId });
        if ("erro" in r) { await prisma.importacaoLeads.update({ where: { id }, data: { status: StatusImportacao.ERRO, erro: r.erro, concluidoEm: new Date(), linhas: [] } }); return; }
        res.salvos += r.salvos; res.jaEram += r.jaEram; res.repetidosNaLista += r.repetidosNaLista; res.deOutroUsuario += r.deOutroUsuario; res.acimaDoLimite += r.acimaDoLimite;
        res.limite = r.limite ?? res.limite; res.idsNovos.push(...r.idsNovos);
      }
      res.semWhatsapp += sem.length;
      res.listaSemWhatsapp = [...res.listaSemWhatsapp, ...sem].slice(0, 5000);
      const testou = new Set(testadas);
      pendentes = pendentes.filter((l) => !testou.has(l));
      await gravar();
    }
    if (teto) {
      // Teto do dia: o que já foi testado está liberado; o resto continua sozinho no dia seguinte (ou já, se outro WhatsApp for conectado), sem repetir esses
      const dia = teto.retomaEm.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
      await gravar({ aguardaAte: teto.retomaEm, aviso: `Limite de testes de WhatsApp do dia atingido (o WhatsApp só testa uma quantidade por dia, para não ser bloqueado). Faltam ${pendentes.length.toLocaleString("pt-BR")} números: a importação continua sozinha a partir de ${dia}, ou já se você conectar outro WhatsApp. Os leads já testados estão liberados.` });
      this.log.info({ id, restantes: pendentes.length }, "importação aguarda o próximo dia (teto diário)");
      return;
    }

    const agora = this.opcoes.agora?.() ?? new Date();
    await gravar({ status: StatusImportacao.CONCLUIDA, verificados: job.total, concluidoEm: agora, aviso: null, aguardaAte: null });
    this.log.info({ id, salvos: res.salvos, semWhatsapp: res.semWhatsapp }, "importação de leads concluída");
  }
}
