// Painel do Dashboard (decisão #364): tudo o que o usuário (e o Admin da Empresa, somando a equipe) precisa para
// acompanhar o trabalho: o que pede ação agora, números do período, funil, gráfico de linhas, campanhas, números de WhatsApp,
// últimas respostas e SDR. Só números reais do banco; nenhuma tabela nova. `usuarioIds` = o próprio usuário, ou os usuários da empresa (Admin).
import "server-only";
import { prisma } from "@filapro/db";
import { inicioDeHoje } from "./metricas";

const DIA = 86_400_000;
export type Periodo = 1 | 7 | 30;
/** Lê o período da URL (?periodo=1|7|30); qualquer outra coisa vale "hoje". */
export const periodoDaUrl = (v?: string): Periodo => (v === "7" ? 7 : v === "30" ? 30 : 1);

export type CampanhaResumo = { id: string; assunto: string; status: string; enviados: number; total: number; motivo: string | null; agendadaPara: string | null };
export type UltimaResposta = { id: string; nome: string; texto: string; tipo: string; temperatura: string | null; status: string; quando: string };
export type DadosTrabalho = {
  periodo: Periodo;
  /** O que pede ação agora */
  pend: { quentes: number; quenteMaisAntigoMin: number | null; iaPausadas: number; naoLidas: number; conversasNaoLidas: number; esperando: number };
  kpis: { respostas: number; respostasAnt: number; leadsNovos: number; leadsNovosAnt: number; qualificados: number; quentes: number; mornos: number; frios: number; enviados: number; fila: number; bloqueados24h: number; vendas: number };
  funil: { novo: number; emConversa: number; qualificado: number; objecao: number; venda: number; pediuSair: number };
  /** Respondeu e foi qualificado / qualificado e comprou, em % (null = sem base) */
  taxas: { qualificacao: number | null; compra: number | null };
  serie: { dia: string; rotulo: string; enviados: number; respostas: number }[];
  taxaResposta: number | null; taxaRespostaAnt: number | null;
  campanhas: CampanhaResumo[];
  numerosCaidos: { id: string; rotulo: string; desde: string | null; reconectando: boolean }[];
  ultimas: UltimaResposta[];
  sdr: { emConversa: number; interessados: number; semResposta: number; pausadas: number; interessadoEsperando: number } | null;
};

