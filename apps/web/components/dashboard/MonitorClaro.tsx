// Dashboard do Super Admin — visão 1: "Monitoramento da plataforma" (claro). Visual idêntico à prévia aprovada
// (docs/previas/dashboard-super-monitoramento-preview.html), com dados reais; o CSS está em monitor-claro.css.
import Link from "next/link";
import type { DadosMonitor } from "@/lib/monitor-plataforma";
import { brl, brlUsd, hora } from "./monitor-comum";
import "./monitor-claro.css";

const IC = { critico: ["r", "📡"], atencao: ["a", "⚠️"], info: ["i", "🗓️"] } as const;
/** Texto do atalho de cada item da lista de atenção. */
const ACAO: Record<string, string> = { "/ips": "Ver IPs ›", "/numeros-conectados": "Ver números ›", "/pedidos": "Ver pedidos ›", "/financeiro": "Ver contas ›", "/numero-plataforma": "Ver serviço ›" };
const TIPO: Record<string, [string, string]> = { WHATSAPP: ["at", "WhatsApp"], PAGAMENTOS: ["azul", "Pagamento"], SENHA: ["at", "Segurança"] };
const fmt = (n: number) => n.toLocaleString("pt-BR");
const pct1 = (n: number) => String(n).replace(".", ",");

