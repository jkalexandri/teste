// Segundo bloco da Sala de controle — "Operação detalhada" (decisão #329): campanhas, respostas, IA, falhas, contas que mais enviam,
// contas e planos, VPS e backups, disponibilidade de 30 dias. Tudo de fontes reais do banco; o que não é medido não é inventado.
// Cache de 10 s (são consultas mais pesadas); o bloco principal do monitor tem cache próprio de 2 s.
import "server-only";
import { prisma, Cargo, Modulo } from "@filapro/db";

export type DiaDisp = { dia: string; pct: number | null };
export type Bloco2 = {
  campanhas: { andamento: number; pausadas: number; agendadas: number; numerosDisparando: number; maiorFila: { assunto: string; dono: string; pendentes: number } | null; previsaoMin: number | null };
  respostas: { responderam: number; pediramSair: number; taxaResposta: number; taxaSair: number; semWhatsapp: number };
  ia: { linhas: { tarefa: string; chamadas: number; custoUsd: number }[]; qualificados: number; falhas: number };
  falhas: { total: number; motivos: { motivo: string; n: number }[] };
  topContas: { nome: string; tipo: "Empresa" | "Individual"; enviados: number; falhasPct: number }[];
  contas: { planos: { pacote: string; n: number }[]; individuais: number; vencidas: number; vencem7d: number; mediaUsuarios: number; suporteSemResposta: number; suporteMaisAntigaMin: number | null };
  vps: { cpu: number | null; ram: number | null; disco: number | null; uptimeS: number | null; idadeMin: number | null; itens: { id: string; rotulo: string; nivel: string; valor: string | null; quando: string | null }[]; relatou: boolean };
  disponibilidade: { pct30: number | null; dias: DiaDisp[]; quedas: string[] };
};

const H = 3600_000;
const ROTULO_TAREFA: Record<string, string> = { conversar: "Conversas (Leads, Suporte, Visitante)", gerar_mensagens: "Campanhas (gerar mensagens)", aprender: "Aprendizado da IA" };
const ITENS_VPS: [string, string][] = [["backup", "Backup completo"], ["backup6h", "Dump do banco"], ["backupExterno", "Cópia externa"], ["restauracao", "Teste de restauração"], ["ensaio", "Ensaio do desastre"], ["certificado", "Certificado HTTPS"], ["reinicio", "Reinício pendente"], ["dependencias", "Dependências"], ["relogio", "Relógio"]];
const dia = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

let cache: { em: number; v: Bloco2 } | null = null;

