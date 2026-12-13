// Dashboard por perfil (estrutura da prévia, prompt seção 11).
// Só números reais do banco: leads (etapa 7), campanhas e disparos (etapa 8c).
// A qualificação da IA chega na etapa 10 (até lá, zero).
// Regras: sem linha TOTAL no fim do resumo por usuário; sem "— só a sua empresa";
// no Admin da Empresa, "Disparos por usuários" lista só os usuários (sem o Administrador).
import SaldoDisparos from "./SaldoDisparos";
import { redirect } from "next/navigation";
import { prisma, Cargo, Modulo } from "@filapro/db";
import { statusAtendimentoIA } from "@filapro/ia";
import StatusIA from "@/components/app/StatusIA";
import { obterSessao } from "@/lib/auth/session";
import { diasRestantes } from "@/lib/auth/acesso";
import Cabecalho from "@/components/app/Cabecalho";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import { Layers, Play, TriangleAlert } from "@/components/icons";
import Link from "next/link";
import { STATUS_LEAD } from "@/lib/leads-status";
import HistoricoNumero from "@/components/numero/HistoricoNumero";
import { COR_SAUDE, metricasPorUsuario, saudeDoNumero, VAZIO } from "@/lib/metricas";
import { montarChips } from "@/lib/conversas-chips";
import { dadosTrabalho, periodoDaUrl, type Periodo } from "@/lib/dashboard-trabalho";
import { acessoDaSessao } from "@/lib/auth/acesso";
import CentralTrabalho from "@/components/dashboard/CentralTrabalho";
import { protegerTela } from "@/lib/auth/tela";
import AtualizarSozinho from "@/components/app/AtualizarSozinho";
import AbasMonitor, { VISOES, type Visao } from "@/components/dashboard/AbasMonitor";
import MonitorClaro from "@/components/dashboard/MonitorClaro";
import ChaveIpPlataforma from "@/components/ips/ChaveIpPlataforma";
import { dadosIpPlataforma } from "@/lib/ip-plataforma";
import { dadosSaidaIps } from "@/lib/saida-ips";
import IpsDeSaida from "@/components/ips/IpsDeSaida";
import SalaControle from "@/components/dashboard/SalaControle";
import { dadosMonitor } from "@/lib/monitor-plataforma";
import { dadosBloco2 } from "@/lib/monitor-bloco2";
import { totaisPlataforma } from "@/lib/monitor-totais";

export const dynamic = "force-dynamic";

