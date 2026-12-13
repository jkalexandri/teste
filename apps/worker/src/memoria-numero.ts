// Memória do número (decisão #417): histórico resumido por TELEFONE. Alimentada pelo serviço 24/7:
// conexão (idade do número e quem usou), quedas e bloqueios na hora, e os totais de envio recalculados de tempos em tempos.
import type { Logger } from "pino";
import { prisma, Prisma } from "@filapro/db";
import {
  ANTES, addEvento, diasDoNumero, mesDe, podarMeses, saudeDoHistorico, vazioTotais,
  type EventoNumero, type MesesNumero, type UsoNumero,
} from "@filapro/db/src/memoria-numero.ts";

import { limiteDiarioPorSaude } from "@filapro/db/src/saude.ts";


type Linha = { sessao: string; mes: string; env: bigint; fal: bigint; sem: bigint; resp: bigint; sair: bigint };

export class MemoriaNumeros {
  private relogio: NodeJS.Timeout | null = null;
  private primeiraRodada = true;
  constructor(private log: Logger, private agora: () => Date = () => new Date()) {}

  /** Telefone atual (ou o último) de um espaço de WhatsApp. */
  async telefoneDe(sessaoId: string): Promise<string | null> {
    const s = await prisma.whatsappSessao.findUnique({ where: { id: sessaoId }, select: { numero: true, ultimoNumero: true } });
    return s?.numero ?? s?.ultimoNumero ?? null;
  }

  /** Rótulo de quem usa o espaço: SDR, Individual ou Business. */
  private async donoDe(sessaoId: string): Promise<{ u: string; tipo: UsoNumero["tipo"] } | null> {
    const s = await prisma.whatsappSessao.findUnique({ where: { id: sessaoId }, select: { sdr: true, usuarioId: true, usuario: { select: { empresa: { select: { modulo: true } } } } } });
    if (!s?.usuarioId) return null;
    return { u: s.usuarioId, tipo: s.sdr ? "SDR" : s.usuario?.empresa?.modulo === "INDIVIDUAL" ? "Individual" : "Business" };
  }

  /** Lê, altera e grava o registro de um telefone (cria se não existir, com a data dada como primeira conexão). */
  private async alterar(telefone: string, primeira: Date, fn: (m: { meses: MesesNumero; eventos: EventoNumero[]; usos: UsoNumero[]; bloqueioEm: Date | null }) => void, ultimaConexao = false) {
    const atual = await prisma.memoriaNumero.findUnique({ where: { telefone } });
    const m = { meses: (atual?.meses ?? {}) as MesesNumero, eventos: (atual?.eventos ?? []) as EventoNumero[], usos: (atual?.usos ?? []) as UsoNumero[], bloqueioEm: atual?.bloqueioEm ?? null };
    fn(m);
    const dados = { meses: podarMeses(m.meses) as Prisma.InputJsonValue, eventos: m.eventos as unknown as Prisma.InputJsonValue, usos: m.usos as unknown as Prisma.InputJsonValue, bloqueioEm: m.bloqueioEm, ...(ultimaConexao ? { ultimaConexaoEm: this.agora() } : {}) };
    await prisma.memoriaNumero.upsert({ where: { telefone }, create: { telefone, primeiraConexaoEm: primeira, ...dados }, update: dados });
    return atual;
  }

