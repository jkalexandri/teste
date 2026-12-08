// Central de trabalho do Dashboard (decisão #364): tudo o que o usuário (e o Admin da Empresa, somando a equipe) precisa para
// acompanhar o trabalho: fila de atendimento, números do dia, funil, gráfico de 7 dias, campanhas, números de WhatsApp e SDR.
// Só números reais do banco; nenhuma tabela nova. `usuarioIds` = o próprio usuário, ou os usuários da empresa (Admin).
import "server-only";
import { prisma } from "@filapro/db";
import { inicioDeHoje } from "./metricas";

const DIA = 86_400_000;

export type ItemFila = {
  id: string; nome: string; telefone: string; temperatura: string | null; status: string; iaPausada: boolean; naoLidas: number;
  texto: string; tipo: string; desde: string; usuarioId: string; sessaoId: string | null; /** Campanha do último envio a este lead */ campanha: string | null;
};
export type CampanhaResumo = { id: string; assunto: string; status: string; enviados: number; total: number; motivo: string | null; agendadaPara: string | null };
export type DadosTrabalho = {
  fila: ItemFila[]; filaTotal: number; quentes: number; pausadas: number; naoLidas: number;
  kpis: { respostasHoje: number; respostasOntem: number; leadsHoje: number; leadsOntem: number; qualificados: number; quentes: number; mornos: number; frios: number; enviadosHoje: number; fila: number; bloqueados24h: number; vendas: number };
  funil: { novo: number; emConversa: number; qualificado: number; objecao: number; venda: number; pediuSair: number };
  serie: { dia: string; rotulo: string; enviados: number; respostas: number }[];
  campanhas: CampanhaResumo[];
  numerosCaidos: { id: string; rotulo: string; desde: string | null; reconectando: boolean }[];
  sdr: { emConversa: number; interessados: number; pausadas: number } | null;
};

/** Ordem da fila: quentes primeiro, depois mornos, depois o resto; dentro de cada grupo, quem espera há mais tempo. */
const pesoTemp = (t: string | null) => (t === "QUENTE" ? 0 : t === "MORNO" ? 1 : 2);

