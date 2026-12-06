// Dashboard do Super Admin — visão 2: Sala de controle, sempre em tema escuro (decisão #325).
import Link from "next/link";
import type { DadosMonitor } from "@/lib/monitor-plataforma";
import { Spark, brl, hora, rotuloEvento, usd } from "./monitor-comum";

const C = { g: "#2ee59d", y: "#f5b83d", r: "#ff5c6c", bl: "#4aa3ff", m: "#8fa89c", s: "#0e1815", s2: "#13221d", b: "#1f3329", t: "#e8f3ee" };
const luz = { ok: C.g, atencao: C.y, critico: C.r } as const;
const cartao = { background: C.s, border: `1px solid ${C.b}`, borderRadius: 14, padding: "13px 15px" } as const;
const titulo = { fontSize: 13, fontWeight: 800, letterSpacing: ".3px", textTransform: "uppercase", color: C.m, margin: "0 0 8px" } as const;

function Rosca({ partes, total }: { partes: { v: number; c: string }[]; total: number }) {
  const R = 52, L = 2 * Math.PI * R; let off = 0;
  const soma = Math.max(1, partes.reduce((a, p) => a + p.v, 0));
  return (
    <svg width={140} height={140} viewBox="0 0 140 140" aria-hidden>
      <circle r={R} cx={70} cy={70} fill="none" stroke={C.b} strokeWidth={16} />
      {partes.map((p, k) => { const len = (L * p.v) / soma; const el = <circle key={k} r={R} cx={70} cy={70} fill="none" stroke={p.c} strokeWidth={16} strokeDasharray={`${len} ${L - len}`} strokeDashoffset={-off} transform="rotate(-90 70 70)" />; off += len; return el; })}
      <text x={70} y={66} textAnchor="middle" fill={C.t} fontSize={26} fontWeight={800}>{total}</text>
      <text x={70} y={84} textAnchor="middle" fill={C.m} fontSize={11}>números</text>
    </svg>
  );
}
const Par = ({ r, v, cor }: { r: React.ReactNode; v: React.ReactNode; cor?: string }) => (
  <div style={{ display: "flex", justifyContent: "space-between", gap: 14, fontSize: 12.5, padding: "3px 0" }}><span>{r}</span><b style={{ color: cor ?? C.t }}>{v}</b></div>
);
const Chip = ({ cor, fundo, children }: { cor: string; fundo: string; children: React.ReactNode }) => <span style={{ background: fundo, color: cor, borderRadius: 999, padding: "2px 9px", fontSize: 11, fontWeight: 800 }}>{children}</span>;

