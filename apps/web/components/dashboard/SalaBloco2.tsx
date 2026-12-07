// Sala de controle — segundo bloco "Operação detalhada" (decisão #329). Usa as mesmas variáveis de cor (--sc-*) da Sala,
// então segue o tema claro/escuro do app. Prévia aprovada: docs/previas/dashboard-sala-bloco2-preview.html
import type { Bloco2 } from "@/lib/monitor-bloco2";
import { brl, usd, quandoCurto } from "./monitor-comum";

const cartao = { background: "var(--sc-s)", border: "1px solid var(--sc-b)", borderRadius: 14, padding: "13px 15px", minWidth: 0 } as const;
const titulo = { fontSize: 13, fontWeight: 800, letterSpacing: ".3px", textTransform: "uppercase", color: "var(--sc-m)", margin: "0 0 8px" } as const;
const sub = { textTransform: "none", fontWeight: 600 } as const;
const nivelChip: Record<string, [string, string, string]> = { ok: ["var(--sc-ok)", "var(--sc-g)", "em dia"], aviso: ["var(--sc-at)", "var(--sc-y)", "atenção"], critico: ["var(--sc-ruim)", "var(--sc-r)", "crítico"], "sem dados": ["var(--sc-s2)", "var(--sc-m)", "sem dados"] };
const fmt = (n: number) => n.toLocaleString("pt-BR");
const pct = (n: number) => `${String(n).replace(".", ",")}%`;

