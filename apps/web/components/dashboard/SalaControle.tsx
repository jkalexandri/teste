// Dashboard do Super Admin — visão 2: "Sala de controle" (escura). Visual idêntico à prévia aprovada
// (docs/previas/dashboard-super-sala-controle-preview.html), com dados reais; o CSS está em sala-controle.css.
import Link from "next/link";
import type { DadosMonitor } from "@/lib/monitor-plataforma";
import { Spark, brl, brlUsd, hora } from "./monitor-comum";
import "./sala-controle.css";

const C = { g: "#2ee59d", y: "#f5b83d", r: "#ff5c6c", bl: "#4aa3ff", m: "#8fa89c", b: "#1f3329", t: "#e8f3ee" };
const TIPO: Record<string, [string, string]> = { WHATSAPP: ["at", "WhatsApp"], PAGAMENTOS: ["az", "Pgto"], SENHA: ["at", "Segurança"] };
const AL = { critico: ["r", "🔴"], atencao: ["y", "🟡"], info: ["b", "🔵"] } as const;
const fmt = (n: number) => n.toLocaleString("pt-BR");
const cor = (f: "ok" | "atencao" | "critico") => (f === "critico" ? "r" : f === "atencao" ? "y" : "");

/** Rosca da frota (mesmas medidas da prévia: raio 52, traço 16). */
function Rosca({ partes, total }: { partes: { v: number; c: string }[]; total: number }) {
  const R = 52, L = 2 * Math.PI * R; let off = 0;
  const soma = Math.max(1, partes.reduce((a, p) => a + p.v, 0));
  return (
    <svg width="140" height="140" viewBox="0 0 140 140" aria-hidden>
      <circle r={R} cx={70} cy={70} fill="none" stroke={C.b} strokeWidth={16} />
      {partes.map((p, k) => { const len = (L * p.v) / soma; const el = <circle key={k} r={R} cx={70} cy={70} fill="none" stroke={p.c} strokeWidth={16} strokeDasharray={`${len.toFixed(1)} ${(L - len).toFixed(1)}`} strokeDashoffset={-off} transform="rotate(-90 70 70)" />; off += len; return el; })}
      <text x={70} y={66} textAnchor="middle" fill={C.t} fontSize={26} fontWeight={800}>{total}</text>
      <text x={70} y={84} textAnchor="middle" fill={C.m} fontSize={11}>números</text>
    </svg>
  );
}