export async function dadosTrabalho(usuarioIds: string[], opcoes: { empresaId?: string | null; comSdr: boolean }): Promise<DadosTrabalho> {
  const hoje = inicioDeHoje();
  const ontem = new Date(hoje.getTime() - DIA);
  const seis = new Date(hoje.getTime() - 6 * DIA);
  const ids = usuarioIds.length ? usuarioIds : ["-"];

  const [filaBruta, respSerie, envSerie, leadsHoje, leadsOntem, porStatus, porTemp, campanhas, sessoes, envHoje, bloq, sdr] = await Promise.all([
    // Conversas em que a última mensagem é do lead (ninguém respondeu ainda), dos últimos 30 dias; sem quem pediu para sair nem venda concluída
    prisma.$queryRaw<{ id: string; nome: string; telefone: string; qualificacao: string | null; status: string; iaPausada: boolean; naoLidas: number; usuarioId: string; sessaoId: string | null; texto: string; tipo: string; criadoEm: Date; campanha: string | null }[]>`
      SELECT l.id, l.nome, l.telefone, l.qualificacao, l.status::text AS status, l."iaPausada", l."naoLidas", l."usuarioId", l."sessaoId", m.texto, m.tipo, m."criadoEm", ca.assunto AS campanha
      FROM "Lead" l
      JOIN LATERAL (SELECT texto, tipo, autor, "criadoEm" FROM "Mensagem" WHERE "leadId" = l.id ORDER BY "criadoEm" DESC LIMIT 1) m ON true
      LEFT JOIN LATERAL (SELECT c.assunto FROM "Envio" e JOIN "Campanha" c ON c.id = e."campanhaId" WHERE e."leadId" = l.id AND e.status = 'ENVIADO' ORDER BY e."enviadoEm" DESC LIMIT 1) ca ON true
      WHERE l."usuarioId" = ANY(${ids}::text[]) AND l."ultimaMensagemEm" > now() - interval '30 days'
        AND m.autor = 'LEAD' AND l.status NOT IN ('PEDIU_SAIR', 'VENDA_CONCLUIDA')
      LIMIT 300`,
    prisma.$queryRaw<{ d: string; n: bigint }[]>`
      SELECT to_char((m."criadoEm" AT TIME ZONE 'America/Sao_Paulo')::date, 'YYYY-MM-DD') AS d, count(*) AS n
      FROM "Mensagem" m JOIN "Lead" l ON l.id = m."leadId"
      WHERE l."usuarioId" = ANY(${ids}::text[]) AND m.autor = 'LEAD' AND m."criadoEm" >= ${seis}
      GROUP BY 1`,
    prisma.$queryRaw<{ d: string; n: bigint }[]>`
      SELECT to_char((e."enviadoEm" AT TIME ZONE 'America/Sao_Paulo')::date, 'YYYY-MM-DD') AS d, count(*) AS n
      FROM "Envio" e JOIN "Campanha" c ON c.id = e."campanhaId"
      WHERE c."usuarioId" = ANY(${ids}::text[]) AND e.status = 'ENVIADO' AND e."enviadoEm" >= ${seis}
      GROUP BY 1`,
    prisma.lead.count({ where: { usuarioId: { in: ids }, criadoEm: { gte: hoje } } }),
    prisma.lead.count({ where: { usuarioId: { in: ids }, criadoEm: { gte: ontem, lt: hoje } } }),
    prisma.lead.groupBy({ by: ["status"], where: { usuarioId: { in: ids } }, _count: { _all: true } }),
    prisma.lead.groupBy({ by: ["qualificacao"], where: { usuarioId: { in: ids }, qualificacao: { not: null } }, _count: { _all: true } }),
    prisma.campanha.findMany({ where: { usuarioId: { in: ids }, status: { in: ["EM_ANDAMENTO", "AGENDADA", "PAUSADA"] } }, orderBy: { atualizadoEm: "desc" }, take: 3, select: { id: true, assunto: true, status: true, totalLeads: true, motivo: true, agendadaPara: true } }),
    prisma.whatsappSessao.findMany({ where: { usuarioId: { in: ids }, sdr: false, bloqueada: false, status: { not: "CONECTADO" }, conectadoEm: { not: null } }, select: { id: true, apelido: true, numero: true, quedaEm: true, status: true, usuarioId: true } }),
    prisma.envio.count({ where: { status: "ENVIADO", enviadoEm: { gte: hoje }, campanha: { usuarioId: { in: ids } } } }),
    prisma.envio.count({ where: { status: "PULADO", motivo: "Bloqueio 24h", campanha: { usuarioId: { in: ids } } } }),
    opcoes.comSdr
      ? prisma.sdrLead.groupBy({ by: ["status", "iaPausada"], where: opcoes.empresaId ? { empresaId: opcoes.empresaId, usuarioId: { in: ids } } : { usuarioId: { in: ids } }, _count: { _all: true } })
      : Promise.resolve(null),
  ]);

  // ---- Fila de atendimento ----
  const fila = filaBruta
    .map((r): ItemFila => ({ id: r.id, nome: r.nome, telefone: r.telefone, temperatura: r.qualificacao, status: r.status, iaPausada: r.iaPausada, naoLidas: r.naoLidas, texto: r.texto, tipo: r.tipo, desde: r.criadoEm.toISOString(), usuarioId: r.usuarioId, sessaoId: r.sessaoId, campanha: r.campanha || null }))
    .sort((a, b) => pesoTemp(a.temperatura) - pesoTemp(b.temperatura) || a.desde.localeCompare(b.desde));

  // ---- Gráfico: 7 dias (do mais antigo até hoje) ----
  const chave = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
  const mapa = (l: { d: string; n: bigint }[]) => new Map(l.map((x) => [x.d, Number(x.n)]));
  const mr = mapa(respSerie), me = mapa(envSerie);
  const serie = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(hoje.getTime() - (6 - i) * DIA + 12 * 3_600_000); // meio-dia evita virar o dia por fuso
    const k = chave(d);
    return { dia: k, rotulo: i === 6 ? "Hoje" : new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short" }).format(d).replace(".", ""), enviados: me.get(k) ?? 0, respostas: mr.get(k) ?? 0 };
  });
  const respostasHoje = serie[6]!.respostas, respostasOntem = serie[5]!.respostas;

  // ---- Funil ----
  const st = (s: string) => porStatus.find((x) => x.status === s)?._count._all ?? 0;
  const tp = (t: string) => porTemp.find((x) => x.qualificacao === t)?._count._all ?? 0;

  // ---- Campanhas: enviados de cada uma ----
  const envC = campanhas.length ? await prisma.envio.groupBy({ by: ["campanhaId"], where: { campanhaId: { in: campanhas.map((c) => c.id) }, status: "ENVIADO" }, _count: { _all: true } }) : [];
  const filaEnvios = await prisma.envio.count({ where: { status: "PENDENTE", campanha: { usuarioId: { in: ids }, status: { in: ["EM_ANDAMENTO", "AGENDADA", "PAUSADA"] } } } });

  const sdrTotal = sdr
    ? {
        emConversa: sdr.filter((x) => x.status === "EM_CONVERSA").reduce((t, x) => t + x._count._all, 0),
        interessados: sdr.filter((x) => x.status === "INTERESSADO").reduce((t, x) => t + x._count._all, 0),
        pausadas: sdr.filter((x) => x.iaPausada && ["EM_CONVERSA", "AGUARDANDO"].includes(x.status)).reduce((t, x) => t + x._count._all, 0),
      }
    : null;

  return {
    fila, filaTotal: fila.length, quentes: fila.filter((f) => f.temperatura === "QUENTE").length, pausadas: fila.filter((f) => f.iaPausada).length, naoLidas: fila.filter((f) => f.naoLidas > 0).length,
    kpis: {
      respostasHoje, respostasOntem, leadsHoje, leadsOntem, qualificados: tp("QUENTE") + tp("MORNO") + tp("FRIO"), quentes: tp("QUENTE"), mornos: tp("MORNO"), frios: tp("FRIO"),
      enviadosHoje: envHoje, fila: filaEnvios, bloqueados24h: bloq, vendas: st("VENDA_CONCLUIDA"),
    },
    funil: { novo: st("NOVO"), emConversa: st("EM_CONVERSA"), qualificado: st("QUALIFICADO"), objecao: st("OBJECAO"), venda: st("VENDA_CONCLUIDA"), pediuSair: st("PEDIU_SAIR") },
    serie,
    campanhas: campanhas.map((c) => ({ id: c.id, assunto: c.assunto || "(sem assunto)", status: c.status, enviados: envC.find((e) => e.campanhaId === c.id)?._count._all ?? 0, total: c.totalLeads, motivo: c.motivo, agendadaPara: c.agendadaPara?.toISOString() ?? null })),
    numerosCaidos: sessoes.map((s) => ({ id: s.id, rotulo: s.apelido || (s.numero ? `+${s.numero}` : "WhatsApp"), desde: s.quedaEm?.toISOString() ?? null, reconectando: s.status === "RECONECTANDO" })),
    sdr: sdrTotal,
  };
}