  /**
   * Número conectou: cria ou atualiza a memória e devolve a data da primeira conexão do TELEFONE (o aquecimento não recomeça
   * se o chip já foi usado por outro usuário, SDR ou Business). `primeiraDoEspaco` = data que o espaço já tinha (migra para a memória).
   */
  async registrarConexao(sessaoId: string, telefone: string, primeiraDoEspaco: Date | null): Promise<Date> {
    const agora = this.agora();
    const dono = await this.donoDe(sessaoId);
    let primeira = primeiraDoEspaco ?? agora;
    const antes = await prisma.memoriaNumero.findUnique({ where: { telefone }, select: { primeiraConexaoEm: true } });
    if (antes) primeira = antes.primeiraConexaoEm;
    await this.alterar(telefone, primeira, (m) => {
      if (!antes) m.eventos = addEvento(m.eventos, { em: agora.toISOString(), t: "PRIMEIRA", u: dono?.u });
      if (dono && m.usos[0]?.u !== dono.u) {
        // Mudou de dono (outro usuário, SDR ou Business): vira acontecimento e entra na lista de quem usou
        if (antes) m.eventos = addEvento(m.eventos, { em: agora.toISOString(), t: "TROCA", u: dono.u, x: dono.tipo });
        m.usos = [{ u: dono.u, tipo: dono.tipo, em: agora.toISOString() }, ...m.usos.filter((x) => x.u !== dono.u)].slice(0, 10);
      }
    }, true);
    return primeira;
  }

  /** Queda ou bloqueio: entra no histórico do telefone (e o bloqueio limita o dia a 20 envios por 7 dias). */
  async registrarEvento(sessaoId: string, tipo: "QUEDA" | "BLOQUEIO", codigo: number) {
    const telefone = await this.telefoneDe(sessaoId);
    if (!telefone) return;
    const dono = await this.donoDe(sessaoId);
    const agora = this.agora();
    await this.alterar(telefone, agora, (m) => {
      const mes = (m.meses[mesDe(agora)] ??= {});
      const t = (mes[sessaoId] ??= vazioTotais(dono?.u ?? ""));
      if (tipo === "QUEDA") t.que++; else { t.blo++; m.bloqueioEm = agora; }
      m.eventos = addEvento(m.eventos, { em: agora.toISOString(), t: tipo, c: codigo, u: dono?.u });
    });
  }

