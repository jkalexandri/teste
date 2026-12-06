// Dados do Dashboard de monitoramento do Super Admin (decisão #325): tudo calculado de fontes reais do banco.
// O que a plataforma ainda não mede (ex.: % de CPU da VPS) aparece como "sem dados" — nunca inventamos valor.
import "server-only";
import { prisma, Cargo, Modulo } from "@filapro/db";
import { statusAtendimentoIA, type StatusPonto } from "@filapro/ia";
import { sinalDoServico } from "@/lib/servico-24h";
import { classificarSaude } from "@/lib/metricas";

export type Farol = "ok" | "atencao" | "critico";
export type ItemAtencao = { nivel: "critico" | "atencao" | "info"; titulo: string; detalhe: string; href: string };
export type Pilula = { nome: string; farol: Farol; detalhe: string };
export type DadosMonitor = {
  geradoEm: string;
  pilulas: Pilula[];
  atencao: ItemAtencao[];
  contagemFarol: { critico: number; atencao: number; normal: number };
  servico: { noAr: boolean; ultimoSinalEm: string | null; uptime: string | null };
  plataforma: { status: string };
  frota: { total: number; conectados: number; reconectando: number; caidos: number; aguardandoIp: number; emTroca: number; caidosHa2h: { nome: string }[]; boa: number; atencao: number; ruim: number; poucos: number };
  ips: { ativos: number; emQueda: number; vagasLivres: number; vagasTotal: number; faltam: number; lista: { id: string; endereco: string; usadas: number; vagas: number; estado: "ok" | "atencao" | "queda" }[] };
  envios: { hoje: number; falhasHoje: number; taxaFalha: number; fila: number; bloqueios24h: number; porHora: { enviados: number; falhas: number }[] };
  tendencias: { enviados: number[]; falhas: number[]; fila: number[]; online: number[]; iaRespostas: number[]; iaCusto: number[] };
  ia: { pontos: StatusPonto[]; respostasHoje: number; custoUsdHoje: number };
  vps: { item: string; nivel: string }[];
  vpsReportou: boolean;
  /** Medidas da VPS em % (último relatório do vigia, até 40 min de idade); null = sem dado. */
  vpsMedidas: { cpu: number | null; ram: number | null; disco: number | null; uptimeS: number | null; serieCpu: number[]; serieRam: number[]; idadeMin: number } | null;
  /** Cotação do dólar configurada (para mostrar o custo da IA em R$); null = não configurada. */
  cotacaoDolar: number | null;
  /** Pedidos criados ontem (para o "+N vs ontem") e pagamentos recebidos hoje. */
  pedidosOntem: number;
  pagosHoje: number;
  piores: { nome: string; falhasPct: number }[];
  empresasResumo: { nome: string; usuarios: number; limite: number; venceDias: number; caidos: number }[];
  financeiro: { receitaMes: number; despesaMes: number; aReceber: number; pedidosAguardando: number; pedidosHoje: number; vencem7d: number; vencem7dValor: number; cobrancaFalhou: number };
  contas: { online: number; empresas: number; individuais: number; novas7d: number; testes: number; senhasErradas24h: number; bloqueadas: number; suporteAberto: number; leadsTotal: number; leadsHoje: number };
  eventos: { hora: string; tipo: string; texto: string }[];
};

const H = 3600_000;
const hhmm = (d: Date) => d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const nomeDe = (s: { usuario: { nome: string } | null }) => s.usuario?.nome ?? "—";

let cache: { em: number; v: DadosMonitor } | null = null;