const Chip = ({ fundo, cor, children }: { fundo: string; cor: string; children: React.ReactNode }) => <span style={{ background: fundo, color: cor, borderRadius: 999, padding: "2px 9px", fontSize: 11, fontWeight: 800 }}>{children}</span>;
const L = ({ r, v, topo = true }: { r: React.ReactNode; v: React.ReactNode; topo?: boolean }) => (
  <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 12.5, padding: "5px 0", borderTop: topo ? "1px solid var(--sc-b)" : undefined }}><span>{r}</span><b style={{ textAlign: "right" }}>{v}</b></div>
);
/** Certificado: "48 dias • vence 12/02". */
const vencimento = (iso: string) => {
  const d = new Date(iso);
  return `${Math.ceil((d.getTime() - Date.now()) / 86400_000)} dias • vence ${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" })}`;
};
const dur = (min: number | null) => (min === null ? "—" : min < 60 ? `${min} min` : min < 1440 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${Math.floor(min / 1440)} d ${Math.floor((min % 1440) / 60)} h`);

export default function SalaBloco2({ b, cotacao }: { b: Bloco2; cotacao: number | null }) {
  const c = b.campanhas, r = b.respostas, v = b.vps, disp = b.disponibilidade, ct = b.contas;
  const custo = (v: number) => (cotacao ? brl(Math.round(v * cotacao * 100)) : usd(v));
  const cor = (x: number | null) => (x === null ? "var(--sc-b)" : x >= 99.5 ? "var(--sc-g)" : x >= 95 ? "var(--sc-y)" : "var(--sc-r)");
  return (
    <section data-testid="bloco-operacao" style={{ marginTop: 16 }}>
      <h2 style={{ fontSize: 17, fontWeight: 800, margin: "0 0 2px" }}>Operação detalhada <span style={{ color: "var(--sc-m)", fontSize: 12, fontWeight: 600 }}>• ao vivo</span></h2>

      <div style={{ display: "grid", gap: 12, marginTop: 10, gridTemplateColumns: "repeat(auto-fit,minmax(250px,1fr))" }}>
        <div style={cartao} data-testid="op-campanhas"><h3 style={titulo}>Campanhas agora</h3>
          <div style={{ display: "flex", gap: 18 }}>
            {([["em andamento", c.andamento, "var(--sc-g)"], ["pausadas", c.pausadas, "var(--sc-y)"], ["agendadas", c.agendadas, "var(--sc-bl)"]] as const).map(([t, n, cl]) => (
              <div key={t}><span style={{ fontSize: 24, fontWeight: 800, color: cl }}>{n}</span><div style={{ fontSize: 12, color: "var(--sc-m)" }}>{t}</div></div>
            ))}
          </div>
          <div style={{ marginTop: 8 }}>
            <L r="Disparando agora (10 min)" v={`${c.numerosDisparando} número${c.numerosDisparando === 1 ? "" : "s"}`} />
            <L r="Maior fila" v={c.maiorFila ? `${c.maiorFila.assunto.slice(0, 22)} • ${fmt(c.maiorFila.pendentes)}` : "nenhuma"} />
            <L r="Previsão de esvaziar a fila" v={c.previsaoMin === null ? "sem ritmo medido" : `≈ ${dur(c.previsaoMin)}`} />
          </div>
        </div>

        <div style={cartao} data-testid="op-respostas"><h3 style={titulo}>Respostas e descadastros <span style={sub}>hoje</span></h3>
          <div style={{ display: "flex", gap: 18 }}>
            <div><span style={{ fontSize: 24, fontWeight: 800 }}>{fmt(r.responderam)}</span><div style={{ fontSize: 12, color: "var(--sc-m)" }}>leads responderam</div></div>
            <div><span style={{ fontSize: 24, fontWeight: 800, color: "var(--sc-y)" }}>{fmt(r.pediramSair)}</span><div style={{ fontSize: 12, color: "var(--sc-m)" }}>pediram para sair</div></div>
          </div>
          <div style={{ marginTop: 8 }}>
            <L r="Taxa de resposta (sobre enviados)" v={pct(r.taxaResposta)} /><L r="Taxa de descadastro" v={pct(r.taxaSair)} /><L r="Sem WhatsApp (número inválido)" v={fmt(r.semWhatsapp)} />
          </div>
        </div>

        <div style={cartao} data-testid="op-ia"><h3 style={titulo}>Atendimento por IA <span style={sub}>hoje</span></h3>
          {b.ia.linhas.length === 0 && <div style={{ fontSize: 12.5, color: "var(--sc-m)" }}>Nenhuma chamada hoje.</div>}
          {b.ia.linhas.map((x, k) => <L key={x.tarefa} topo={k > 0} r={x.tarefa} v={`${fmt(x.chamadas)} • ${custo(x.custoUsd)}`} />)}
          <L r="Qualificados pela IA" v={fmt(b.ia.qualificados)} />
          <L r="Chamadas que falharam" v={b.ia.falhas ? <Chip fundo="var(--sc-ruim)" cor="var(--sc-r)">{b.ia.falhas}</Chip> : <Chip fundo="var(--sc-ok)" cor="var(--sc-g)">0</Chip>} />
        </div>

        <div style={cartao} data-testid="op-falhas"><h3 style={titulo}>Motivos de falha <span style={sub}>24 h • {b.falhas.total} falha{b.falhas.total === 1 ? "" : "s"}</span></h3>
          {b.falhas.motivos.length === 0 && <div style={{ fontSize: 12.5, color: "var(--sc-m)" }}>Nenhuma falha nas últimas 24 h. 🎉</div>}
          {b.falhas.motivos.map((m, k) => <L key={m.motivo} topo={k > 0} r={<><span style={{ color: "var(--sc-m)", fontSize: 11, marginRight: 8 }}>{k + 1}</span>{m.motivo}</>} v={m.n} />)}
        </div>
      </div>

      <div style={{ display: "grid", gap: 12, marginTop: 12, gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))" }}>
        <div style={cartao} data-testid="op-top-contas"><h3 style={titulo}>Quem mais envia hoje <span style={sub}>top 5 contas</span></h3>
          {b.topContas.length === 0 && <div style={{ fontSize: 12.5, color: "var(--sc-m)" }}>Nenhum envio hoje.</div>}
          {b.topContas.map((x, k) => (
            <L key={x.tipo + x.nome} topo={k > 0} r={<><span style={{ color: "var(--sc-m)", fontSize: 11, marginRight: 8 }}>{k + 1}</span>{x.nome} <span style={{ color: "var(--sc-m)", fontSize: 11 }}>• {x.tipo}</span></>}
              v={<>{fmt(x.enviados)} <span style={{ color: "var(--sc-m)", fontWeight: 400 }}>({pct(x.falhasPct)} falhas)</span> {x.falhasPct >= 8 && <Chip fundo="var(--sc-at)" cor="var(--sc-y)">atenção</Chip>}</>} />
          ))}
        </div>

        <div style={cartao} data-testid="op-contas"><h3 style={titulo}>Contas e planos</h3>
          <L topo={false} r="Empresas por plano" v={ct.planos.length ? ct.planos.map((p) => `${p.pacote} ${p.n}`).join(" • ") : "—"} />
          <L r="Individuais ativos" v={fmt(ct.individuais)} />
          <L r="Contas vencidas (sem acesso)" v={ct.vencidas ? <Chip fundo="var(--sc-at)" cor="var(--sc-y)">{ct.vencidas}</Chip> : "0"} />
          <L r="Vencem em 7 dias" v={ct.vencem7d} />
          <L r="Usuários por empresa (média)" v={String(ct.mediaUsuarios).replace(".", ",")} />
          <L r="Suporte sem resposta" v={ct.suporteSemResposta ? <><Chip fundo="var(--sc-ruim)" cor="var(--sc-r)">{ct.suporteSemResposta}</Chip> mais antiga {dur(ct.suporteMaisAntigaMin)}</> : "0"} />
        </div>

        <div style={cartao} data-testid="op-vps"><h3 style={titulo}>VPS e backups <span style={sub}>{v.idadeMin === null ? "sem relatório" : `última medida há ${v.idadeMin} min`}</span></h3>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0 14px" }}>
            <L topo={false} r="CPU" v={v.cpu === null ? "sem medida" : `${v.cpu}%`} /><L topo={false} r="RAM" v={v.ram === null ? "sem medida" : `${v.ram}%`} />
            <L r="Disco" v={v.disco === null ? "sem medida" : `${v.disco}%`} /><L r="Ligada há" v={v.uptimeS === null ? "—" : dur(Math.floor(v.uptimeS / 60))} />
          </div>
          {/* Onde ficam os backups e como estão (o vigia da VPS confere a cada 15 min) */}
          <div style={{ marginTop: 8, fontSize: 11.5, color: "var(--sc-m)" }}>Onde ficam: na VPS (<code>/opt/filapro/backups</code>) e, se configurada, cópia criptografada no Backblaze B2.</div>
          {v.itens.filter((i) => i.nivel !== "sem dados" || i.id === "backupExterno" || ["backup", "backup6h", "restauracao", "certificado", "backupExterno"].includes(i.id)).map((i) => {
            const naoConfig = i.id === "backupExterno" && i.nivel === "sem dados" && v.relatou;
            const [f, cl, tx] = naoConfig ? nivelChip["sem dados"]! : (nivelChip[i.nivel] ?? nivelChip["sem dados"]!);
            const texto = naoConfig ? "não configurada" : i.id === "reinicio" ? (i.nivel === "ok" ? "não" : "sim") : (i.nivel === "sem dados" ? tx : i.id === "certificado" && i.quando ? vencimento(i.quando) : i.quando ? `${quandoCurto(i.quando)}${i.nivel === "ok" ? "" : ` • ${tx}`}` : i.valor || tx);
            const onde = i.id === "backup" ? "VPS • 3h30" : i.id === "backup6h" ? "VPS • a cada 6 h" : i.id === "backupExterno" ? "Backblaze B2" : null;
            return <L key={i.id} r={<>{i.rotulo}{onde && <span style={{ color: "var(--sc-m)", fontSize: 11 }}> • {onde}</span>}</>} v={<Chip fundo={f} cor={cl}>{texto}</Chip>} />;
          })}
        </div>
      </div>

      <div style={{ ...cartao, marginTop: 12 }} data-testid="op-disponibilidade">
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
          <h3 style={{ ...titulo, margin: 0 }}>Disponibilidade do serviço 24/7 <span style={sub}>últimos 30 dias, um quadro por dia</span></h3>
          <b style={{ color: "var(--sc-g)" }}>{disp.pct30 === null ? "medindo" : pct(disp.pct30)}</b>
        </div>
        <div style={{ display: "flex", gap: 2, marginTop: 6 }}>
          {disp.dias.map((x) => <i key={x.dia} title={`${x.dia.slice(8)}/${x.dia.slice(5, 7)}: ${x.pct === null ? "sem medição" : pct(x.pct)}`} style={{ flex: 1, height: 22, borderRadius: 3, background: cor(x.pct), opacity: x.pct === null ? 0.5 : 1 }} />)}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginTop: 3, fontSize: 12, color: "var(--sc-m)", flexWrap: "wrap" }}>
          <span>há 30 dias</span><span>{disp.quedas.length ? `dias com queda: ${disp.quedas.join(" • ")}` : "sem quedas registradas"}</span><span>hoje</span>
        </div>
      </div>
    </section>
  );
}