export default function SalaControle({ d }: { d: DadosMonitor }) {
  const f = d.frota, i = d.ips, e = d.envios, fin = d.financeiro, c = d.contas;
  const custoIa = d.cotacaoDolar ? brl(Math.round(d.ia.custoUsdHoje * d.cotacaoDolar * 100)) : brlUsd(d.ia.custoUsdHoje);
  const saldo = fin.receitaMes - fin.despesaMes;
  const lucroPct = fin.receitaMes > 0 ? Math.max(0, Math.min(100, Math.round((saldo / fin.receitaMes) * 100))) : 0;
  const noMapa = (x: DadosMonitor["ips"]["lista"][number]) => (x.estado === "queda" ? C.r : x.estado === "atencao" || x.usadas >= x.vagas ? C.y : C.g);
  const normais = i.lista.filter((x) => noMapa(x) === C.g).length, lotados = i.lista.filter((x) => noMapa(x) === C.y).length;
  return (
    <div className="m2" data-testid="visao-sala">
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
        <div><div className="kick">SUPER ADMIN • DASHBOARD</div><h1>Sala de controle</h1></div>
        <div className="m">● ao vivo • atualiza a cada 5 s • {hora(d.geradoEm)}</div>
      </div>

      <div className="pills" data-testid="pilulas">
        {d.pilulas.map((p) => (
          <span key={p.nome} className="pill" data-farol={p.farol}><i className={cor(p.farol)} />{p.nome} <small>{p.nome === "Serviço 24/7" && d.servico.uptime ? `${p.detalhe} • ${d.servico.uptime} em 30 d` : p.detalhe}</small></span>
        ))}
      </div>

      <div className="g g3m" style={{ gridTemplateColumns: "1.25fr 1fr 1fr" }}>
        <div className="card" data-testid="frota"><div className="h2">Frota de WhatsApps dos clientes</div>
          <div style={{ display: "flex", gap: 22, alignItems: "center" }}>
            <Rosca total={f.total} partes={[{ v: f.conectados, c: C.g }, { v: f.reconectando, c: C.bl }, { v: f.caidos, c: C.r }, { v: f.aguardandoIp + f.emTroca, c: C.y }]} />
            <div className="leg" style={{ flex: 1 }}>
              <div><span><i style={{ background: C.g }} />Conectados</span><b>{f.conectados}</b></div>
              <div><span><i style={{ background: C.bl }} />Reconectando</span><b>{f.reconectando}</b></div>
              <div><span><i style={{ background: C.r }} />Caídos</span><b>{f.caidos}</b></div>
              <div><span><i style={{ background: C.y }} />Aguardando IP</span><b>{f.aguardandoIp + f.emTroca}</b></div>
              <div className="m" style={{ borderTop: `1px solid ${C.b}`, paddingTop: 6 }}><span>Boa saúde</span><b style={{ color: C.t }}>{f.boa}</b></div>
              <div className="m"><span>Atenção / Ruim</span><b style={{ color: C.t }}>{f.atencao} / {f.ruim}</b></div>
            </div>
          </div>
        </div>
        <div className="card" style={{ gridColumn: "span 2" }} data-testid="mapa-ips"><div className="h2">Mapa de IPs <span className="m" style={{ textTransform: "none", fontWeight: 600 }}>• cada quadro é um IP e suas vagas usadas</span></div>
          {i.lista.length === 0 ? <div className="m">Nenhum IP cadastrado: os números usam o IP da VPS. <Link href="/ips" style={{ color: C.bl }}>Cadastrar IPs ›</Link></div> : (
            <div className="ipg">{i.lista.map((x) => (
              <div className="ipc" key={x.id} title={x.endereco} style={{ borderColor: noMapa(x) }}><span style={{ background: noMapa(x) }} /><b>{x.usadas}/{x.vagas}</b></div>
            ))}</div>
          )}
          <div style={{ display: "flex", gap: 16, marginTop: 9, flexWrap: "wrap" }} className="m">
            <span><span className="chip ok">{normais}</span> normais</span><span><span className="chip at">{lotados}</span> lotados/sem teste</span>
            <span><span className="chip ruim">{i.emQueda}</span> em queda • {f.emTroca} números na fila de troca</span>
            <span style={{ marginLeft: "auto" }}>vagas livres: <b style={{ color: C.t }}>{i.vagasLivres}</b>{i.faltam > 0 && <> • faltam <b style={{ color: C.r }}>{i.faltam}</b></>}</span>
          </div>
        </div>
      </div>

      <div className="g6" data-testid="tendencias">
        {[
          { t: "Enviados hoje", v: fmt(e.hoje), s: d.tendencias.enviados, c: C.g },
          { t: "Falhas (taxa)", v: `${String(e.taxaFalha).replace(".", ",")}%`, s: d.tendencias.falhas, c: C.r, vc: C.r },
          { t: "Fila de envios", v: fmt(e.fila), s: d.tendencias.fila, c: C.bl },
          { t: "Usuários online", v: String(c.online), s: d.tendencias.online, c: C.g },
          { t: "Respostas da IA", v: fmt(d.ia.respostasHoje), s: d.tendencias.iaRespostas, c: C.y },
          { t: "Custo da IA hoje", v: custoIa, s: d.tendencias.iaCusto, c: C.y },
        ].map((k) => (
          <div className="card" key={k.t}><div className="m">{k.t}</div><div className="sp"><span className="num" style={k.vc ? { color: k.vc } : undefined}>{k.v}</span><Spark valores={k.s} cor={k.c} w={150} h={34} /></div></div>
        ))}
      </div>

      <div className="g g3m" style={{ gridTemplateColumns: "1fr 1fr 1fr" }}>
        <div className="card" data-testid="atencao-agora"><div className="h2">Precisa de você agora</div>
          {d.atencao.length === 0 && <div className="m">Nada pendente.</div>}
          {d.atencao.map((a, k) => <Link key={k} href={a.href} className={`alerta ${AL[a.nivel][0]}`}><b>{AL[a.nivel][1]} {a.titulo}</b>{a.detalhe}</Link>)}
        </div>
        <div className="card feed" data-testid="feed"><div className="h2">Feed ao vivo</div>
          {d.eventos.length === 0 && <div className="m">Nenhum evento recente.</div>}
          {d.eventos.map((v, k) => { const [cl, tx] = TIPO[v.tipo] ?? ["cz", v.tipo]; return <div className="it" key={k}><time>{v.hora}</time><div><span className={`chip ${cl}`}>{tx}</span> {v.texto}</div></div>; })}
        </div>
        <div className="card" data-testid="seguranca"><div className="h2">Segurança e crescimento</div>
          <div className="leg">
            <div><span>Senhas erradas 24 h</span><b>{c.senhasErradas24h}</b></div><div><span>Contas bloqueadas</span><b>{c.bloqueadas}</b></div><div><span>Suporte aberto</span><b>{c.suporteAberto}</b></div>
            <div style={{ borderTop: `1px solid ${C.b}`, paddingTop: 6 }}><span>Empresas • Individuais</span><b>{c.empresas} • {c.individuais}</b></div>
            <div><span>Novas contas (7 dias)</span><b>{c.novas7d}</b></div><div><span>Testes grátis (7 dias)</span><b>{c.testes}</b></div><div><span>Leads (total) • hoje</span><b>{fmt(c.leadsTotal)} • {fmt(c.leadsHoje)}</b></div>
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 12 }} data-testid="financeiro-mes"><div className="h2">Financeiro do mês</div>
        <div className="fin">
          <div><div className="m">Receita</div><div className="num" style={{ fontSize: 22 }}>{brl(fin.receitaMes)}</div></div>
          <div><div className="m">Despesas</div><div className="num" style={{ fontSize: 22 }}>{brl(fin.despesaMes)}</div></div>
          <div><div className="m">Saldo do mês</div><div className="num" style={{ fontSize: 22, color: saldo >= 0 ? C.g : C.r }}>{brl(saldo)}</div></div>
          <div><div className="m">A receber ({fin.pedidosAguardando} pedido{fin.pedidosAguardando === 1 ? "" : "s"})</div><div className="num" style={{ fontSize: 22 }}>{brl(fin.aReceber)}</div></div>
          <div><div className="m">Vencem em 7 dias</div><div className="num" style={{ fontSize: 22 }}>{fin.vencem7d} <span className="m">{brl(fin.vencem7dValor)}</span></div></div>
          <div><div className="m">Cobrança automática falhou</div><div className="num" style={{ fontSize: 22, color: fin.cobrancaFalhou ? C.y : C.t }}>{fin.cobrancaFalhou}</div></div>
        </div>
        <div className="barra"><i style={{ width: `${lucroPct}%`, background: C.g }} /><i style={{ width: `${100 - lucroPct}%`, background: C.y }} /></div>
        <div className="m" style={{ marginTop: 4 }}>{fin.receitaMes > 0 ? `${lucroPct}% da receita é lucro • despesas do mês ${brl(fin.despesaMes)}` : "sem receita registrada neste mês"}</div>
      </div>
      <div className="m" style={{ marginTop: 12 }}>As tabelas de empresas e individuais continuam abaixo desta tela, como hoje.</div>
    </div>
  );
}