  /** Recalcula os totais de envio (FilaPro e SDR) do mês atual e do anterior; na primeira rodada, dos últimos 12 meses. */
  async consolidar(): Promise<number> {
    const agora = this.agora();
    const meses = this.primeiraRodada ? 12 : 1;
    const desde = new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth() - meses, 1));
    const campanhas = await prisma.$queryRaw<Linha[]>`
      SELECT coalesce(e."sessaoId", c."usuarioId") AS sessao, to_char(e."criadoEm", 'YYYY-MM') AS mes,
        count(*) FILTER (WHERE e.status = 'ENVIADO') AS env,
        count(*) FILTER (WHERE e.status = 'FALHOU') AS fal,
        count(*) FILTER (WHERE e.motivo = 'Sem WhatsApp') AS sem,
        count(*) FILTER (WHERE e.status = 'ENVIADO' AND l."ultimaRespostaEm" > e."enviadoEm") AS resp,
        count(*) FILTER (WHERE e.status = 'ENVIADO' AND l.status = 'PEDIU_SAIR' AND l."pediuSairEm" > e."enviadoEm") AS sair
      FROM "Envio" e JOIN "Campanha" c ON c.id = e."campanhaId" LEFT JOIN "Lead" l ON l.id = e."leadId"
      WHERE e."criadoEm" >= ${desde} AND e.status <> 'PENDENTE' GROUP BY 1, 2`;
    const sdr = await prisma.$queryRaw<Linha[]>`
      SELECT l."sessaoId" AS sessao, to_char(f."agendadoPara", 'YYYY-MM') AS mes,
        count(*) FILTER (WHERE f.status = 'ENVIADO') AS env,
        count(*) FILTER (WHERE f.status = 'FALHOU') AS fal,
        count(*) FILTER (WHERE f."motivoFalha" = 'Número sem WhatsApp') AS sem,
        count(*) FILTER (WHERE f.status = 'ENVIADO' AND EXISTS (SELECT 1 FROM "SdrConversa" c WHERE c."sdrLeadId" = f."sdrLeadId" AND c.remetente = 'CLIENTE' AND c."enviadoEm" > f."enviadoEm")) AS resp,
        count(*) FILTER (WHERE f.status = 'ENVIADO' AND l.status = 'SEM_INTERESSE' AND l."resultadoEm" IS NULL) AS sair
      FROM "SdrFilaEnvio" f JOIN "SdrLead" l ON l.id = f."sdrLeadId"
      WHERE f."agendadoPara" >= ${desde} AND l."sessaoId" IS NOT NULL GROUP BY 1, 2`;
    // Soma as duas origens por espaço e mês
    const porSessao = new Map<string, Map<string, { env: number; fal: number; sem: number; resp: number; sair: number }>>();
    for (const r of [...campanhas, ...sdr]) {
      const mm = porSessao.get(r.sessao) ?? new Map();
      const t = mm.get(r.mes) ?? { env: 0, fal: 0, sem: 0, resp: 0, sair: 0 };
      t.env += Number(r.env); t.fal += Number(r.fal); t.sem += Number(r.sem); t.resp += Number(r.resp); t.sair += Number(r.sair);
      mm.set(r.mes, t); porSessao.set(r.sessao, mm);
    }
    const sessoes = await prisma.whatsappSessao.findMany({ where: { id: { in: [...porSessao.keys()] } }, select: { id: true, usuarioId: true, numero: true, ultimoNumero: true, primeiraConexaoEm: true } });
    let gravados = 0;
    for (const s of sessoes) {
      const telefone = s.numero ?? s.ultimoNumero;
      if (!telefone) continue;
      const mm = porSessao.get(s.id)!;
      await this.alterar(telefone, s.primeiraConexaoEm ?? agora, (m) => {
        for (const [mes, t] of mm) {
          const e = ((m.meses[mes] ??= {})[s.id] ??= vazioTotais(s.usuarioId ?? ""));
          Object.assign(e, t);
        }
      }).catch((e) => this.log.warn({ e, telefone }, "não consegui atualizar a memória do número"));
      gravados++;
    }
    this.primeiraRodada = false;
    return gravados;
  }

  /** Recalcula a cada 10 minutos (e uma vez 20 segundos depois de ligar). */
  iniciar() {
    const rodar = () => void this.consolidar().catch((e) => this.log.error({ e }, "falha ao consolidar a memória dos números"));
    setTimeout(rodar, 20_000).unref(); // logo depois de ligar: a nota pelo histórico já vale na primeira publicação
    this.relogio = setInterval(rodar, 10 * 60_000);
    this.relogio.unref();
  }
  parar() { if (this.relogio) clearInterval(this.relogio); this.relogio = null; }
}
export { ANTES };

/**
 * Limite de envios por dia de um número (decisão #417): menor entre o modo da campanha, o aquecimento pela idade do TELEFONE
 * (o chip já aquecido não volta a 20 por dia em outro usuário) e o teto pela saúde do histórico.
 * Sem telefone ou sem memória, vale só o modo + aquecimento do espaço.
 */
export async function limiteDiarioDoNumero(
  telefone: string | null, primeiraDoEspaco: Date | null, porDiaModo: number, aquecimento: (dias: number) => number | null, agora: Date,
): Promise<{ limite: number; nivel: string | null }> {
  const mem = telefone ? await prisma.memoriaNumero.findUnique({ where: { telefone }, select: { primeiraConexaoEm: true, meses: true, eventos: true } }) : null;
  const datas = [primeiraDoEspaco, mem?.primeiraConexaoEm].filter((d): d is Date => !!d);
  const primeira = datas.length ? new Date(Math.min(...datas.map((d) => d.getTime()))) : null; // vale a mais antiga: nunca regride
  const base = Math.min(porDiaModo, aquecimento(diasDoNumero(primeira, agora)) ?? Infinity);
  if (!mem) return { limite: base, nivel: null };
  const s = saudeDoHistorico({ meses: mem.meses as MesesNumero, eventos: mem.eventos as EventoNumero[] }, agora);
  return { limite: limiteDiarioPorSaude(base, s.nivel, s.bloqueios7d), nivel: s.nivel };
}