/** Seletor Hoje / 7 dias / 30 dias (vai na URL: ?periodo=7) */
function SeletorPeriodo({ atual }: { atual: Periodo }) {
  return (
    <div className="flex w-full lg:inline-flex lg:w-auto rounded-full overflow-hidden text-[12px] font-bold" style={{ border: "1px solid var(--border)" }} role="group" aria-label="Período" data-testid="seletor-periodo">
      {([[1, "Hoje"], [7, "7 dias"], [30, "30 dias"]] as const).map(([v, r]) => (
        <Link key={v} href={v === 1 ? "/dashboard" : `/dashboard?periodo=${v}`} aria-pressed={atual === v} className="px-3.5 py-1.5 max-lg:flex-1 max-lg:text-center max-lg:py-2 max-lg:text-[13px]"
          style={atual === v ? { background: "var(--primary-soft)", color: "var(--primary-dark)" } : { color: "var(--muted)" }}>{r}</Link>
      ))}
    </div>
  );
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ visao?: string; periodo?: string }> }) {
  await protegerTela(); // trava da tela antes de qualquer dado (decisão #130)
  const sessao = await obterSessao();
  if (!sessao) redirect("/login");
  const u = sessao.usuario;

  // ================= SUPER ADMIN =================
  if (u.cargo === Cargo.SUPERADMIN) {
    // Duas visões de monitoramento (decisão #325): Monitoramento (clara) e Sala de controle (escura); a escolha vai na URL
    const parametros = await searchParams;
    const pedida = parametros.visao;
    const visao: Visao = VISOES.some((v) => v.id === pedida) ? (pedida as Visao) : "monitoramento";
    const monitor = await dadosMonitor();
    const [ipPlataforma, saidaIps] = await Promise.all([dadosIpPlataforma(), dadosSaidaIps()]); // chave do IP da Plataforma (decisão #368)
    const totais = visao === "sala" ? undefined : await totaisPlataforma(); // totais só no Monitoramento
    const bloco2 = visao === "sala" ? await dadosBloco2() : undefined; // detalhes só na Sala de controle
    return (
      <PaginaFixa>
        {/* Tempo real (decisão #212): os números do Dashboard se atualizam sozinhos a cada 5 s */}
        <AtualizarSozinho segundos={2} />
        <CabecalhoFixo>
          <Cabecalho
            rotulo="Super Admin • Dashboard"
            titulo="Monitoramento da plataforma"
            descricao="Saúde do serviço, dos WhatsApps, dos IPs e do financeiro."
          />
          <AbasMonitor atual={visao} geradoEm={monitor.geradoEm} />
        </CabecalhoFixo><AreaRolagem>
        <div className="mt-3"><ChaveIpPlataforma modo={ipPlataforma.modo} ip={ipPlataforma.ip} intervaloMin={ipPlataforma.intervaloMin} /><div className="mt-2"><IpsDeSaida dados={saidaIps} /></div></div>
        <div className="mt-3">{visao === "sala" ? <SalaControle d={monitor} b2={bloco2} /> : <MonitorClaro d={monitor} totais={totais!} />}</div>
      </AreaRolagem></PaginaFixa>
    );
  }

  // ================= ADMIN DA EMPRESA =================
  if (u.cargo === Cargo.ADMIN_EMPRESA) {
    const usuarios = await prisma.usuario.findMany({
      where: { empresaId: u.empresaId, cargo: Cargo.USUARIO }, // sem o Administrador
      orderBy: { nome: "asc" },
    });
    const m = await metricasPorUsuario(usuarios.map((x) => x.id));
    // Central de trabalho (decisão #364): a equipe somada; o Admin só acompanha (não responde)
    const comSdrAdmin = acessoDaSessao(sessao).sdr;
    const periodo = periodoDaUrl((await searchParams).periodo);
    const centralAdmin = await dadosTrabalho(usuarios.map((x) => x.id), { empresaId: u.empresaId, comSdr: comSdrAdmin, periodo });
    return (
      <PaginaFixa>
        {/* Tempo real (decisão #212): os números do Dashboard se atualizam sozinhos a cada 5 s */}
        <AtualizarSozinho segundos={5} />
        <CabecalhoFixo>
          <Cabecalho
            rotulo="Admin da Empresa • Dashboard"
            titulo="Visão geral"
            descricao={<>Acompanhamento por usuário da sua empresa: {u.empresa?.nome}. Outras empresas nunca aparecem aqui.</>}
            direita={<div className="flex flex-wrap items-center gap-2"><SeletorPeriodo atual={periodo} /><span className="chip" style={{ background: "#0b2f1f", color: "#fff" }}><Layers size={12} /> Total</span></div>}
          />
        </CabecalhoFixo><AreaRolagem>
        {/* Plano por quantidade de envio (decisão #102): saldo da empresa; o Admin compra pacotes */}
        <SaldoDisparos empresa={u.empresa} podeComprar />
        <CentralTrabalho dados={centralAdmin} admin podeLeads={false} podeCampanhas={false} podeSdr={comSdrAdmin} />
        <div className="card p-3 mt-3 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
            <h2 className="font-display font-bold text-[14px]">Disparos por usuários</h2>
            <span className="chip" style={{ background: "var(--primary-soft)", color: "var(--primary-dark)" }}>
              {usuarios.length} {usuarios.length === 1 ? "usuário" : "usuários"} da sua empresa
            </span>
          </div>
          {usuarios.length === 0 ? (
            <p className="text-[12px] mt-2" style={{ color: "var(--muted)" }}>Nenhum usuário cadastrado na sua empresa ainda.</p>
          ) : (
            <div className="table-wrap mt-2">
              <table style={{ minWidth: "560px" }}>
                <thead>
                  <tr><th>Usuário</th><th>Enviados</th><th>Em fila</th><th>Bloqueados 24h</th><th>Qualificados pela IA</th></tr>
                </thead>
                <tbody>
                  {usuarios.map((x) => (
                    <tr key={x.id}>
                      <td style={{ whiteSpace: "nowrap" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
                          <span style={{ width: 26, height: 26, borderRadius: 999, background: "var(--primary)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 12, flexShrink: 0 }}>
                            {(x.nome || "?")[0]}
                          </span>
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            <b>{x.nome}</b><span style={{ color: "var(--muted)" }}> • {x.email}</span>
                          </span>
                        </div>
                      </td>
                      <td style={{ fontWeight: 700 }}>{(m.get(x.id) ?? VAZIO).enviados}</td><td>{(m.get(x.id) ?? VAZIO).fila}</td><td>{(m.get(x.id) ?? VAZIO).bloqueados24h}</td><td>{(m.get(x.id) ?? VAZIO).qualificados}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="card p-3 mt-3 flex flex-wrap items-center gap-2">
          <TriangleAlert size={16} style={{ color: "#92400e" }} />
          <b className="text-[13px]">Admin não envia mensagens.</b>
          <span className="text-[12px]" style={{ color: "var(--muted)" }}>Enviar, Conectar WhatsApp e Nova Campanha estão bloqueados para Admin.</span>
        </div>
      </AreaRolagem></PaginaFixa>
    );
  }

  // ================= USUÁRIO =================
  const dias = diasRestantes(sessao);
  // Saúde por número (v1.129.0): quem tem 2 ou mais WhatsApps vê cada um em linha compacta; com um só, o cartão de sempre
  const chips = montarChips(u.id, await prisma.whatsappSessao.findMany({ where: { usuarioId: u.id, sdr: false, bloqueada: false }, orderBy: { ordem: "asc" }, select: { id: true, apelido: true, numero: true } }));
  const [saude, saudesChips] = await Promise.all([
    saudeDoNumero(u.id),
    Promise.all(chips.map((c) => saudeDoNumero(u.id, c.id, c.id === u.id))),
  ]);
          const saudeUsuario = chips.length >= 2 ? (
            <div className="card p-3" data-testid="saude-numero">
              <h3 className="font-display font-bold text-[13px]">Saúde dos seus números</h3>
              <p className="text-[11px] mt-0.5" style={{ color: "var(--muted)" }}>Pelo histórico de cada número • toque no nome para ver os detalhes</p>
              <ul className="mt-2 space-y-1.5">
                {chips.map((c, i) => {
                  const sd = saudesChips[i]!;
                  return (
                    <li key={c.id} className="rounded-lg px-2 py-1.5" style={{ background: "var(--surface-3)" }} data-testid="saude-chip">
                      <div className="flex items-center justify-between gap-2">
                        <HistoricoNumero sessaoId={c.id} className="flex items-center gap-1.5 min-w-0 text-left">
                          <i className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: c.cor }} aria-hidden />
                          <b className="text-[12px] truncate underline decoration-dotted underline-offset-4">{c.rotulo}</b>
                        </HistoricoNumero>
                        <span className="chip shrink-0" style={{ background: COR_SAUDE[sd.nivel].fundo, color: COR_SAUDE[sd.nivel].cor }}>{sd.rotulo}</span>
                      </div>
                      <p className="text-[10.5px]" style={{ color: "var(--muted)" }}>{c.numero ? `${c.numero} • ` : ""}{sd.enviados7d} enviados{sd.quedas7d ? ` • ${sd.quedas7d} ${sd.quedas7d === 1 ? "queda" : "quedas"}` : ""}{sd.bloqueios7d ? ` • ${sd.bloqueios7d} ${sd.bloqueios7d === 1 ? "bloqueio" : "bloqueios"}` : ""}</p>
                      {sd.nivel === "poucos-dados" ? (
                        <p className="text-[11px]" style={{ color: "var(--muted)" }}>Avaliação depois de 20 envios.</p>
                      ) : (
                        <>
                          <p className="text-[11px] leading-snug">Respostas <b>{sd.taxaResposta}%</b> • Falhas <b>{sd.taxaFalha}%</b> • Sair <b>{sd.taxaSair}%</b> • Sem WA <b>{sd.taxaSemWhatsapp}%</b></p>
                          {sd.dicas[0] && <p className="text-[10.5px] leading-snug" style={{ color: "#8a5a00" }}>{sd.dicas[0]}</p>}
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : (
          <div className="card p-3" data-testid="saude-numero">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display font-bold text-[13px]"><HistoricoNumero sessaoId={chips[0]?.id ?? u.id} className="text-left underline decoration-dotted underline-offset-4">Saúde do seu número</HistoricoNumero></h3>
              <span className="chip" style={{ background: COR_SAUDE[saude.nivel].fundo, color: COR_SAUDE[saude.nivel].cor }}>{saude.rotulo}</span>
            </div>
            <p className="text-[11px] mt-1" style={{ color: "var(--muted)" }}>{saude.historico ? "Histórico do número" : "Últimos 7 dias"} • {saude.enviados7d} enviados{saude.quedas7d ? ` • ${saude.quedas7d} ${saude.quedas7d === 1 ? "queda" : "quedas"}` : ""}{saude.bloqueios7d ? ` • ${saude.bloqueios7d} ${saude.bloqueios7d === 1 ? "bloqueio" : "bloqueios"}` : ""}</p>
            {saude.nivel === "poucos-dados" ? (
              <p className="text-[12px] mt-1.5" style={{ color: "var(--muted)" }}>A avaliação aparece depois de 20 envios.</p>
            ) : (
              <>
                <ul className="text-[12px] mt-1.5 grid grid-cols-2 gap-1">
                  <li>Respostas: <b>{saude.taxaResposta}%</b></li>
                  <li>Falhas: <b>{saude.taxaFalha}%</b></li>
                  <li>Pediram para sair: <b>{saude.taxaSair}%</b></li>
                  <li>Sem WhatsApp: <b>{saude.taxaSemWhatsapp}%</b></li>
                </ul>
                {saude.dicas.length > 0 && (
                  <ul className="text-[11px] mt-1.5 list-disc pl-4" style={{ color: "#8a5a00" }}>
                    {saude.dicas.map((d) => <li key={d}>{d}</li>)}
                  </ul>
                )}
              </>
            )}
          </div>
  );
  // Painel de números (decisão #365): o que pede ação, números do período, funil, gráfico, campanhas e SDR
  const comSdr = acessoDaSessao(sessao).sdr;
  const periodo = periodoDaUrl((await searchParams).periodo);
  const central = await dadosTrabalho([u.id], { comSdr, periodo });
  return (
    <PaginaFixa>
      {/* Tempo real (decisão #212): os números do Dashboard se atualizam sozinhos a cada 5 s */}
      <AtualizarSozinho segundos={5} />
      <CabecalhoFixo>
        <Cabecalho
          rotulo={`Visão geral • ${new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "2-digit" }).format(new Date())}`}
          rotuloAzul
          titulo="Dashboard"
          descricao={dias !== null ? `Seu acesso vale por mais ${dias} ${dias === 1 ? "dia" : "dias"}.` : undefined}
          direita={
            <div className="flex items-center gap-2 max-lg:w-full sm:flex-wrap">
              <SeletorPeriodo atual={periodo} />
              {u.permissoes.includes("campanhas") && <Link href="/campanhas" className="btn-primary max-lg:hidden shrink-0"><Play size={14} /> Criar campanha</Link>}
            </div>
          }
        />
      </CabecalhoFixo><AreaRolagem>
      {/* Saldo de disparos (decisão #102): no Individual o próprio usuário compra; no Empresarial só vê */}
      <SaldoDisparos empresa={u.empresa} podeComprar={u.empresa?.modulo === Modulo.INDIVIDUAL} />
      <CentralTrabalho dados={central} admin={false} podeLeads={u.permissoes.includes("leads")} podeCampanhas={u.permissoes.includes("campanhas")} podeSdr={comSdr} saude={saudeUsuario} />
    </AreaRolagem></PaginaFixa>
  );
}