export async function dadosBloco2(): Promise<Bloco2> {
  if (cache && Date.now() - cache.em < 10_000) return cache.v;
  const agora = new Date();
  const inicioDia = new Date(dia(agora) + "T00:00:00-03:00");
  const h24 = new Date(agora.getTime() - 24 * H);
  const d30 = new Date(agora.getTime() - 30 * 24 * H);
  const em7 = new Date(agora.getTime() + 7 * 24 * H);

  const [statusCamp, disparando, filas, enviosUltHora, responderam, pediramSair, enviadosHoje, semWa, iaHoje, qualificados, motivos, top, pacotes, individuais, vencidas, empresasUsu, empresasAtivas, vencem7d, suporte, vpsAlertas, vigiaItens, medida, disp] = await Promise.all([
    prisma.campanha.groupBy({ by: ["status"], where: { status: { in: ["EM_ANDAMENTO", "PAUSADA", "AGENDADA"] } }, _count: true }),
    prisma.$queryRaw<{ n: bigint }[]>`SELECT count(DISTINCT "sessaoId") AS n FROM "Envio" WHERE status = 'ENVIADO' AND "enviadoEm" >= ${new Date(agora.getTime() - 10 * 60_000)}`,
    prisma.$queryRaw<{ assunto: string; dono: string; n: bigint }[]>`
      SELECT c.assunto, u.nome AS dono, count(*) AS n FROM "Envio" e JOIN "Campanha" c ON c.id = e."campanhaId" JOIN "Usuario" u ON u.id = c."usuarioId"
      WHERE e.status = 'PENDENTE' AND c.status = 'EM_ANDAMENTO' GROUP BY c.id, c.assunto, u.nome ORDER BY n DESC LIMIT 1`,
    prisma.envio.count({ where: { status: "ENVIADO", enviadoEm: { gte: new Date(agora.getTime() - H) } } }),
    prisma.lead.count({ where: { ultimaRespostaEm: { gte: inicioDia } } }),
    prisma.lead.count({ where: { pediuSairEm: { gte: inicioDia } } }),
    prisma.envio.count({ where: { status: "ENVIADO", enviadoEm: { gte: inicioDia } } }),
    prisma.envio.count({ where: { motivo: { in: ["Sem WhatsApp", "sem WhatsApp"] }, criadoEm: { gte: inicioDia } } }),
    prisma.usoIA.groupBy({ by: ["tarefa", "ok"], where: { criadoEm: { gte: inicioDia } }, _count: true, _sum: { custoUsd: true } }),
    prisma.lead.count({ where: { qualificacaoEm: { gte: inicioDia } } }),
    prisma.envio.groupBy({ by: ["motivo"], where: { status: "FALHOU", criadoEm: { gte: h24 } }, _count: true, orderBy: { _count: { motivo: "desc" } }, take: 5 }),
    prisma.$queryRaw<{ nome: string; tipo: string; enviados: bigint; falhas: bigint }[]>`
      SELECT CASE WHEN emp.modulo = 'EMPRESARIAL' THEN emp.nome ELSE u.nome END AS nome, emp.modulo::text AS tipo,
        count(*) FILTER (WHERE e.status = 'ENVIADO') AS enviados, count(*) FILTER (WHERE e.status = 'FALHOU') AS falhas
      FROM "Envio" e JOIN "Campanha" c ON c.id = e."campanhaId" JOIN "Usuario" u ON u.id = c."usuarioId" JOIN "Empresa" emp ON emp.id = u."empresaId"
      WHERE COALESCE(e."enviadoEm", e."criadoEm") >= ${inicioDia} AND e.status IN ('ENVIADO','FALHOU')
      GROUP BY emp.id, emp.modulo, emp.nome, u.id, u.nome ORDER BY enviados DESC LIMIT 300`,
    prisma.empresa.groupBy({ by: ["pacote"], where: { modulo: Modulo.EMPRESARIAL, ativa: true }, _count: true, orderBy: { _count: { pacote: "desc" } } }),
    prisma.usuario.count({ where: { cargo: Cargo.USUARIO, empresa: { modulo: Modulo.INDIVIDUAL, ativa: true } } }),
    prisma.empresa.count({ where: { ativa: true, expiraEm: { lt: agora } } }),
    prisma.usuario.count({ where: { cargo: Cargo.USUARIO, empresa: { modulo: Modulo.EMPRESARIAL, ativa: true } } }),
    prisma.empresa.count({ where: { modulo: Modulo.EMPRESARIAL, ativa: true } }),
    prisma.empresa.count({ where: { ativa: true, expiraEm: { gte: agora, lte: em7 } } }),
    prisma.suporteConversa.findMany({ where: { naoLidasSuporte: { gt: 0 }, encerradaEm: null }, select: { ultimaMensagemEm: true } }),
    prisma.alertaServico.findMany({ where: { id: { startsWith: "vps:" } }, select: { id: true, atualizadoEm: true } }),
    prisma.vigiaItem.findMany(),
    prisma.medidaVps.findFirst({ orderBy: { criadoEm: "desc" } }).catch(() => null),
    prisma.disponibilidade.findMany({ where: { hora: { gte: d30 } }, select: { hora: true, minutos: true } }),
  ]);

  const cont = (s: string) => statusCamp.find((x) => x.status === s)?._count ?? 0;
  const fila = filas[0];
  const filaTotal = await prisma.envio.count({ where: { status: "PENDENTE", campanha: { status: "EM_ANDAMENTO" } } });
  const previsaoMin = enviosUltHora > 0 && filaTotal > 0 ? Math.round((filaTotal / enviosUltHora) * 60) : null;

  // IA: soma por tarefa (ok + falhas)
  const porTarefa = new Map<string, { chamadas: number; custoUsd: number }>(); let falhasIa = 0;
  for (const r of iaHoje) {
    const x = porTarefa.get(r.tarefa) ?? { chamadas: 0, custoUsd: 0 };
    x.chamadas += r._count; x.custoUsd += r._sum.custoUsd ?? 0; porTarefa.set(r.tarefa, x);
    if (!r.ok) falhasIa += r._count;
  }
  const falhasTotal = motivos.reduce((a, m) => a + m._count, 0);

  // Contas que mais enviam: junta usuários da mesma empresa (Empresa) e mantém o usuário (Individual)
  const juntas = new Map<string, { nome: string; tipo: "Empresa" | "Individual"; enviados: number; falhas: number }>();
  for (const r of top) {
    const tipo = r.tipo === "EMPRESARIAL" ? "Empresa" : "Individual";
    const x = juntas.get(`${tipo}|${r.nome}`) ?? { nome: r.nome, tipo, enviados: 0, falhas: 0 };
    x.enviados += Number(r.enviados); x.falhas += Number(r.falhas); juntas.set(`${tipo}|${r.nome}`, x);
  }
  const topContas = [...juntas.values()].sort((a, b) => b.enviados - a.enviados).slice(0, 5)
    .map((x) => ({ nome: x.nome, tipo: x.tipo, enviados: x.enviados, falhasPct: x.enviados + x.falhas ? Math.round((x.falhas / (x.enviados + x.falhas)) * 1000) / 10 : 0 }));

  // Disponibilidade: % por dia (minutos no ar ÷ minutos medidos naquele dia)
  const porDia = new Map<string, { min: number; horas: number }>();
  for (const r of disp) { const k = dia(r.hora); const x = porDia.get(k) ?? { min: 0, horas: 0 }; x.min += r.minutos; x.horas++; porDia.set(k, x); }
  const dias: DiaDisp[] = Array.from({ length: 30 }, (_, k) => {
    const d = dia(new Date(agora.getTime() - (29 - k) * 24 * H)); const x = porDia.get(d);
    return { dia: d, pct: x && x.horas >= 1 ? Math.min(100, Math.round((x.min / (x.horas * 60)) * 1000) / 10) : null };
  });
  const medidos = dias.filter((x) => x.pct !== null) as { dia: string; pct: number }[];
  const pct30 = medidos.length ? Math.round((medidos.reduce((a, x) => a + x.pct, 0) / medidos.length) * 100) / 100 : null;
  const quedas = medidos.filter((x) => x.pct < 99.5).sort((a, b) => a.pct - b.pct).slice(0, 2).map((x) => `${x.dia.slice(8)}/${x.dia.slice(5, 7)}: ${String(x.pct).replace(".", ",")}%`);

  const sup = suporte.map((s) => s.ultimaMensagemEm.getTime());
  const idadeMin = medida ? Math.round((agora.getTime() - medida.criadoEm.getTime()) / 60_000) : null;
  const vpsOk = medida && idadeMin !== null && idadeMin <= 40;

  const v: Bloco2 = {
    campanhas: { andamento: cont("EM_ANDAMENTO"), pausadas: cont("PAUSADA"), agendadas: cont("AGENDADA"), numerosDisparando: Number(disparando[0]?.n ?? 0), maiorFila: fila ? { assunto: fila.assunto || "(sem assunto)", dono: fila.dono, pendentes: Number(fila.n) } : null, previsaoMin },
    respostas: { responderam, pediramSair, taxaResposta: enviadosHoje ? Math.round((responderam / enviadosHoje) * 1000) / 10 : 0, taxaSair: enviadosHoje ? Math.round((pediramSair / enviadosHoje) * 1000) / 10 : 0, semWhatsapp: semWa },
    ia: { linhas: [...porTarefa.entries()].map(([t, x]) => ({ tarefa: ROTULO_TAREFA[t] ?? t, ...x })).sort((a, b) => b.chamadas - a.chamadas), qualificados, falhas: falhasIa },
    falhas: { total: falhasTotal, motivos: motivos.map((m) => ({ motivo: m.motivo || "Sem motivo informado", n: m._count })) },
    topContas,
    contas: {
      planos: pacotes.map((p) => ({ pacote: p.pacote, n: p._count })), individuais, vencidas, vencem7d: vencem7d,
      mediaUsuarios: empresasAtivas ? Math.round((empresasUsu / empresasAtivas) * 10) / 10 : 0,
      suporteSemResposta: suporte.length, suporteMaisAntigaMin: sup.length ? Math.round((agora.getTime() - Math.min(...sup)) / 60_000) : null,
    },
    vps: { cpu: vpsOk ? medida.cpu : null, ram: vpsOk ? medida.ram : null, disco: vpsOk ? medida.disco : null, uptimeS: vpsOk ? medida.uptimeS : null, idadeMin,
      itens: ITENS_VPS.map(([id, rotulo]) => { const a = vigiaItens.find((x) => x.id === id); return { id, rotulo, nivel: a?.nivel ?? "sem dados", valor: a?.valor ?? null, quando: a?.quando?.toISOString() ?? null }; }),
      relatou: vpsAlertas.some((a) => a.id === "vps:relatorio" && agora.getTime() - a.atualizadoEm.getTime() < H) },
    disponibilidade: { pct30, dias, quedas },
  };
  cache = { em: Date.now(), v };
  return v;
}