export async function dadosMonitor(): Promise<DadosMonitor> {
  if (cache && Date.now() - cache.em < 4_000) return cache.v;
  const agora = new Date();
  const h24 = new Date(agora.getTime() - 24 * H);
  const h12 = new Date(agora.getTime() - 12 * H);
  const d7 = new Date(agora.getTime() - 7 * 24 * H);
  const inicioDia = new Date(new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }) + "T00:00:00-03:00");
  const inicioMes = new Date(inicioDia.getFullYear(), inicioDia.getMonth(), 1);
  const em7 = new Date(agora.getTime() + 7 * 24 * H);

  const ontem = new Date(inicioDia.getTime() - 24 * H);
  const [medidasVps, cotacaoCfg, pedidosOntem, pagosHoje, empresasLista, sinal, plat, sessoes, ips, alertasVps, iaStatus, ia24, enviosHora, saudePorSessao, filaTotal, bloqueios, senhasErradas, pedidos, lanc, contas, logs, online, onlineHist] = await Promise.all([
    prisma.medidaVps.findMany({ where: { criadoEm: { gte: new Date(agora.getTime() - 12 * H) } }, orderBy: { criadoEm: "asc" } }).catch(() => []),
    prisma.configVenda.findUnique({ where: { id: "config" }, select: { cotacaoDolar: true } }).catch(() => null),
    prisma.pedido.count({ where: { criadoEm: { gte: ontem, lt: inicioDia } } }),
    prisma.pedido.count({ where: { status: "PAGO", criadoEm: { gte: inicioDia } } }),
    prisma.empresa.findMany({ where: { modulo: Modulo.EMPRESARIAL, ativa: true }, orderBy: { expiraEm: "asc" }, take: 5, select: { id: true, nome: true, limiteUsuarios: true, expiraEm: true, _count: { select: { usuarios: true } } } }),
    sinalDoServico(),
    prisma.whatsappSessao.findUnique({ where: { id: "plataforma" }, select: { status: true } }),
    prisma.whatsappSessao.findMany({ where: { id: { not: "plataforma" }, usuarioId: { not: null }, bloqueada: false }, select: { id: true, status: true, creds: true, aguardandoIp: true, trocaIp: true, quedaEm: true, usuario: { select: { nome: true, cargo: true, empresaId: true } } } }),
    prisma.ipWhatsapp.findMany({ where: { ativo: true }, orderBy: [{ tipo: "asc" }, { criadoEm: "asc" }], include: { _count: { select: { sessoes: true } } } }),
    prisma.alertaServico.findMany({ where: { id: { startsWith: "vps:" } } }),
    statusAtendimentoIA().catch(() => [] as StatusPonto[]),
    prisma.usoIA.findMany({ where: { criadoEm: { gte: h12 } }, select: { criadoEm: true, custoUsd: true } }),
    prisma.$queryRaw<{ h: Date; enviados: bigint; falhas: bigint }[]>`
      SELECT date_trunc('hour', COALESCE(e."enviadoEm", e."criadoEm")) AS h,
             count(*) FILTER (WHERE e.status = 'ENVIADO') AS enviados, count(*) FILTER (WHERE e.status = 'FALHOU') AS falhas
      FROM "Envio" e WHERE COALESCE(e."enviadoEm", e."criadoEm") >= ${h24} AND e.status IN ('ENVIADO','FALHOU') GROUP BY 1`,
    prisma.$queryRaw<{ sessao: string; enviados: bigint; falhas: bigint; semwa: bigint; respostas: bigint; sairam: bigint }[]>`
      SELECT e."sessaoId" AS sessao,
        count(*) FILTER (WHERE e.status = 'ENVIADO') AS enviados, count(*) FILTER (WHERE e.status = 'FALHOU') AS falhas,
        count(*) FILTER (WHERE e.motivo = 'Sem WhatsApp') AS semwa,
        count(*) FILTER (WHERE e.status = 'ENVIADO' AND l."ultimaRespostaEm" > e."enviadoEm") AS respostas,
        count(*) FILTER (WHERE e.status = 'ENVIADO' AND l.status = 'PEDIU_SAIR' AND l."pediuSairEm" > e."enviadoEm") AS sairam
      FROM "Envio" e LEFT JOIN "Lead" l ON l.id = e."leadId"
      WHERE e."criadoEm" >= ${d7} AND e.status <> 'PENDENTE' AND e."sessaoId" IS NOT NULL GROUP BY 1`,
    prisma.envio.count({ where: { status: "PENDENTE", campanha: { status: { in: ["EM_ANDAMENTO", "AGENDADA", "PAUSADA"] } } } }),
    prisma.envio.count({ where: { status: "PULADO", motivo: "Bloqueio 24h", criadoEm: { gte: h24 } } }),
    prisma.tentativaLogin.aggregate({ _sum: { falhas: true }, where: { atualizadoEm: { gte: h24 } } }).then((r) => r._sum.falhas ?? 0),
    prisma.pedido.findMany({ where: { OR: [{ status: "AGUARDANDO", expiraEm: { gt: agora } }, { criadoEm: { gte: inicioDia } }] }, select: { status: true, valor: true, criadoEm: true, forma: true, nome: true, expiraEm: true } }),
    prisma.lancamento.findMany({ where: { situacao: { not: "CANCELADO" }, OR: [{ pagoEm: { gte: inicioMes } }, { situacao: "PENDENTE", vencimento: { lte: em7 } }] }, select: { tipo: true, valor: true, situacao: true, pagoEm: true, vencimento: true, origem: true, descricao: true } }),
    Promise.all([
      prisma.empresa.count({ where: { modulo: Modulo.EMPRESARIAL, ativa: true } }),
      prisma.usuario.count({ where: { cargo: Cargo.USUARIO, empresa: { modulo: Modulo.INDIVIDUAL } } }),
      prisma.usuario.count({ where: { criadoEm: { gte: d7 }, cargo: { not: Cargo.SUPERADMIN } } }),
      prisma.testeGratisUsado.count({ where: { usadoEm: { gte: d7 } } }).catch(() => 0),
      prisma.tentativaLogin.count({ where: { bloqueadoAte: { gt: agora } } }),
      prisma.suporteConversa.count({ where: { naoLidasSuporte: { gt: 0 }, encerradaEm: null } }),
      prisma.lead.count(),
      prisma.lead.count({ where: { criadoEm: { gte: inicioDia } } }),
    ]),
    prisma.log.findMany({ where: { tipo: { in: ["WHATSAPP", "PAGAMENTOS", "SENHA"] }, criadoEm: { gte: d7 } }, orderBy: { criadoEm: "desc" }, take: 8, select: { criadoEm: true, tipo: true, texto: true } }),
    prisma.usuario.count({ where: { vistoEm: { gte: new Date(agora.getTime() - 2 * 60_000) } } }),
    prisma.$queryRaw<{ h: Date; n: bigint }[]>`SELECT date_trunc('hour', "criadoEm") AS h, count(*) AS n FROM "Log" WHERE tipo = 'ENTRADA' AND "criadoEm" >= ${h12} GROUP BY 1`.catch(() => []),
  ]);

  // ---- Frota de WhatsApps dos clientes ----
  const comLogin = sessoes.filter((s) => s.creds || s.status === "CONECTADO");
  const conectados = comLogin.filter((s) => s.status === "CONECTADO").length;
  const reconectando = comLogin.filter((s) => ["RECONECTANDO", "CONECTANDO"].includes(s.status)).length;
  const aguardandoIp = sessoes.filter((s) => s.aguardandoIp).length;
  const emTroca = sessoes.filter((s) => s.trocaIp).length;
  const caidosLista = comLogin.filter((s) => s.status === "DESCONECTADO" && !s.aguardandoIp && !s.trocaIp);
  const caidosHa2h = caidosLista.filter((s) => s.quedaEm && agora.getTime() - s.quedaEm.getTime() > 2 * H).map((s) => ({ nome: nomeDe(s) }));
  const saudes = saudePorSessao.map((r) => classificarSaude(Number(r.enviados), Number(r.falhas), Number(r.semwa), Number(r.respostas), Number(r.sairam)).nivel);
  const frota = {
    total: comLogin.length + aguardandoIp, conectados, reconectando, caidos: caidosLista.length, aguardandoIp, emTroca, caidosHa2h,
    boa: saudes.filter((n) => n === "bom").length, atencao: saudes.filter((n) => n === "atencao").length, ruim: saudes.filter((n) => n === "ruim").length, poucos: saudes.filter((n) => n === "poucos-dados").length,
  };

  // ---- IPs ----
  const listaIps = ips.map((i) => ({ id: i.id, endereco: i.endereco, usadas: i._count.sessoes, vagas: i.vagas, estado: (i.quedaEm ? "queda" : i.estado === "FALHA" ? "atencao" : "ok") as "ok" | "atencao" | "queda" }));
  const vagasTotal = ips.reduce((a, i) => a + i.vagas, 0);
  const usadas = listaIps.reduce((a, i) => a + i.usadas, 0);
  const ipsInfo = {
    ativos: ips.length, emQueda: ips.filter((i) => i.quedaEm).length, vagasLivres: Math.max(0, vagasTotal - usadas), vagasTotal, faltam: aguardandoIp + emTroca, lista: listaIps,
  };

  // ---- Envios ----
  const porHora = Array.from({ length: 24 }, (_, k) => {
    const ini = new Date(Math.floor((agora.getTime() - (23 - k) * H) / H) * H);
    const r = enviosHora.find((x) => new Date(x.h).getTime() === ini.getTime());
    return { enviados: Number(r?.enviados ?? 0), falhas: Number(r?.falhas ?? 0) };
  });
  const horaDeHoje = porHora.slice(-Math.max(1, Math.min(24, agora.getHours() + 1)));
  const envHoje = horaDeHoje.reduce((a, x) => a + x.enviados, 0), falHoje = horaDeHoje.reduce((a, x) => a + x.falhas, 0);

  // ---- IA / tendências (12 h) ----
  const ult12 = Array.from({ length: 12 }, (_, k) => new Date(Math.floor((agora.getTime() - (11 - k) * H) / H) * H).getTime());
  const iaPorHora = ult12.map((t) => ia24.filter((u) => Math.floor(u.criadoEm.getTime() / H) * H === t));
  const iaHoje = ia24.filter((u) => u.criadoEm >= inicioDia);
  const onlineSeries = ult12.map((t) => Number(onlineHist.find((x) => new Date(x.h).getTime() === t)?.n ?? 0));
  const cumul = (a: number[]) => a.reduce<number[]>((acc, v) => [...acc, (acc.at(-1) ?? 0) + v], []);

  // ---- Financeiro ----
  const receitaMes = lanc.filter((l) => l.tipo === "RECEITA" && l.pagoEm && l.pagoEm >= inicioMes).reduce((a, l) => a + l.valor, 0);
  const despesaMes = lanc.filter((l) => l.tipo === "DESPESA" && l.pagoEm && l.pagoEm >= inicioMes).reduce((a, l) => a + l.valor, 0);
  const aguard = pedidos.filter((p) => p.status === "AGUARDANDO" && p.expiraEm > agora);
  const venc = lanc.filter((l) => l.tipo === "RECEITA" && l.situacao === "PENDENTE" && l.vencimento >= agora && l.vencimento <= em7);
  const financeiro = {
    receitaMes, despesaMes, aReceber: aguard.reduce((a, p) => a + p.valor, 0), pedidosAguardando: aguard.length,
    pedidosHoje: pedidos.filter((p) => p.criadoEm >= inicioDia).length, vencem7d: venc.length, vencem7dValor: venc.reduce((a, l) => a + l.valor, 0),
    cobrancaFalhou: await prisma.pedido.count({ where: { automatica: true, status: "CANCELADO", criadoEm: { gte: d7 } } }).catch(() => 0),
  };

  // ---- Contas ----
  const [empresas, individuais, novas7d, testes, bloqueadas, suporteAberto, leadsTotal, leadsHoje] = contas;
  const contasInfo = { online, empresas, individuais, novas7d, testes, senhasErradas24h: senhasErradas, bloqueadas, suporteAberto, leadsTotal, leadsHoje };

  // ---- VPS (relatório de 15 em 15 min: ok / aviso / crítico) ----
  const nivelVps = (id: string) => alertasVps.find((a) => a.id === `vps:${id}`)?.nivel ?? null;
  const vps = ["disco", "memoria", "backup", "backupExterno", "certificado"].map((item) => ({ item, nivel: nivelVps(item) ?? "sem dados" }));
  const relatorio = alertasVps.find((a) => a.id === "vps:relatorio");
  const vpsReportou = !!relatorio && agora.getTime() - relatorio.atualizadoEm.getTime() < H;
  const farolVps = (ids: string[]): Farol => { const n = ids.map(nivelVps); return n.includes("critico") ? "critico" : n.includes("aviso") ? "atencao" : "ok"; };

  // ---- Medidas da VPS (CPU/RAM em %) ----
  const ultima = medidasVps.at(-1);
  const idadeMin = ultima ? Math.round((agora.getTime() - ultima.criadoEm.getTime()) / 60_000) : 0;
  const vpsMedidas = ultima && idadeMin <= 40
    ? { cpu: ultima.cpu, ram: ultima.ram, disco: ultima.disco, uptimeS: ultima.uptimeS, serieCpu: medidasVps.map((m) => m.cpu ?? 0), serieRam: medidasVps.map((m) => m.ram ?? 0), idadeMin }
    : null;

  // ---- Lista de atenção ----
  const atencao: ItemAtencao[] = [];
  const queda = ips.filter((i) => i.quedaEm);
  for (const i of queda) atencao.push({ nivel: "critico", titulo: `IP ${i.endereco} ${i.quedaConfirmadaEm ? "caiu" : "sem resposta"} há ${Math.max(1, Math.round((agora.getTime() - i.quedaEm!.getTime()) / 60_000))} min`, detalhe: i.quedaConfirmadaEm ? "Queda confirmada • os números esperam a troca (1 a cada 3 min)" : "Confirmando a queda antes de trocar os números", href: "/ips" });
  if (!sinal.noAr) atencao.unshift({ nivel: "critico", titulo: "Serviço 24/7 sem responder", detalhe: "WhatsApps, disparos e IA ficam parados até voltar", href: "/numero-plataforma" });
  if (caidosHa2h.length) atencao.push({ nivel: "atencao", titulo: `${caidosHa2h.length} WhatsApp(s) caído(s) há mais de 2 horas`, detalhe: caidosHa2h.slice(0, 3).map((c) => c.nome).join(", "), href: "/numeros-conectados" });
  if (aguardandoIp) atencao.push({ nivel: "atencao", titulo: `${aguardandoIp} número(s) aguardando liberação de IP`, detalhe: "Faltam vagas: cadastre mais IPs", href: "/ips" });
  if (financeiro.pedidosAguardando) atencao.push({ nivel: "info", titulo: `${financeiro.pedidosAguardando} pedido(s) aguardando pagamento`, detalhe: `R$ ${(financeiro.aReceber / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} a receber`, href: "/pedidos" });
  if (financeiro.vencem7d) atencao.push({ nivel: "info", titulo: `${financeiro.vencem7d} conta(s) vencem em 7 dias`, detalhe: `R$ ${(financeiro.vencem7dValor / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} em renovações`, href: "/financeiro" });
  for (const v of vps.filter((x) => x.nivel === "critico" || x.nivel === "aviso")) atencao.push({ nivel: v.nivel === "critico" ? "critico" : "atencao", titulo: `VPS: ${v.item} em ${v.nivel === "critico" ? "estado crítico" : "atenção"}`, detalhe: "Veja o e-mail de alerta da VPS", href: "/dashboard" });
  const iaRuim = iaStatus.filter((p) => p.cor !== "VERDE");
  if (iaRuim.length) atencao.push({ nivel: "atencao", titulo: `Atendimento por IA: ${iaRuim.length} ponto(s) com atenção`, detalhe: iaRuim.map((p) => p.rotulo).slice(0, 2).join(", "), href: "/inteligencia-artificial" });
  const ordem = { critico: 0, atencao: 1, info: 2 } as const;
  atencao.sort((a, b) => ordem[a.nivel] - ordem[b.nivel]);

  // ---- Pílulas (semáforos) ----
  const fa = (c: boolean, w = false): Farol => (c ? "critico" : w ? "atencao" : "ok");
  const pilulas: Pilula[] = [
    { nome: "Serviço 24/7", farol: sinal.noAr ? "ok" : "critico", detalhe: sinal.noAr ? "no ar" : "sem sinal" },
    { nome: "Nº da plataforma", farol: plat?.status === "CONECTADO" ? "ok" : "atencao", detalhe: plat?.status === "CONECTADO" ? "conectado" : "desconectado" },
    { nome: "IPs", farol: fa(ipsInfo.emQueda > 0, aguardandoIp > 0), detalhe: ipsInfo.emQueda ? `${ipsInfo.emQueda} em queda` : ipsInfo.ativos ? `${ipsInfo.ativos} ativos` : "modo VPS" },
    { nome: "WhatsApps", farol: fa(false, frota.caidos > 0 || frota.reconectando > 5), detalhe: `${frota.conectados} ok${frota.caidos ? ` • ${frota.caidos} caídos` : ""}` },
    { nome: "Atendimento IA", farol: iaStatus.some((p) => p.cor === "VERMELHO") ? "atencao" : iaRuim.length ? "atencao" : "ok", detalhe: iaRuim.length ? "atenção" : "normal" },
    { nome: "VPS", farol: !vpsReportou ? "atencao" : (vpsMedidas && ((vpsMedidas.cpu ?? 0) >= 90 || (vpsMedidas.ram ?? 0) >= 90)) ? "atencao" : farolVps(["disco", "memoria", "reinicio", "relogio"]),
      detalhe: vpsMedidas ? [vpsMedidas.cpu !== null && `CPU ${vpsMedidas.cpu}%`, vpsMedidas.ram !== null && `RAM ${vpsMedidas.ram}%`, vpsMedidas.disco !== null && `disco ${vpsMedidas.disco}%`].filter(Boolean).join(" • ") : vpsReportou ? "sem medida de CPU/RAM" : "sem relatório" },
    { nome: "Asaas", farol: "ok", detalhe: `${pagosHoje} pgto${pagosHoje === 1 ? "" : "s"} hoje` },
    { nome: "Backup", farol: nivelVps("backup") === null ? "atencao" : farolVps(["backup", "backup6h", "backupExterno"]), detalhe: nivelVps("backup") ?? "sem dados" },
  ];
  const contagemFarol = {
    critico: atencao.filter((a) => a.nivel === "critico").length, atencao: atencao.filter((a) => a.nivel === "atencao").length,
    normal: pilulas.filter((p) => p.farol === "ok").length,
  };

  const eventos = logs.map((l) => ({ hora: hhmm(l.criadoEm), tipo: l.tipo, texto: l.texto }));
  let up: string | null = null;
  try {
    const desde = new Date(agora.getTime() - 30 * 24 * H);
    const [primeira, soma] = await Promise.all([prisma.disponibilidade.findFirst({ where: { hora: { gte: desde } }, orderBy: { hora: "asc" }, select: { hora: true } }), prisma.disponibilidade.aggregate({ _sum: { minutos: true }, where: { hora: { gte: desde } } })]);
    const esp = primeira ? Math.floor((agora.getTime() - primeira.hora.getTime()) / 60_000) : 0;
    if (esp >= 60) up = `${Math.min(100, ((soma._sum.minutos ?? 0) / esp) * 100).toFixed(1)}%`;
  } catch { /* sem medição */ }

  // ---- Piores números (maior % de falhas nos últimos 7 dias, com pelo menos 20 envios) ----
  const nomePorSessao = new Map(sessoes.map((s) => [s.id, s.usuario?.nome ?? "—"]));
  const piores = saudePorSessao
    .map((r) => ({ nome: nomePorSessao.get(r.sessao) ?? "—", env: Number(r.enviados) + Number(r.falhas), fal: Number(r.falhas) }))
    .filter((r) => r.env >= 20 && r.fal > 0).map((r) => ({ nome: r.nome, falhasPct: Math.round((r.fal / r.env) * 100) }))
    .sort((a, b) => b.falhasPct - a.falhasPct).slice(0, 3);

  // ---- Resumo das empresas (as 5 que vencem primeiro) com a saúde dos números ----
  const empresasResumo = empresasLista.map((e) => ({
    nome: e.nome, usuarios: e._count.usuarios, limite: e.limiteUsuarios,
    venceDias: Math.ceil((e.expiraEm.getTime() - agora.getTime()) / (24 * H)),
    caidos: caidosLista.filter((s) => s.usuario?.empresaId === e.id).length,
  }));

  const v: DadosMonitor = {
    geradoEm: agora.toISOString(), pilulas, atencao, contagemFarol,
    servico: { noAr: sinal.noAr, ultimoSinalEm: sinal.ultimoSinalEm?.toISOString() ?? null, uptime: up },
    plataforma: { status: plat?.status ?? "DESCONECTADO" },
    frota, ips: ipsInfo,
    envios: { hoje: envHoje, falhasHoje: falHoje, taxaFalha: envHoje + falHoje ? Math.round((falHoje / (envHoje + falHoje)) * 1000) / 10 : 0, fila: filaTotal, bloqueios24h: bloqueios, porHora },
    tendencias: {
      enviados: porHora.slice(-12).map((x) => x.enviados), falhas: porHora.slice(-12).map((x) => x.falhas), fila: [filaTotal, filaTotal],
      online: onlineSeries.length ? onlineSeries : [online, online], iaRespostas: iaPorHora.map((x) => x.length), iaCusto: cumul(iaPorHora.map((x) => x.reduce((a, u) => a + u.custoUsd, 0))),
    },
    ia: { pontos: iaStatus, respostasHoje: iaHoje.length, custoUsdHoje: iaHoje.reduce((a, u) => a + u.custoUsd, 0) },
    vps, vpsReportou, vpsMedidas, cotacaoDolar: cotacaoCfg?.cotacaoDolar ?? null, pedidosOntem, pagosHoje, piores, empresasResumo, financeiro, contas: contasInfo, eventos,
  };
  cache = { em: Date.now(), v };
  return v;
}
