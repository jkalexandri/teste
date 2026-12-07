// Dashboard do Super Admin — visão 1: Monitoramento da plataforma (decisão #325). Segue o tema claro/escuro do app.
import Link from "next/link";
import type { DadosMonitor } from "@/lib/monitor-plataforma";
import { COR_FAROL, brl, hora, rotuloEvento, usd } from "./monitor-comum";
import { Bolinha } from "@/components/app/StatusIA";
import type { Totais } from "@/lib/monitor-totais";

const chip = (fundo: string, cor: string) => ({ background: fundo, color: cor });
const NIVEL = { critico: { f: "#ffeef0", c: "#9e1d2f", i: "🔴" }, atencao: { f: "#fff7e0", c: "#8a5a00", i: "🟡" }, info: { f: "#e8f0ff", c: "#1f4fb4", i: "🔵" } } as const;

function Kpi({ titulo, farol, valor, sub, id }: { titulo: string; farol: "ok" | "atencao" | "critico"; valor: React.ReactNode; sub: React.ReactNode; id: string }) {
  return (
    <div className="card p-3" data-testid={id} data-farol={farol}>
      <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide" style={{ color: "var(--muted)" }}>
        <span className="inline-block w-2 h-2 rounded-full" style={{ background: COR_FAROL[farol] }} />{titulo}
      </div>
      <div className="text-[22px] font-extrabold leading-tight mt-1">{valor}</div>
      <div className="help mt-0.5">{sub}</div>
    </div>
  );
}
const Linha = ({ r, v }: { r: string; v: React.ReactNode }) => (
  <div className="flex justify-between gap-2 py-1.5 text-[12.5px]" style={{ borderTop: "1px solid var(--border)" }}><span>{r}</span><b>{v}</b></div>
);