export default function SalaControle({ d }: { d: DadosMonitor }) {
  const f = d.frota, i = d.ips, e = d.envios, fin = d.financeiro, c = d.contas;
  const iaAtencao = d.ia.pontos.some((p) => p.cor !== "VERDE");
  const pilulas = [...d.pilulas,
    { nome: "Uptime 30 d", farol: "ok" as const, detalhe: d.servico.uptime ?? "medindo" },
  ];
  const alerta = { critico: { f: "#2a0f16", b: "#5a1f2c", i: "🔴" }, atencao: { f: "#2a220b", b: "#5a4713", i: "🟡" }, info: { f: "#0d2036", b: "#1c4469", i: "🔵" } } as const;
  return (
    <div style={{ background: "#070d0b", color: C.t, borderRadius: 18, padding: 16, backgroundImage: "radial-gradient(circle at 80% -10%,#0f3a2a 0,transparent 45%)" }} data-testid="visao-sala">
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }} data-testid="pilulas">
        {pilulas.map((p) => (
          <span key={p.nome} style={{ display: "flex", alignItems: "center", gap: 7, background: C.s, border: `1px solid ${C.b}`, borderRadius: 999, padding: "6px 13px", fontSize: 12.5, fontWeight: 700 }} data-farol={p.farol}>
            <i style={{ width: 9, height: 9, borderRadius: "50%", background: luz[p.farol], boxShadow: `0 0 8px ${luz[p.farol]}` }} />{p.nome} <small style={{ color: C.m, fontWeight: 600 }}>{p.detalhe}</small>
          </span>
        ))}
      </div>

      <div style={{ display: "grid", gap: 12, marginTop: 12, gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))" }}>
        <div style={cartao} data-testid="frota">
          <h3 style={titulo}>Frota de WhatsApps dos clientes</h3>
          <div style={{ display: "flex", gap: 22, alignItems: "center" }}>
            <Rosca total={f.total} partes={[{ v: f.conectados, c: C.g }, { v: f.reconectando, c: C.bl }, { v: f.caidos, c: C.r }, { v: f.aguardandoIp + f.emTroca, c: C.y }]} />
            <div style={{ flex: 1 }}>
              <Par r={<><span style={{ color: C.g }}>■</span> Conectados</>} v={f.conectados} /><Par r={<><span style={{ color: C.bl }}>■</span> Reconectando</>} v={f.reconectando} />
              <Par r={<><span style={{ color: C.r }}>■</span> Caídos</>} v={f.caidos} /><Par r={<><span style={{ color: C.y }}>■</span> Aguardando IP / troca</>} v={f.aguardandoIp + f.emTroca} />
              <div style={{ borderTop: `1px solid ${C.b}`, marginTop: 6, paddingTop: 6, color: C.m }}><Par r="Saúde Boa" v={f.boa} /><Par r="Atenção / Ruim" v={`${f.atencao} / ${f.ruim}`} /></div>
            </div>
          </div>
        </div>
        <div style={{ ...cartao, gridColumn: "span 2" }} data-testid="mapa-ips">
          <h3 style={titulo}>Mapa de IPs <span style={{ textTransform: "none", fontWeight: 600 }}>• cada quadro é um IP e suas vagas usadas</span></h3>
          {i.lista.length === 0 ? <p style={{ color: C.m, fontSize: 12.5 }}>Nenhum IP cadastrado: os números usam o IP da VPS. <Link href="/ips" style={{ color: C.bl }}>Cadastrar IPs ›</Link></p> : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(92px,1fr))", gap: 7 }}>
              {i.lista.map((p) => { const cor = p.estado === "queda" ? C.r : p.estado === "atencao" || p.usadas >= p.vagas ? C.y : C.g; return (
                <div key={p.id} title={p.endereco} style={{ border: `1.5px solid ${cor}`, borderRadius: 9, padding: "6px 7px", display: "flex", alignItems: "center", gap: 6, background: C.s2, fontSize: 12 }}>
                  <span style={{ width: 8, height: 8, borderRadius: "50%", background: cor }} /><b>{p.usadas}/{p.vagas}</b><small style={{ color: C.m, overflow: "hidden", textOverflow: "ellipsis" }}>{p.endereco.split(".").slice(-2).join(".")}</small>
                </div>); })}
            </div>
          )}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 16, marginTop: 9, color: C.m, fontSize: 12 }}>
            <span><Chip fundo="#0d3a29" cor={C.g}>{i.lista.filter((x) => x.estado === "ok" && x.usadas < x.vagas).length}</Chip> com vaga</span>
            <span><Chip fundo="#3b2f0c" cor={C.y}>{i.lista.filter((x) => x.estado === "atencao" || (x.estado === "ok" && x.usadas >= x.vagas)).length}</Chip> lotados / sem teste</span>
            <span><Chip fundo="#431620" cor={C.r}>{i.emQueda}</Chip> em queda • {f.emTroca} na fila de troca</span>
            <span style={{ marginLeft: "auto" }}>vagas livres: <b style={{ color: C.t }}>{i.vagasLivres}</b>{i.faltam > 0 && <> • faltam <b style={{ color: C.r }}>{i.faltam}</b></>}</span>
          </div>
        </div>
      </div>

      <div style={{ display: "grid", gap: 12, marginTop: 12, gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))" }} data-testid="tendencias">
        {[
          { t: "Enviados hoje", v: e.hoje.toLocaleString("pt-BR"), s: d.tendencias.enviados, c: C.g },
          { t: "Falhas (taxa)", v: `${String(e.taxaFalha).replace(".", ",")}%`, s: d.tendencias.falhas, c: C.r, vc: C.r },
          { t: "Fila de envios", v: e.fila.toLocaleString("pt-BR"), s: d.tendencias.fila, c: C.bl },
          { t: "Usuários online", v: String(c.online), s: d.tendencias.online, c: C.g },
          { t: "Chamadas da IA (12 h)", v: String(d.ia.respostasHoje), s: d.tendencias.iaRespostas, c: C.y },
          { t: "Custo da IA hoje", v: usd(d.ia.custoUsdHoje), s: d.tendencias.iaCusto, c: C.y },
        ].map((k) => (
          <div key={k.t} style={cartao}><div style={{ color: C.m, fontSize: 12 }}>{k.t}</div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 8 }}><span style={{ fontSize: 21, fontWeight: 800, color: k.vc ?? C.t, whiteSpace: "nowrap" }}>{k.v}</span><Spark valores={k.s} cor={k.c} w={80} /></div></div>
        ))}
      </div>

      <div style={{ display: "grid", gap: 12, marginTop: 12, gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))" }}>
        <div style={cartao} data-testid="atencao-agora"><h3 style={titulo}>Precisa de você agora</h3>
          {d.atencao.length === 0 && <p style={{ color: C.m, fontSize: 12.5 }}>Nada pendente.</p>}
          {d.atencao.map((a, k) => (
            <Link key={k} href={a.href} style={{ display: "block", borderRadius: 10, padding: "9px 11px", marginBottom: 7, fontSize: 12.5, background: alerta[a.nivel].f, border: `1px solid ${alerta[a.nivel].b}`, color: C.t }}>
              <b style={{ display: "block", fontSize: 13 }}>{alerta[a.nivel].i} {a.titulo}</b>{a.detalhe}
            </Link>
          ))}
        </div>
        <div style={cartao} data-testid="feed"><h3 style={titulo}>Feed ao vivo</h3>
          {d.eventos.length === 0 && <p style={{ color: C.m, fontSize: 12.5 }}>Nenhum evento recente.</p>}
          {d.eventos.map((v, k) => (
            <div key={k} style={{ display: "flex", gap: 9, padding: "8px 0", borderTop: k ? `1px solid ${C.b}` : undefined, fontSize: 12.5 }}>
              <time style={{ color: C.m, width: 40, flex: "none", fontSize: 11.5 }}>{v.hora}</time>
              <div><Chip fundo={`${(rotuloEvento[v.tipo] ?? { cor: "#6b7a72" }).cor}33`} cor={(rotuloEvento[v.tipo] ?? { cor: "#8fa89c" }).cor}>{(rotuloEvento[v.tipo] ?? { texto: v.tipo }).texto}</Chip> {v.texto}</div>
            </div>
          ))}
        </div>
        <div style={cartao} data-testid="seguranca"><h3 style={titulo}>Segurança e crescimento</h3>
          <Par r="Senhas erradas 24 h" v={c.senhasErradas24h} /><Par r="Contas bloqueadas" v={c.bloqueadas} /><Par r="Suporte aberto" v={c.suporteAberto} />
          <div style={{ borderTop: `1px solid ${C.b}`, marginTop: 6, paddingTop: 6 }}>
            <Par r="Empresas • Individuais" v={`${c.empresas} • ${c.individuais}`} /><Par r="Novas contas (7 dias)" v={c.novas7d} /><Par r="Testes grátis (7 dias)" v={c.testes} /><Par r="Leads (total) • hoje" v={`${c.leadsTotal.toLocaleString("pt-BR")} • ${c.leadsHoje}`} />
          </div>
          <div style={{ borderTop: `1px solid ${C.b}`, marginTop: 6, paddingTop: 6 }}><Par r="Atendimento IA" v={iaAtencao ? "Atenção" : "Normal"} cor={iaAtencao ? C.y : C.g} /></div>
        </div>
      </div>

      <div style={{ ...cartao, marginTop: 12 }} data-testid="financeiro-mes">
        <h3 style={titulo}>Financeiro do mês</h3>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12 }}>
          {[["Receita", brl(fin.receitaMes), C.t], ["Despesas", brl(fin.despesaMes), C.t], ["Saldo do mês", brl(fin.receitaMes - fin.despesaMes), fin.receitaMes - fin.despesaMes >= 0 ? C.g : C.r],
            ["A receber", `${fin.pedidosAguardando} • ${brl(fin.aReceber)}`, C.t], ["Vencem em 7 dias", `${fin.vencem7d} • ${brl(fin.vencem7dValor)}`, C.t], ["Cobrança automática falhou", String(fin.cobrancaFalhou), fin.cobrancaFalhou ? C.y : C.t]].map(([r, v, cor]) => (
            <div key={r}><div style={{ color: C.m, fontSize: 12 }}>{r}</div><div style={{ fontSize: 20, fontWeight: 800, color: cor }}>{v}</div></div>
          ))}
        </div>
      </div>
      <p style={{ color: C.m, fontSize: 12, marginTop: 10 }}>● ao vivo • atualizado às {hora(d.geradoEm)} • atualiza a cada 5 s</p>
    </div>
  );
}
