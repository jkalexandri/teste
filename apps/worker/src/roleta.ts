// Roleta de leads das redes sociais (decisão #198 — Etapa 3 das categorias de planos).
// Empresa Business com plano de Redes Sociais: o lead que chega no endereço do Admin da Empresa espera aqui e é entregue a UM participante.
// Regra aprovada (opção A, rodadas): cada lead é sorteado entre os participantes ELEGÍVEIS que ainda não receberam NESTA rodada; quem recebe
// sai do sorteio até todos receberem (vai para o "final da fila"); aí começa outra rodada. Elegível = participa, está online (usou o sistema nos
// últimos 2 min), com o WhatsApp conectado e a conta com acesso. Quem está offline mantém a vez. Sem ninguém elegível o lead espera na fila e,
// passadas 2 h, vira "sem atendimento" e o Admin é avisado (o lead continua na fila e é entregue assim que alguém ficar elegível).
import type { Logger } from "pino";
import { prisma, Cargo, StatusAnuncio } from "@filapro/db";
import { motivoContaSemAcesso } from "./conta-acesso.js";

export const ONLINE_ROLETA_MS = 2 * 60_000;
export const SEM_ATENDIMENTO_MS = 2 * 60 * 60_000;
const INTERVALO_MS = 20_000;

type Opcoes = {
  /** O WhatsApp principal do usuário está conectado agora? */
  conectado: (usuarioId: string) => boolean;
  /** Começa o atendimento da IA no lead já entregue ao participante. */
  atender: (anuncioId: string) => Promise<unknown>;
  /** Aviso imediato aos Admins da Empresa (lead sem atendimento). */
  avisarAdmins: (empresaId: string, texto: string, chave?: string) => Promise<unknown>;
  agora?: () => Date;
  sorteio?: () => number;
};

export class Roleta {
  private laco: ReturnType<typeof setInterval> | null = null;
  private rodando = false;

  constructor(private log: Logger, private opcoes: Opcoes) {}

  private agora() { return this.opcoes.agora?.() ?? new Date(); }
  private sorteio() { return this.opcoes.sorteio?.() ?? Math.random(); }

  iniciar() { this.laco = setInterval(() => void this.processar().catch((e) => this.log.error({ e }, "falha na roleta")), INTERVALO_MS); }
  parar() { if (this.laco) clearInterval(this.laco); this.laco = null; }

  /** Escolhe o participante da vez na empresa (ou null se ninguém está elegível). Grava a rodada e o horário de quem recebeu. */
  async escolher(empresaId: string): Promise<string | null> {
    const agora = this.agora();
    const empresa = await prisma.empresa.findUnique({ where: { id: empresaId } });
    // A Roleta vale para quem tem Redes Sociais ou o SDR (decisão #306: o lead interessado do SDR entra por ela)
    if (!empresa || !(empresa.redesSociais || empresa.sdrAte)) return null;
    const participantes = await prisma.usuario.findMany({ where: { empresaId, cargo: Cargo.USUARIO, naRoleta: true, status: "ATIVO" }, include: { empresa: true } });
    if (!participantes.length) return null;
    // Todos já receberam nesta rodada: começa a seguinte
    let rodada = empresa.roletaRodada;
    if (participantes.every((p) => p.roletaRodada >= rodada)) {
      rodada += 1;
      await prisma.empresa.update({ where: { id: empresaId }, data: { roletaRodada: rodada } });
    }
    const elegiveis = participantes.filter((p) =>
      !!p.vistoEm && agora.getTime() - p.vistoEm.getTime() <= ONLINE_ROLETA_MS && !motivoContaSemAcesso(p, agora) && this.opcoes.conectado(p.id));
    if (!elegiveis.length) return null;
    const daVez = elegiveis.filter((p) => p.roletaRodada < rodada);
    if (daVez.length) {
      const escolhido = daVez[Math.min(daVez.length - 1, Math.floor(this.sorteio() * daVez.length))]!;
      await prisma.usuario.update({ where: { id: escolhido.id }, data: { roletaRodada: rodada, roletaRecebeuEm: agora } });
      return escolhido.id;
    }
    // Só sobraram, na rodada, pessoas que estão fora: entre os presentes (que já receberam) vai o que recebeu há mais tempo; quem está fora mantém a vez
    const maisAntigo = [...elegiveis].sort((a, b) => (a.roletaRecebeuEm?.getTime() ?? 0) - (b.roletaRecebeuEm?.getTime() ?? 0))[0]!;
    await prisma.usuario.update({ where: { id: maisAntigo.id }, data: { roletaRecebeuEm: agora } });
    return maisAntigo.id;
  }

  /** Entrega os leads da fila (do mais antigo para o mais novo) e marca "sem atendimento" quem passou de 2 h esperando. */
  async processar() {
    if (this.rodando) return;
    this.rodando = true;
    try {
      const agora = this.agora();
      const fila = await prisma.leadAnuncio.findMany({ where: { status: StatusAnuncio.AGUARDANDO_ROLETA }, orderBy: { recebidoEm: "asc" }, take: 200 });
      const semElegivel = new Set<string>();
      for (const a of fila) {
        const admin = await prisma.usuario.findUnique({ where: { id: a.usuarioId }, select: { empresaId: true } });
        const empresaId = admin?.empresaId;
        if (!empresaId) continue;
        const escolhido = semElegivel.has(empresaId) ? null : await this.escolher(empresaId);
        if (escolhido) {
          // O lead passa a ser do escolhido; daí em diante é o fluxo normal dos leads de anúncios (a IA atende e qualifica pelo WhatsApp dele)
          const r = await prisma.leadAnuncio.updateMany({ where: { id: a.id, status: StatusAnuncio.AGUARDANDO_ROLETA }, data: { usuarioId: escolhido, status: StatusAnuncio.RECEBIDO, distribuidoParaId: escolhido, distribuidoEm: agora } });
          if (r.count) {
            this.log.info({ anuncio: a.id, para: escolhido }, "lead distribuído pela roleta");
            void this.opcoes.atender(a.id).catch((e) => this.log.error({ e }, "falha ao atender lead da roleta"));
          }
          continue;
        }
        semElegivel.add(empresaId);
        if (!a.semAtendimentoEm && agora.getTime() - a.recebidoEm.getTime() >= SEM_ATENDIMENTO_MS) {
          const marcou = await prisma.leadAnuncio.updateMany({ where: { id: a.id, semAtendimentoEm: null }, data: { semAtendimentoEm: agora } });
          if (marcou.count) {
            const quem = a.nome || a.telefone;
            await this.opcoes.avisarAdmins(empresaId, `⚠️ FilaPro Leads: o lead ${quem} ${a.origem === "sdr" ? "do SDR" : "das redes sociais"} está há mais de 2 horas na fila da roleta sem atendimento: nenhum participante está disponível (logado e com o WhatsApp conectado). Ele será entregue assim que alguém ficar disponível.`, `roleta-2h|${a.id}`)
              .catch((e) => this.log.warn({ e }, "aviso de lead sem atendimento não enviado"));
          }
        }
      }
    } finally {
      this.rodando = false;
    }
  }
}
