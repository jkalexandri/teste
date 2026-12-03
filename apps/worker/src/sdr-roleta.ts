// Roleta SDR (decisão #265 — Etapa 4C do SDR).
// Quando a IA marca um lead como INTERESSADO, ele entra na fila (`aguardandoRoleta`) e é entregue a UM membro da equipe,
// em rodadas com sorteio: cada lead vai para um participante ELEGÍVEL que ainda não recebeu NESTA rodada; quem recebe vai para o final da fila.
// Elegível = participa da Roleta SDR, tem a permissão "sdr", está logado (usou o sistema nos últimos 2 min) e a conta tem acesso.
// Quem está fora mantém a vez. Sem ninguém participando (ou conta sem equipe) o lead fica com o dono. Participantes marcados, mas
// nenhum disponível: o lead espera e, passadas 2 h, vira "sem atendimento" com um aviso ao Admin (o lead continua na fila).
import type { Logger } from "pino";
import { prisma, Cargo } from "@filapro/db";
import { motivoContaSemAcesso } from "./conta-acesso.js";

export const ONLINE_ROLETA_SDR_MS = 2 * 60_000;
export const SEM_ATENDIMENTO_SDR_MS = 2 * 60 * 60_000;
const INTERVALO_MS = 20_000;

type Opcoes = {
  /** Aviso ao responsável (sistema/WhatsApp pessoal) — lead interessado entregue. */
  avisarResponsavel: (usuarioId: string, texto: string) => Promise<unknown>;
  /** Aviso ao dono quando o lead fica com ele (sem equipe participando). */
  avisarDono: (usuarioId: string, texto: string) => Promise<unknown>;
  /** Aviso imediato aos Admins da Empresa (lead sem atendimento). */
  avisarAdmins: (empresaId: string, texto: string) => Promise<unknown>;
  agora?: () => Date;
  sorteio?: () => number;
};

export class RoletaSdr {
  private laco: ReturnType<typeof setInterval> | null = null;
  private rodando = false;

  constructor(private log: Logger, private opcoes: Opcoes) {}

  private agora() { return this.opcoes.agora?.() ?? new Date(); }
  private sorteio() { return this.opcoes.sorteio?.() ?? Math.random(); }

  iniciar() { this.laco = setInterval(() => void this.processar().catch((e) => this.log.error({ e }, "falha na roleta do SDR")), INTERVALO_MS); }
  parar() { if (this.laco) clearInterval(this.laco); this.laco = null; }

  /** Participantes marcados da empresa (com a permissão "sdr"). */
  private async participantes(empresaId: string) {
    return prisma.usuario.findMany({ where: { empresaId, cargo: Cargo.USUARIO, naRoletaSdr: true, status: "ATIVO", permissoes: { has: "sdr" } }, include: { empresa: true } });
  }

  /** Escolhe o responsável da vez (ou null se ninguém está elegível agora). Grava a rodada e o horário de quem recebeu. */
  async escolher(empresaId: string): Promise<string | null> {
    const agora = this.agora();
    const empresa = await prisma.empresa.findUnique({ where: { id: empresaId } });
    if (!empresa) return null;
    const participantes = await this.participantes(empresaId);
    if (!participantes.length) return null;
    // Todos já receberam nesta rodada: começa a seguinte
    let rodada = empresa.roletaSdrRodada;
    if (participantes.every((p) => p.roletaSdrRodada >= rodada)) {
      rodada += 1;
      await prisma.empresa.update({ where: { id: empresaId }, data: { roletaSdrRodada: rodada } });
    }
    const elegiveis = participantes.filter((p) => !!p.vistoEm && agora.getTime() - p.vistoEm.getTime() <= ONLINE_ROLETA_SDR_MS && !motivoContaSemAcesso(p, agora));
    if (!elegiveis.length) return null;
    const daVez = elegiveis.filter((p) => p.roletaSdrRodada < rodada);
    if (daVez.length) {
      const escolhido = daVez[Math.min(daVez.length - 1, Math.floor(this.sorteio() * daVez.length))]!;
      await prisma.usuario.update({ where: { id: escolhido.id }, data: { roletaSdrRodada: rodada, roletaSdrRecebeuEm: agora } });
      return escolhido.id;
    }
    // Só sobraram, na rodada, pessoas fora: entre os presentes vai o que recebeu há mais tempo; quem está fora mantém a vez
    const maisAntigo = [...elegiveis].sort((a, b) => (a.roletaSdrRecebeuEm?.getTime() ?? 0) - (b.roletaSdrRecebeuEm?.getTime() ?? 0))[0]!;
    await prisma.usuario.update({ where: { id: maisAntigo.id }, data: { roletaSdrRecebeuEm: agora } });
    return maisAntigo.id;
  }

  /** Entrega os leads interessados da fila (do mais antigo para o mais novo). */
  async processar() {
    if (this.rodando) return;
    this.rodando = true;
    try {
      const agora = this.agora();
      const fila = await prisma.sdrLead.findMany({ where: { aguardandoRoleta: true }, orderBy: { interessadoEm: "asc" }, take: 200 });
      const semElegivel = new Set<string>();
      for (const l of fila) {
        const quem = l.nome || l.telefone;
        const temParticipantes = (await this.participantes(l.empresaId)).length > 0;
        if (!temParticipantes) {
          // Sem equipe participando: o lead fica com o dono, que é avisado
          const r = await prisma.sdrLead.updateMany({ where: { id: l.id, aguardandoRoleta: true }, data: { aguardandoRoleta: false, distribuidoEm: agora } });
          if (r.count) await this.opcoes.avisarDono(l.usuarioId, `🔥 SDR: o lead ${quem} demonstrou interesse. Ele ficou com você (a Roleta SDR não tem participantes). Abra o SDR para atender.`).catch((e) => this.log.warn({ e }, "aviso ao dono não enviado"));
          continue;
        }
        const escolhido = semElegivel.has(l.empresaId) ? null : await this.escolher(l.empresaId);
        if (escolhido) {
          const r = await prisma.sdrLead.updateMany({ where: { id: l.id, aguardandoRoleta: true }, data: { usuarioId: escolhido, aguardandoRoleta: false, distribuidoEm: agora, semAtendimentoEm: null } });
          if (r.count) {
            this.log.info({ lead: l.id, para: escolhido }, "lead do SDR distribuído pela roleta");
            await this.opcoes.avisarResponsavel(escolhido, `🔥 SDR: o lead ${quem} demonstrou interesse e foi entregue a você. Abra o SDR para atender.`).catch((e) => this.log.warn({ e }, "aviso ao responsável não enviado"));
          }
          continue;
        }
        semElegivel.add(l.empresaId);
        if (!l.semAtendimentoEm && l.interessadoEm && agora.getTime() - l.interessadoEm.getTime() >= SEM_ATENDIMENTO_SDR_MS) {
          const marcou = await prisma.sdrLead.updateMany({ where: { id: l.id, semAtendimentoEm: null }, data: { semAtendimentoEm: agora } });
          if (marcou.count) await this.opcoes.avisarAdmins(l.empresaId, `⚠️ FilaPro Leads (SDR): o lead ${quem} está interessado há mais de 2 horas na fila da Roleta SDR sem atendimento: nenhum participante está logado. Ele será entregue assim que alguém ficar disponível.`).catch((e) => this.log.warn({ e }, "aviso de lead sem atendimento não enviado"));
        }
      }
    } finally {
      this.rodando = false;
    }
  }
}