export default function MonitorClaro({ d, totais }: { d: DadosMonitor; totais: Totais }) {
  const geral = d.contagemFarol.critico ? "critico" : d.contagemFarol.atencao ? "atencao" : "ok";
  const f = d.frota, i = d.ips, e = d.envios, fin = d.financeiro, c = d.contas;
  const maxBarra = Math.max(1, ...e.porHora.map((x) => x.enviados));
  const totalSaude = Math.max(1, f.boa + f.atencao + f.ruim + f.poucos);
  const resumo = d.atencao.length
    ? d.atencao.slice(0, 3).map((a) => a.titulo).join(" • ")
    : "Serviço 24/7, número da plataforma, IPs e WhatsApps estão normais.";
  return (
    <div className="space-y-3" data-testid="visao-monitoramento">
      <div className="card p-3 flex flex-wrap items-center gap-3" data-testid="farol-geral" data-farol={geral}
        style={{ background: geral === "ok" ? "#e3f6ec" : geral === "atencao" ? "#fff7e0" : "#ffeef0", color: "#101815", borderColor: COR_FAROL[geral] }}>
        <span className="inline-block w-4 h-4 rounded-full" style={{ background: COR_FAROL[geral], boxShadow: `0 0 0 6px ${COR_FAROL[geral]}33` }} />
        <div className="flex-1 min-w-[260px]">
          <b className="text-[16px]">{geral === "ok" ? "Tudo normal" : `Atenção: ${d.atencao.filter((a) => a.nivel !== "info").length || d.atencao.length} ${d.atencao.length === 1 ? "item precisa" : "itens precisam"} de você`}</b>
          <div className="text-[12px]" style={{ color: "#51615a" }}>{resumo}</div>
        </div>
        <span className="chip" style={chip("#ffeef0", "#9e1d2f")}>{d.contagemFarol.critico} crítico</span>
        <span className="chip" style={chip("#fff7e0", "#8a5a00")}>{d.contagemFarol.atencao} atenção</span>
        <span className="chip" style={chip("#e3f6ec", "#087a44")}>{d.contagemFarol.normal} normais</span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3" data-testid="kpis-saude">
        <Kpi id="kpi-servico" titulo="Serviço 24/7" farol={d.servico.noAr ? "ok" : "critico"} valor={d.servico.noAr ? "Online" : "Sem sinal"} sub={d.servico.uptime ? `uptime 30 dias: ${d.servico.uptime}` : "uptime: medindo"} />
        <Kpi id="kpi-plataforma" titulo="Nº da plataforma" farol={d.plataforma.status === "CONECTADO" ? "ok" : "atencao"} valor={d.plataforma.status === "CONECTADO" ? "Conectado" : "Desconectado"} sub="avisos e verificações" />
        <Kpi id="kpi-whatsapps" titulo="WhatsApps dos clientes" farol={f.caidos ? "atencao" : "ok"} valor={<>{f.conectados} <span className="text-[14px]" style={{ color: "var(--muted)" }}>/ {f.total}</span></>} sub={`${f.reconectando} reconectando • ${f.caidos} caídos • ${f.aguardandoIp} aguardando IP`} />
        <Kpi id="kpi-ips" titulo="IPs" farol={i.emQueda ? "critico" : f.aguardandoIp ? "atencao" : "ok"} valor={<>{i.ativos} <span className="text-[14px]" style={{ color: "var(--muted)" }}>ativos</span></>} sub={i.ativos ? <>{i.emQueda ? <b style={{ color: "#e5484d" }}>{i.emQueda} em queda • </b> : null}{i.vagasLivres} vagas livres • {f.emTroca} na troca</> : "usando o IP da VPS"} />
        <Kpi id="kpi-ia" titulo="Atendimento IA" farol={d.ia.pontos.some((p) => p.cor !== "VERDE") ? "atencao" : "ok"} valor={d.ia.pontos.some((p) => p.cor !== "VERDE") ? "Atenção" : "Normal"} sub={`${d.ia.respostasHoje} chamadas hoje • ${usd(d.ia.custoUsdHoje)}`} />
        <Kpi id="kpi-vps" titulo="VPS e backup" farol={d.pilulas.find((p) => p.nome === "VPS")?.farol === "critico" || d.pilulas.find((p) => p.nome === "Backup")?.farol === "critico" ? "critico" : d.pilulas.find((p) => p.nome === "VPS")?.farol === "atencao" || d.pilulas.find((p) => p.nome === "Backup")?.farol === "atencao" ? "atencao" : "ok"}
          valor={d.vpsMedidas && d.vpsMedidas.cpu !== null ? <>{d.vpsMedidas.cpu}% <span className="text-[14px]" style={{ color: "var(--muted)" }}>CPU</span></> : d.vpsReportou ? "Sem medida" : "Sem relatório"}
          sub={d.vpsMedidas ? [d.vpsMedidas.ram !== null && `RAM ${d.vpsMedidas.ram}%`, d.vpsMedidas.disco !== null && `disco ${d.vpsMedidas.disco}%`, `backup ${d.pilulas.find((p) => p.nome === "Backup")?.detalhe ?? "sem dados"}${d.pilulas.find((p) => p.nome === "Backup")?.farol === "ok" ? " ✔" : ""}`, `cópia externa ${d.pilulas.find((p) => p.nome === "Cópia externa")?.detalhe ?? "sem dados"}`, `certificado ${d.pilulas.find((p) => p.nome === "Certificado")?.detalhe ?? "sem dados"}`].filter(Boolean).join(" • ") : "a VPS ainda não enviou CPU/RAM"} />
      </div>

      <div className="grid xl:grid-cols-3 gap-3">
        <div className="card p-3" data-testid="atencao-agora">
          <h2 className="font-display font-bold text-[14px] mb-1">⚠️ Precisa de atenção agora <span className="help font-normal">ordenado por urgência</span></h2>
          {d.atencao.length === 0 && <p className="help py-2">Nada pendente. 🎉</p>}
          {d.atencao.map((a, k) => (
            <div key={k} className="flex items-start gap-2.5 py-2" style={{ borderTop: k ? "1px solid var(--border)" : undefined }}>
              <span className="w-[26px] h-[26px] rounded-lg grid place-items-center shrink-0 text-[13px]" style={{ background: NIVEL[a.nivel].f }}>{NIVEL[a.nivel].i}</span>
              <div className="flex-1"><b className="text-[13px]">{a.titulo}</b><div className="help">{a.detalhe}</div></div>
              <Link href={a.href} className="text-[11px] font-extrabold whitespace-nowrap" style={{ color: "#2563eb" }}>Abrir ›</Link>
            </div>
          ))}
        </div>
        <div className="card p-3" data-testid="ia-leds">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-display font-bold text-[14px] mb-1">🤖 Inteligência Artificial</h2>
            <Link href="/inteligencia-artificial" className="text-[12px] font-bold underline" style={{ color: "var(--primary)" }}>Ligar / desligar</Link>
          </div>
          {d.ia.pontos.map((p) => {
            const rot = p.cor === "VERDE" ? [p.texto, "#e3f6ec", "#087a44"] : p.cor === "AMARELO" ? [p.texto, "#fff7e0", "#8a5a00"] : [p.texto, "#ffeef0", "#9e1d2f"];
            return (
              <Link key={p.ponto} href="/inteligencia-artificial" data-testid={`ia-status-${p.ponto}`} data-cor={p.cor} className="flex justify-between items-center gap-2 py-1.5 text-[12.5px]" style={{ borderTop: "1px solid var(--border)" }}>
                <span className="flex items-center gap-2"><Bolinha cor={p.cor} tamanho={12} />{p.rotulo}</span>
                <span className="chip text-right" style={{ ...chip(rot[1]!, rot[2]!), maxWidth: "60%" }}>{rot[0]}</span>
              </Link>
            );
          })}
        </div>
        <div className="card p-3" data-testid="saude-numeros">
          <h2 className="font-display font-bold text-[14px] mb-1">📶 Saúde dos números <span className="help font-normal">7 dias</span></h2>
          <div className="flex h-[9px] rounded-md overflow-hidden my-2" style={{ background: "#e5ece8" }}>
            <i style={{ width: `${(f.boa / totalSaude) * 100}%`, background: "#0e9f5a" }} /><i style={{ width: `${(f.atencao / totalSaude) * 100}%`, background: "#d99a00" }} />
            <i style={{ width: `${(f.ruim / totalSaude) * 100}%`, background: "#d92d3f" }} /><i style={{ width: `${(f.poucos / totalSaude) * 100}%`, background: "#aab6af" }} />
          </div>
          <Linha r="Boa" v={f.boa} /><Linha r="Atenção" v={f.atencao} /><Linha r="Ruim" v={f.ruim} /><Linha r="Poucos dados" v={f.poucos} />
        </div>
      </div>

      <div className="grid xl:grid-cols-3 gap-3">
        <div className="card p-3" data-testid="envios-24h">
          <h2 className="font-display font-bold text-[14px]">📤 Envios nas últimas 24 h <span className="help font-normal block">verde = enviados • vermelho = falhas</span></h2>
          <div className="grid grid-cols-4 gap-x-2 my-1.5 text-[11.5px] leading-tight">
            <span className="block"><b className="block text-[22px]">{e.hoje.toLocaleString("pt-BR")}</b> enviados hoje</span>
            <span className="block"><b className="block text-[22px]" style={{ color: "#9e1d2f" }}>{e.falhasHoje}</b> falhas ({String(e.taxaFalha).replace(".", ",")}%)</span>
            <span className="block"><b className="block text-[22px]" style={{ color: "#2563eb" }}>{e.fila.toLocaleString("pt-BR")}</b> na fila</span>
            <span className="block"><b className="block text-[22px]">{e.bloqueios24h}</b> bloqueios 24h</span>
          </div>
          <div className="flex items-end gap-[5px] h-[105px] mt-1" style={{ borderBottom: "1px solid var(--border)" }}>
            {e.porHora.map((x, k) => (
              <div key={k} className="flex-1 flex flex-col justify-end items-center gap-px h-full" title={`${x.enviados} enviados • ${x.falhas} falhas`}>
                <i className="w-full rounded-t-[3px]" style={{ height: `${(x.enviados / maxBarra) * 90}px`, minHeight: x.enviados ? 2 : 0, background: "#0e9f5a", opacity: 0.85 }} />
                {x.falhas > 0 && <b className="w-full rounded-sm" style={{ height: `${Math.min(30, x.falhas * 4)}px`, background: "#d92d3f" }} />}
              </div>
            ))}
          </div>
          <div className="flex justify-between text-[10px] mt-0.5" style={{ color: "var(--muted)" }}><span>há 24 h</span><span>há 12 h</span><span>agora</span></div>
        </div>
        <div className="card p-3" data-testid="receita-vendas">
          <h2 className="font-display font-bold text-[14px] mb-1">💰 Receita e vendas</h2>
          <Linha r="Receita do mês" v={brl(fin.receitaMes)} /><Linha r="Pedidos hoje" v={fin.pedidosHoje} />
          <Linha r="Aguardando pagamento" v={`${fin.pedidosAguardando} • ${brl(fin.aReceber)}`} /><Linha r="Vencem em 7 dias" v={`${fin.vencem7d} • ${brl(fin.vencem7dValor)}`} />
          <Linha r="Cobrança automática falhou" v={fin.cobrancaFalhou} /><Linha r="Despesas do mês" v={brl(fin.despesaMes)} />
          <Linha r="Saldo do mês" v={<span style={{ color: fin.receitaMes - fin.despesaMes >= 0 ? "#087a44" : "#9e1d2f" }}>{brl(fin.receitaMes - fin.despesaMes)}</span>} />
        </div>
        <div className="card p-3" data-testid="contas-atividade">
          <h2 className="font-display font-bold text-[14px] mb-1">👥 Contas e atividade</h2>
          <Linha r="Online agora" v={`${c.online} usuários`} /><Linha r="Empresas • Individuais" v={`${c.empresas} • ${c.individuais}`} />
          <Linha r="Novas contas (7 dias)" v={c.novas7d} /><Linha r="Testes grátis (7 dias)" v={c.testes} />
          <Linha r="Senhas erradas 24 h • bloqueios" v={`${c.senhasErradas24h} • ${c.bloqueadas}`} /><Linha r="Suporte aberto" v={c.suporteAberto} />
          <Linha r="Leads (total) • hoje" v={`${c.leadsTotal.toLocaleString("pt-BR")} • ${c.leadsHoje}`} />
        </div>
      </div>

      <div className="card p-3" data-testid="totais-plataforma">
        <h2 className="font-display font-bold text-[14px] mb-2">📊 Totais da plataforma <span className="help font-normal">acumulado, com o movimento de hoje</span></h2>
        {/* Tiles 4×2: ícone grande, número, rótulo e o movimento de hoje à direita */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
          {([
            ["🏢", "Empresas", totais.empresas, String(totais.empresasAtivas), "ativas", totais.empresasAtivas ? "v" : "c", "#e3f6ec"],
            ["👤", "Usuários Individuais", totais.individuais, `${totais.individuaisNovos7d ? "+" : ""}${totais.individuaisNovos7d}`, "em 7 dias", totais.individuaisNovos7d ? "v" : "c", "#e8f0ff"],
            ["📇", "Leads", totais.leads.toLocaleString("pt-BR"), `${totais.leadsHoje ? "+" : ""}${totais.leadsHoje}`, "hoje", totais.leadsHoje ? "v" : "c", "#e3f6ec"],
            ["📣", "Campanhas", totais.campanhas, String(totais.campanhasEmAndamento), "em andamento", totais.campanhasEmAndamento ? "b" : "c", "#e8f0ff"],
            ["📤", "Enviados", totais.enviados.toLocaleString("pt-BR"), `${totais.enviadosHoje ? "+" : ""}${totais.enviadosHoje.toLocaleString("pt-BR")}`, "hoje", totais.enviadosHoje ? "v" : "c", "#e3f6ec"],
            ["⏳", "Em fila", totais.fila.toLocaleString("pt-BR"), totais.fila.toLocaleString("pt-BR"), "agora", totais.fila ? "a" : "c", "#fff7e0"],
            ["🚫", "Bloqueados 24h", totais.bloqueados24h, String(totais.bloqueados24h), "hoje", "c", "#ffeef0"],
            ["🎯", "Qualificados pela IA", totais.qualificados, `${totais.qualificadosHoje ? "+" : ""}${totais.qualificadosHoje}`, "hoje", totais.qualificadosHoje ? "v" : "c", "#e8f0ff"],
          ] as const).map(([ic, r, n, h1, h2, tom, fundo], k) => {
            const cores = { v: ["#e3f6ec", "#087a44"], a: ["#fff7e0", "#8a5a00"], b: ["#e8f0ff", "#1f4fb4"], c: ["#eef2f0", "#51615a"] }[tom]!;
            return (
              <div key={r} data-testid={`total-${k}`} className="flex items-center gap-3 rounded-[12px] px-3 py-2.5" style={{ border: "1px solid var(--border)", background: "var(--surface)" }}>
                <div className="w-[38px] h-[38px] rounded-[11px] grid place-items-center text-[18px] shrink-0" style={{ background: fundo }}>{ic}</div>
                <div className="min-w-0">
                  <div className="text-[24px] font-extrabold leading-none">{n}</div>
                  <div className="text-[12px] font-semibold mt-0.5" style={{ color: "var(--muted)" }}>{r}</div>
                </div>
                <div className="ml-auto text-right rounded-[10px] px-2 py-0.5 text-[11px] font-extrabold leading-tight" style={{ background: cores[0], color: cores[1] }}>
                  <b className="block text-[14px]">{h1}</b>{h2}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="card p-3" data-testid="eventos">
        <h2 className="font-display font-bold text-[14px] mb-1">🕒 Últimos eventos <span className="help font-normal">dos Logs</span></h2>
        {d.eventos.length === 0 ? <p className="help py-2">Nenhum evento recente.</p> : (
          <table><thead><tr><th style={{ width: 70 }}>Hora</th><th style={{ width: 110 }}>Tipo</th><th>Evento</th></tr></thead><tbody>
            {d.eventos.map((v, k) => <tr key={k}><td>{v.hora}</td><td><span className="chip" style={{ background: `${(rotuloEvento[v.tipo] ?? { cor: "#6b7a72" }).cor}22`, color: (rotuloEvento[v.tipo] ?? { cor: "#6b7a72" }).cor }}>{(rotuloEvento[v.tipo] ?? { texto: v.tipo }).texto}</span></td><td>{v.texto}</td></tr>)}
          </tbody></table>
        )}
      </div>
      <p className="help"><span className="ao-vivo-ponto" />Ao vivo • atualizado às {hora(d.geradoEm)} • atualiza sozinho a cada 2 s.</p>
    </div>
  );
}