export async function dadosTrabalho(usuarioIds: string[], opcoes: { empresaId?: string | null; comSdr: boolean; periodo?: Periodo }): Promise<DadosTrabalho> {
  const periodo = opcoes.periodo ?? 1;
  const hoje = inicioDeHoje();
  const inicio = new Date(hoje.getTime() - (periodo - 1) * DIA);       // começo do período atual
  const inicioAnt = new Date(inicio.getTime() - periodo * DIA);          // período anterior, do mesmo tamanho
  const diasSerie = periodo === 30 ? 30 : 7;
  const inicioSerie = new Date(hoje.getTime() - (diasSerie - 1) * DIA);
  const desde = inicioAnt < inicioSerie ? inicioAnt : inicioSerie;
  const ids = usuarioIds.length ? usuarioIds : ["-"];
  const escopoLead = { usuarioId: { in: ids } };
  const escopoCamp = { campanha: { usuarioId: { in: ids } } };

  const [esperando, respDia, envDia, leadsPeriodo, leadsAnt, porStatus, porTemp, campanhas, sessoes, bloq, pausadas, naoLidasAgg, ultimas, filaEnvios, sdr] = await Promise.all([
    // Conversas em que a última mensagem é do lead (ninguém respondeu ainda), dos últimos 30 dias; sem quem pediu para sair nem venda concluída
    prisma.$queryRaw<{ qualificacao: string | null; criadoEm: Date }[]>`
      SELECT l.qualificacao, m."criadoEm"
      FROM "Lead" l
      JOIN LATERAL (SELECT autor, "criadoEm" FROM "Mensagem" WHERE "leadId" = l.id ORDER BY "criadoEm" DESC LIMIT 1) m ON true
      WHERE l."usuarioId" = ANY(${ids}::text[]) AND l."ultimaMensagemEm" > now() - interval '30 days'
        AND m.autor = 'LEAD' AND l.status NOT IN ('PEDIU_SAIR', 'VENDA_CONCLUIDA')`,
    prisma.$queryRaw<{ d: string; n: bigint }[]>`
      SELECT to_char(((m."criadoEm" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo')::date, 'YYYY-MM-DD') AS d, count(*) AS n
      FROM "Mensagem" m JOIN "Lead" l ON l.id = m."leadId"
      WHERE l."usuarioId" = ANY(${ids}::text[]) AND m.autor = 'LEAD' AND m."criadoEm" >= ${desde}
      GROUP BY 1`,
    prisma.$queryRaw<{ d: string; n: bigint }[]>`
      SELECT to_char(((e."enviadoEm" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo')::date, 'YYYY-MM-DD') AS d, count(*) AS n
      FROM "Envio" e JOIN "Campanha" c ON c.id = e."campanhaId"
      WHERE c."usuarioId" = ANY(${ids}::text[]) AND e.status = 'ENVIADO' AND e."enviadoEm" >= ${desde}
      GROUP BY 1`,
    prisma.lead.count({ where: { ...escopoLead, criadoEm: { gte: inicio } } }),
    prisma.lead.count({ where: { ...escopoLead, criadoEm: { gte: inicioAnt, lt: inicio } } }),
    prisma.lead.groupBy({ by: ["status"], where: escopoLead, _count: { _all: true } }),
    prisma.lead.groupBy({ by: ["qualificacao"], where: { ...escopoLead, qualificacao: { not: null } }, _count: { _all: true } }),
    prisma.campanha.findMany({ where: { usuarioId: { in: ids }, status: { in: ["EM_ANDAMENTO", "AGENDADA", "PAUSADA"] } }, orderBy: { atualizadoEm: "desc" }, take: 3, select: { id: true, assunto: true, status: true, totalLeads: true, motivo: true, agendadaPara: true } }),
    prisma.whatsappSessao.findMany({ where: { usuarioId: { in: ids }, sdr: false, bloqueada: false, status: { not: "CONECTADO" }, conectadoEm: { not: null } }, select: { id: true, apelido: true, numero: true, quedaEm: true, status: true } }),
    prisma.envio.count({ where: { status: "PULADO", motivo: "Bloqueio 24h", ...escopoCamp } }),
    prisma.lead.count({ where: { ...escopoLead, iaPausada: true, status: { notIn: ["PEDIU_SAIR", "VENDA_CONCLUIDA"] } } }),
    prisma.lead.aggregate({ where: { ...escopoLead, naoLidas: { gt: 0 } }, _sum: { naoLidas: true }, _count: { _all: true } }),
    // Últimas respostas: a mensagem mais recente de cada lead que escreveu, as 4 mais novas
    prisma.$queryRaw<{ id: string; nome: string; telefone: string; qualificacao: string | null; status: string; texto: string; tipo: string; criadoEm: Date }[]>`
      SELECT * FROM (
        SELECT DISTINCT ON (l.id) l.id, l.nome, l.telefone, l.qualificacao, l.status::text AS status, m.texto, m.tipo, m."criadoEm"
        FROM "Lead" l JOIN "Mensagem" m ON m."leadId" = l.id
        WHERE l."usuarioId" = ANY(${ids}::text[]) AND m.autor = 'LEAD' AND m."criadoEm" > now() - interval '30 days'
        ORDER BY l.id, m."criadoEm" DESC
      ) x ORDER BY "criadoEm" DESC LIMIT 4`,
    prisma.envio.count({ where: { status: "PENDENTE", campanha: { usuarioId: { in: ids }, status: { in: ["EM_ANDAMENTO", "AGENDADA", "PAUSADA"] } } } }),
    opcoes.comSdr
      ? prisma.sdrLead.groupBy({ by: ["status", "iaPausada"], where: opcoes.empresaId ? { empresaId: opcoes.empresaId, usuarioId: { in: ids } } : { usuarioId: { in: ids } }, _count: { _all: true } })
      : Promise.resolve(null),
  ]);

  // ---- Gráfico (7 ou 30 dias, do mais antigo até hoje) ----
  const chave = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
  const mapa = (l: { d: string; n: bigint }[]) => new Map(l.map((x) => [x.d, Number(x.n)]));
  const mr = mapa(respDia), me = mapa(envDia);
  const serie = Array.from({ length: diasSerie }, (_, i) => {
    const d = new Date(hoje.getTime() - (diasSerie - 1 - i) * DIA + 12 * 3_600_000); // meio-dia evita virar o dia por fuso
    const k = chave(d);
    const rotulo = i === diasSerie - 1 ? "Hoje" : diasSerie === 30 ? new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(d) : new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short" }).format(d).replace(".", "");
    return { dia: k, rotulo, enviados: me.get(k) ?? 0, respostas: mr.get(k) ?? 0 };
  });
  // Soma de um intervalo de dias (início inclusive, fim exclusivo) a partir dos mapas diários
  const somaDias = (m: Map<string, number>, de: Date, ate: Date) => {
    let t = 0;
    for (let x = de.getTime(); x < ate.getTime(); x += DIA) t += m.get(chave(new Date(x + 12 * 3_600_000))) ?? 0;
    return t;
  };
  const amanha = new Date(hoje.getTime() + DIA);
  const respostas = somaDias(mr, inicio, amanha), respostasAnt = somaDias(mr, inicioAnt, inicio);
  const enviados = somaDias(me, inicio, amanha), enviadosAnt = somaDias(me, inicioAnt, inicio);
  const taxa = (r: number, e: number) => (e > 0 ? Math.round((r / e) * 100) : null);

  // ---- Funil e taxas ----
  const st = (s: string) => porStatus.find((x) => x.status === s)?._count._all ?? 0;
  const tp = (t: string) => porTemp.find((x) => x.qualificacao === t)?._count._all ?? 0;
  const respondeu = st("EM_CONVERSA") + st("QUALIFICADO") + st("OBJECAO") + st("VENDA_CONCLUIDA");
  const qualificouOuComprou = st("QUALIFICADO") + st("VENDA_CONCLUIDA");

  // ---- Campanhas: enviados de cada uma ----
  const envC = campanhas.length ? await prisma.envio.groupBy({ by: ["campanhaId"], where: { campanhaId: { in: campanhas.map((c) => c.id) }, status: "ENVIADO" }, _count: { _all: true } }) : [];

  // ---- O que pede ação agora ----
  const quentesEsp = esperando.filter((e) => e.qualificacao === "QUENTE");
  const maisAntigo = quentesEsp.length ? Math.max(...quentesEsp.map((e) => Date.now() - e.criadoEm.getTime())) : null;

  const somaSdr = (f: (x: { status: string; iaPausada: boolean }) => boolean) => (sdr ? sdr.filter(f).reduce((t, x) => t + x._count._all, 0) : 0);
  const sdrInteressadoEsperando = opcoes.comSdr
    ? await prisma.sdrLead.count({ where: { ...(opcoes.empresaId ? { empresaId: opcoes.empresaId } : {}), usuarioId: { in: ids }, status: "INTERESSADO", transferidoEm: null, interessadoEm: { lt: new Date(Date.now() - 3_600_000) } } })
    : 0;

  return {
    periodo,
    pend: { quentes: quentesEsp.length, quenteMaisAntigoMin: maisAntigo === null ? null : Math.round(maisAntigo / 60_000), iaPausadas: pausadas, naoLidas: naoLidasAgg._sum.naoLidas ?? 0, conversasNaoLidas: naoLidasAgg._count._all, esperando: esperando.length },
    kpis: { respostas, respostasAnt, leadsNovos: leadsPeriodo, leadsNovosAnt: leadsAnt, qualificados: tp("QUENTE") + tp("MORNO") + tp("FRIO"), quentes: tp("QUENTE"), mornos: tp("MORNO"), frios: tp("FRIO"), enviados, fila: filaEnvios, bloqueados24h: bloq, vendas: st("VENDA_CONCLUIDA") },
    funil: { novo: st("NOVO"), emConversa: st("EM_CONVERSA"), qualificado: st("QUALIFICADO"), objecao: st("OBJECAO"), venda: st("VENDA_CONCLUIDA"), pediuSair: st("PEDIU_SAIR") },
    taxas: { qualificacao: respondeu > 0 ? Math.round((qualificouOuComprou / respondeu) * 100) : null, compra: qualificouOuComprou > 0 ? Math.round((st("VENDA_CONCLUIDA") / qualificouOuComprou) * 100) : null },
    serie,
    taxaResposta: taxa(respostas, enviados), taxaRespostaAnt: taxa(respostasAnt, enviadosAnt),
    campanhas: campanhas.map((c) => ({ id: c.id, assunto: c.assunto || "(sem assunto)", status: c.status, enviados: envC.find((e) => e.campanhaId === c.id)?._count._all ?? 0, total: c.totalLeads, motivo: c.motivo, agendadaPara: c.agendadaPara?.toISOString() ?? null })),
    numerosCaidos: sessoes.map((s) => ({ id: s.id, rotulo: s.apelido || (s.numero ? `+${s.numero}` : "WhatsApp"), desde: s.quedaEm?.toISOString() ?? null, reconectando: s.status === "RECONECTANDO" })),
    ultimas: ultimas.map((r) => ({ id: r.id, nome: r.nome || r.telefone, texto: r.texto, tipo: r.tipo, temperatura: r.qualificacao, status: r.status, quando: r.criadoEm.toISOString() })),
    sdr: sdr
      ? { emConversa: somaSdr((x) => x.status === "EM_CONVERSA"), interessados: somaSdr((x) => x.status === "INTERESSADO"), semResposta: somaSdr((x) => x.status === "SEM_RESPOSTA"), pausadas: somaSdr((x) => x.iaPausada && ["EM_CONVERSA", "AGUARDANDO"].includes(x.status)), interessadoEsperando: sdrInteressadoEsperando }
      : null,
  };
}