export default function MonitorClaro({ d }: { d: DadosMonitor }) {
  const f = d.frota, i = d.ips, e = d.envios, fin = d.financeiro, c = d.contas, vm = d.vpsMedidas;
  const geral = d.contagemFarol.critico ? "ruim" : d.contagemFarol.atencao ? "at" : "ok";
  const precisam = d.contagemFarol.critico + d.contagemFarol.atencao;
  const resumo = d.atencao.length ? d.atencao.slice(0, 3).map((a) => a.titulo).join(" • ") : "Serviço 24/7, número da plataforma, IPs e WhatsApps estão normais.";
  const maxBarra = Math.max(1, ...e.porHora.map((x) => x.enviados));
  const totalSaude = Math.max(1, f.boa + f.atencao + f.ruim + f.poucos);
  const pv = d.pilulas.find((p) => p.nome === "VPS"), pb = d.pilulas.find((p) => p.nome === "Backup");
  const ponto = (x?: { farol: string }) => (x?.farol === "critico" ? "ruim" : x?.farol === "atencao" ? "at" : "");
  const pontoVps = pv?.farol === "critico" || pb?.farol === "critico" ? "ruim" : pv?.farol === "atencao" || pb?.farol === "atencao" ? "at" : "";
  const idadeSinal = d.servico.ultimoSinalEm ? Math.max(0, Math.round((new Date(d.geradoEm).getTime() - new Date(d.servico.ultimoSinalEm).getTime()) / 1000)) : null;
  const custoIa = d.cotacaoDolar ? brl(Math.round(d.ia.custoUsdHoje * d.cotacaoDolar * 100)) : brlUsd(d.ia.custoUsdHoje);
  const saldo = fin.receitaMes - fin.despesaMes;
  const vsOntem = fin.pedidosHoje - d.pedidosOntem;
  // Rótulos do eixo das barras: de 6 em 6 horas
  const eixo = [0, 6, 12, 18].map((k) => `${String(new Date(new Date(d.geradoEm).getTime() - (23 - k) * 3600_000).toLocaleString("pt-BR", { hour: "2-digit", hour12: false, timeZone: "America/Sao_Paulo" })).padStart(2, "0")}h`);
  const iaAtencao = d.ia.pontos.some((p) => p.cor !== "VERDE");

  return (
    <div className="m1" data-testid="visao-monitoramento">
      <div className="moldura">
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
          <div><div className="kick">SUPER ADMIN • DASHBOARD</div><h1>Monitoramento da plataforma</h1></div>
          <div className="help">🔄 atualiza sozinho a cada 5 s • agora {hora(d.geradoEm)}</div>
        </div>

        <div className={`topo ${geral}`} data-testid="farol-geral" data-farol={geral === "ruim" ? "critico" : geral === "at" ? "atencao" : "ok"}>
          <span className={`farol ${geral === "ok" ? "" : geral}`} />
          <div style={{ flex: 1 }}>
            <b style={{ fontSize: 16 }}>{precisam === 0 ? "Tudo normal" : `Atenção: ${precisam} ${precisam === 1 ? "item precisa" : "itens precisam"} de você`}</b>
            <div className="help">{resumo}</div>
          </div>
          <span className="chip ruim">{d.contagemFarol.critico} crítico</span><span className="chip at">{d.contagemFarol.atencao} atenção</span><span className="chip ok">{d.contagemFarol.normal} normais</span>
        </div>

        <div className="g g6" data-testid="kpis-saude">
          <div className="card kpi" data-testid="kpi-servico" data-farol={d.servico.noAr ? "ok" : "critico"}><div className="t"><span className={`ponto ${d.servico.noAr ? "" : "ruim"}`} />Serviço 24/7</div><div className="num">{d.servico.noAr ? "Online" : "Sem sinal"}</div>
            <div className="help">{d.servico.uptime ? `no ar ${d.servico.uptime} em 30 d` : "uptime: medindo"}{idadeSinal !== null ? ` • sinal há ${idadeSinal} s` : ""}</div></div>
          <div className="card kpi" data-testid="kpi-plataforma"><div className="t"><span className={`ponto ${d.plataforma.status === "CONECTADO" ? "" : "at"}`} />Nº da plataforma</div><div className="num">{d.plataforma.status === "CONECTADO" ? "Conectado" : "Desconectado"}</div><div className="help">avisos e verificações</div></div>
          <div className="card kpi" data-testid="kpi-whatsapps"><div className="t"><span className={`ponto ${f.caidos ? "at" : ""}`} />WhatsApps dos clientes</div><div className="num">{f.conectados} <span style={{ fontSize: 15, color: "var(--muted)" }}>/ {f.total}</span></div><div className="help">conectados • {f.reconectando} reconectando • {f.caidos} caídos • {f.aguardandoIp} aguardando IP</div></div>
          <div className="card kpi" data-testid="kpi-ips"><div className="t"><span className={`ponto ${i.emQueda ? "ruim" : f.aguardandoIp ? "at" : ""}`} />IPs</div><div className="num">{i.ativos} <span style={{ fontSize: 15, color: "var(--muted)" }}>ativos</span></div>
            <div className="help">{i.ativos ? <>{i.emQueda ? <b style={{ color: "#9e1d2f" }}>{i.emQueda} em queda • </b> : null}{i.vagasLivres} vagas livres • {f.emTroca} números na fila de troca</> : "usando o IP da VPS"}</div></div>
          <div className="card kpi" data-testid="kpi-ia"><div className="t"><span className={`ponto ${iaAtencao ? "at" : ""}`} />Atendimento IA</div><div className="num">{iaAtencao ? "Atenção" : "Normal"}</div><div className="help">{fmt(d.ia.respostasHoje)} chamadas hoje • custo {custoIa}</div></div>
          <div className="card kpi" data-testid="kpi-vps"><div className="t"><span className={`ponto ${pontoVps}`} />VPS e banco</div>
            {vm && vm.cpu !== null ? <div className="num">{vm.cpu}% <span style={{ fontSize: 15, color: "var(--muted)" }}>CPU</span></div> : <div className="num" style={{ fontSize: 20 }}>{d.vpsReportou ? "Sem medida" : "Sem relatório"}</div>}
            <div className="help">{vm ? <>{vm.ram !== null && `RAM ${vm.ram}%`}{vm.disco !== null && ` • disco ${vm.disco}%`} • backup {pb?.farol === "ok" ? "em dia ✔" : (d.vps.find((v) => v.item === "backup")?.nivel ?? "sem dados")}</> : "a VPS ainda não enviou CPU/RAM"}</div></div>
        </div>

        <div className="g g2">
          <div className="card lista" data-testid="atencao-agora"><div className="h2">⚠️ Precisa de atenção agora <span className="help">ordenado por urgência</span></div>
            {d.atencao.length === 0 && <div className="help" style={{ padding: "8px 0" }}>Nada pendente. 🎉</div>}
            {d.atencao.map((a, k) => (
              <div className="it" key={k}><span className={`ic ${IC[a.nivel][0]}`}>{IC[a.nivel][1]}</span><div><b>{a.titulo}</b><div className="help">{a.detalhe}</div></div><Link href={a.href} className="acao">{ACAO[a.href] ?? "Abrir ›"}</Link></div>
            ))}
          </div>
          <div className="card" data-testid="saude-numeros"><div className="h2">📶 Saúde dos números <span className="help">últimos 7 dias</span></div>
            <div className="barra" style={{ margin: "6px 0 8px" }}>
              <i style={{ width: `${(f.boa / totalSaude) * 100}%`, background: "#0e9f5a" }} /><i style={{ width: `${(f.atencao / totalSaude) * 100}%`, background: "#d99a00" }} />
              <i style={{ width: `${(f.ruim / totalSaude) * 100}%`, background: "#d92d3f" }} /><i style={{ width: `${(f.poucos / totalSaude) * 100}%`, background: "#aab6af" }} />
            </div>
            <div className="l2"><span><span className="chip ok">Boa</span></span><b>{f.boa} números</b></div>
            <div className="l2"><span><span className="chip at">Atenção</span></span><b>{f.atencao} números</b></div>
            <div className="l2"><span><span className="chip ruim">Ruim</span></span><b>{f.ruim} números</b></div>
            <div className="l2"><span><span className="chip cinza">Poucos dados</span></span><b>{f.poucos} números</b></div>
            {d.piores.length > 0 && <div className="help" style={{ marginTop: 8 }}><b>Piores agora:</b> {d.piores.map((p) => `${p.nome} • ${p.falhasPct}% falhas`).join(" • ")}</div>}
          </div>
        </div>

        <div className="g g3">
          <div className="card" data-testid="envios-24h"><div className="h2">📤 Envios nas últimas 24 h <span className="help">enviados (verde) • falhas (vermelho)</span></div>
            <div style={{ display: "flex", gap: 22, marginBottom: 2, flexWrap: "wrap" }}>
              <div><span className="num">{fmt(e.hoje)}</span> <span className="help">enviados hoje</span></div>
              <div><span className="num" style={{ color: "#9e1d2f" }}>{e.falhasHoje}</span> <span className="help">falhas ({pct1(e.taxaFalha)}%)</span></div>
              <div><span className="num" style={{ color: "#1f4fb4" }}>{fmt(e.fila)}</span> <span className="help">na fila</span></div>
              <div><span className="num">{e.bloqueios24h}</span> <span className="help">bloqueios 24h</span></div>
            </div>
            <div className="bars">{e.porHora.map((x, k) => (
              <div className="col" key={k} title={`${x.enviados} enviados • ${x.falhas} falhas`}><i style={{ height: `${(x.enviados / maxBarra) * 90}px` }} /><b style={{ height: `${Math.min(30, x.falhas * 4)}px` }} /></div>
            ))}</div>
            <div className="eixo">{eixo.map((t) => <span key={t}>{t}</span>)}<span>agora</span></div>
          </div>
          <div className="card" data-testid="receita-vendas"><div className="h2">💰 Receita e vendas</div>
            <div className="l2"><span>Receita do mês</span><b>{brl(fin.receitaMes)}</b></div>
            <div className="l2"><span>Pedidos hoje</span><b>{fin.pedidosHoje} <span className={`chip ${vsOntem >= 0 ? "ok" : "at"}`}>{vsOntem >= 0 ? "+" : ""}{vsOntem} vs ontem</span></b></div>
            <div className="l2"><span>Aguardando pagamento</span><b>{fin.pedidosAguardando} • {brl(fin.aReceber)}</b></div>
            <div className="l2"><span>Vencem em 7 dias</span><b>{fin.vencem7d} • {brl(fin.vencem7dValor)}</b></div>
            <div className="l2"><span>Cobrança automática falhou</span><b><span className={`chip ${fin.cobrancaFalhou ? "at" : "ok"}`}>{fin.cobrancaFalhou}</span></b></div>
            <div className="l2"><span>Despesas do mês</span><b>{brl(fin.despesaMes)}</b></div>
            <div className="l2"><span>Saldo do mês</span><b style={{ color: saldo >= 0 ? "#087a44" : "#9e1d2f" }}>{brl(saldo)}</b></div>
          </div>
          <div className="card" data-testid="contas-atividade"><div className="h2">👥 Contas e atividade</div>
            <div className="l2"><span>Online agora</span><b>{c.online} usuários</b></div>
            <div className="l2"><span>Empresas • Individuais</span><b>{c.empresas} • {c.individuais}</b></div>
            <div className="l2"><span>Novas contas (7 dias)</span><b>{c.novas7d}</b></div>
            <div className="l2"><span>Testes grátis (7 dias)</span><b>{c.testes}</b></div>
            <div className="l2"><span>Senha errada / bloqueios 24h</span><b>{c.senhasErradas24h} • <span className={`chip ${c.bloqueadas ? "at" : "ok"}`}>{c.bloqueadas} conta{c.bloqueadas === 1 ? "" : "s"}</span></b></div>
            <div className="l2"><span>Atendimentos de suporte abertos</span><b>{c.suporteAberto}</b></div>
            <div className="l2"><span>Leads (total) • hoje</span><b>{fmt(c.leadsTotal)} • {fmt(c.leadsHoje)}</b></div>
          </div>
        </div>

        <div className="g g2">
          <div className="card" data-testid="eventos"><div className="h2">🕒 Últimos alertas e eventos <span className="help">dos Logs</span></div>
            {d.eventos.length === 0 ? <div className="help" style={{ padding: "8px 0" }}>Nenhum evento recente.</div> : (
              <table><thead><tr><th style={{ width: 70 }}>Hora</th><th style={{ width: 90 }}>Tipo</th><th>Evento</th></tr></thead><tbody>
                {d.eventos.map((v, k) => { const [cl, tx] = TIPO[v.tipo] ?? ["cinza", v.tipo]; return <tr key={k}><td>{v.hora}</td><td><span className={`chip ${cl}`}>{tx}</span></td><td>{v.texto}</td></tr>; })}
              </tbody></table>
            )}</div>
          <div className="card" data-testid="empresas-saude"><div className="h2">🏢 Empresas e individuais <span className="help">as tabelas completas continuam abaixo</span></div>
            {d.empresasResumo.length === 0 ? <div className="help">Nenhuma empresa cadastrada ainda.</div> : (
              <table><thead><tr><th>Empresa</th><th>Usuários</th><th>Vence</th><th>Saúde</th></tr></thead><tbody>
                {d.empresasResumo.map((x) => <tr key={x.nome}><td><b>{x.nome}</b></td><td>{x.usuarios} / {x.limite}</td><td>{x.venceDias} d</td>
                  <td>{x.caidos ? <span className="chip ruim">{x.caidos} caído{x.caidos > 1 ? "s" : ""}</span> : x.venceDias <= 7 ? <span className="chip at">vence</span> : <span className="chip ok">ok</span>}</td></tr>)}
              </tbody></table>
            )}</div>
        </div>
      </div>
    </div>
  );
}
