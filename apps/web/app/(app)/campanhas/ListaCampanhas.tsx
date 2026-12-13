"use client";

// Listas das abas Em andamento, Pausada, Rascunho, Concluída e Cancelada (prompt seção 8):
// - Em andamento: só Pausar ou Cancelar.  - Rascunho: Editar/Excluir (não inicia direto daqui).
// - Concluída: pode duplicar.  - Cancelada: NÃO duplica; mostra o motivo.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { Pencil, ShieldCheck } from "@/components/icons";
import { MODOS, type Modo } from "@filapro/db/src/envio";
import TrocarWhatsapp, { AvisoTroca } from "./TrocarWhatsapp";
import NumerosDaCampanha from "./NumerosDaCampanha";
import { cancelarCampanha, duplicarCampanha, excluirRascunho, pausarCampanha, relatorioCampanha, reenviarFalhas, retomarCampanha } from "./actions";

export type CampanhaLinha = {
  /** Número(s) de WhatsApp que a campanha usa (decisão #278) */
  numeros: string[];
  /** Para cada número acima: true = desconectado agora (decisão #414) */
  desconectados: boolean[];
  /** Números que já saíram da campanha em trocas de WhatsApp (decisão #414) */
  anteriores: { texto: string; em: string; excluido: boolean }[];
  /** Troca de WhatsApp: hora em que a espera acaba e se a troca já foi confirmada */
  trocaAte: string | null; trocaConfirmada: boolean;
  id: string; assunto: string; status: string; modo: Modo; bloqueio24h: boolean; mensagem: string;
  total: number; enviados: number; fila: number; falhas: number; /** Só os que deram erro de envio (podem ser reenviados) */ falhou: number; criadoEm: string; agendadaPara: string | null; motivo: string | null;
};

const data = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const pct = (c: CampanhaLinha) => (c.total ? Math.round(((c.enviados + c.falhas) / c.total) * 100) : 0);
const VAZIO: Record<string, string> = {
  "em-andamento": "Nenhuma campanha em andamento. Crie uma na aba Nova.",
  pausada: "Nenhuma campanha pausada.",
  rascunho: "Nenhum rascunho salvo. Use a aba Nova para salvar um.",
  concluida: "Nenhuma campanha concluída.",
  cancelada: "Nenhuma campanha cancelada.",
};

function Chips({ c }: { c: CampanhaLinha }) {
  const m = MODOS[c.modo];
  return (
    <div className="flex flex-wrap gap-1.5 mt-1.5">
      <span className="chip" style={{ background: m.fundo, color: m.cor }}><ShieldCheck size={12} /> Antibloqueio: {m.rotulo}</span>
      {c.bloqueio24h && <span className="chip" style={{ background: "var(--surface-3)", color: "var(--muted)" }}>Bloqueio 24h</span>}
    </div>
  );
}

type Relatorio = Extract<Awaited<ReturnType<typeof relatorioCampanha>>, { ok: true }>;

/** Relatório da campanha (Módulo 6, M6): motivos agrupados e lista por lead de quem não recebeu */
export function RelatorioCampanha({ id }: { id: string }) {
  const [r, setR] = useState<Relatorio | null | "erro">(null);
  const [aberto, setAberto] = useState(false);
  const abrir = async () => {
    setAberto(!aberto);
    if (r === null) { const x = await relatorioCampanha(id); setR(x.ok ? x : "erro"); }
  };
  return (
    <div className="mt-2">
      <button className="btn-ghost" data-testid="ver-relatorio" onClick={abrir}>{aberto ? "Ocultar relatório" : "Ver relatório"}</button>
      {aberto && r === null && <p className="help mt-1">Carregando…</p>}
      {aberto && r === "erro" && <p className="help mt-1">Não foi possível carregar o relatório.</p>}
      {aberto && r && r !== "erro" && (
        <div className="rounded-lg p-2.5 mt-2 text-[12px] leading-relaxed" style={{ background: "var(--surface-3)" }} data-testid="relatorio">
          <p><b>Enviados:</b> {r.enviados} • <b>Não enviados:</b> {r.total}{r.pendentes ? ` • Ainda na fila: ${r.pendentes}` : ""}</p>
          {r.motivos.length > 0 && (
            <ul className="mt-1 list-disc pl-4">
              {r.motivos.map((m, i) => <li key={i}>{m.motivo} — <b>{m.qtd}</b>{m.falhou ? " (erro de envio)" : ""}</li>)}
            </ul>
          )}
          {r.lista.length > 0 && (
            <div className="table-wrap mt-2" style={{ maxHeight: 220, overflowY: "auto" }}>
              <table style={{ fontSize: 11 }}>
                <thead><tr><th>Lead</th><th>Telefone</th><th>Motivo</th></tr></thead>
                <tbody>{r.lista.map((l, i) => <tr key={i}><td>{l.nome || "—"}</td><td>{l.telefone}</td><td>{l.motivo}</td></tr>)}</tbody>
              </table>
            </div>
          )}
          {r.total > r.lista.length && <p className="help mt-1">Mostrando os primeiros {r.lista.length} de {r.total}.</p>}
        </div>
      )}
    </div>
  );
}

export default function ListaCampanhas({ aba, campanhas }: { aba: string; campanhas: CampanhaLinha[] }) {
  const router = useRouter();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const [aberta, setAberta] = useState<string | null>(null);
  const agir = (fn: () => Promise<{ ok: boolean; mensagem: string; id?: string }>, depois?: (id?: string) => void) =>
    iniciar(async () => {
      const r = await fn();
      toast(r.mensagem, r.ok ? "ok" : "erro");
      if (r.ok) depois?.(r.id);
      router.refresh();
    });
  // Pausar e Cancelar pedem confirmação num quadro do próprio sistema (Módulo 6, B2); o cancelamento aceita um motivo
  const [pedido, setPedido] = useState<{ tipo: "pausar" | "cancelar"; c: CampanhaLinha } | null>(null);
  const [motivo, setMotivo] = useState("");
  const cancelar = (c: CampanhaLinha) => { setMotivo(""); setPedido({ tipo: "cancelar", c }); };
  const confirmarPedido = () => {
    if (!pedido) return;
    const { tipo, c } = pedido;
    setPedido(null);
    agir(() => (tipo === "pausar" ? pausarCampanha(c.id) : cancelarCampanha(c.id, motivo)));
  };
  const quadro = pedido && (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 grid place-items-center p-4" style={{ background: "rgba(0,0,0,.4)" }} data-testid="quadro-confirmar">
      <div className="card p-4 w-full max-w-[420px]">
        <b className="text-[14px]">{pedido.tipo === "pausar" ? "Pausar a campanha?" : "Cancelar a campanha?"}</b>
        <p className="help mt-1 [overflow-wrap:anywhere]">“{pedido.c.assunto}”. {pedido.tipo === "pausar" ? "O envio para até você retomar." : "Os leads que ainda estão na fila não recebem. Não dá para desfazer."}</p>
        {pedido.tipo === "cancelar" && <input className="input mt-2" placeholder="Motivo (opcional)" maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} data-testid="motivo-cancelar" />}
        <div className="flex gap-2 mt-3 justify-end">
          <button className="btn-ghost" onClick={() => setPedido(null)}>Voltar</button>
          <button className="btn-primary" style={pedido.tipo === "cancelar" ? { background: "#b42318" } : undefined} data-testid="confirmar-acao" onClick={confirmarPedido}>{pedido.tipo === "pausar" ? "Pausar" : "Cancelar campanha"}</button>
        </div>
      </div>
    </div>
  );

  if (campanhas.length === 0) return <div className="card p-3 mt-3 text-[12px]" style={{ color: "var(--muted)" }}>{VAZIO[aba]}</div>;

  if (aba === "em-andamento") {
    return (
      <div className="card p-3 mt-3">
        {quadro}
        <div className="table-wrap">
          <table style={{ minWidth: 820, fontSize: 12 }}>
            <thead><tr><th>Campanha</th><th>Antibloqueio</th><th>Progresso</th><th>Enviados / Fila</th><th>Ações</th><th style={{ textAlign: "center" }}>WhatsApp</th></tr></thead>
            <tbody>
              {campanhas.map((c) => (
                <tr key={c.id}>
                  <td>
                    <b>{c.assunto}</b>
                    <span className="block text-[11px]" style={{ color: "var(--muted)" }}>
                      {c.status === "AGENDADA" && c.agendadaPara ? `Agendada para ${data(c.agendadaPara)}` : `Criada em ${data(c.criadoEm)}`}
                    </span>
                    {c.motivo && <span className="block text-[11px] font-semibold" style={{ color: "#8a5a00" }}>{c.motivo}</span>}
                    <AvisoTroca ate={c.trocaAte} confirmada={c.trocaConfirmada} />
                  </td>
                  <td><span className="chip" style={{ background: MODOS[c.modo].fundo, color: MODOS[c.modo].cor }}>{MODOS[c.modo].rotulo}</span></td>
                  <td style={{ minWidth: 140 }}>
                    <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--border)" }}>
                      <div className="h-full rounded-full" style={{ width: `${pct(c)}%`, background: "var(--primary)", transition: "width .6s ease" }} />
                    </div>
                    <span className="text-[11px]">{pct(c)}%{c.status === "AGENDADA" ? " • agendada" : ""}</span>
                  </td>
                  <td>{c.enviados} / {c.fila}</td>
                  <td>
                    <div className="flex gap-1">
                      <button className="btn-ghost !py-1 !px-2 !text-[11px]" disabled={pendente} onClick={() => setPedido({ tipo: "pausar", c })}>Pausar</button>
                      <TrocarWhatsapp id={c.id} status={c.status} assunto={c.assunto} className="btn-ghost !py-1 !px-2 !text-[11px]">Trocar WhatsApp</TrocarWhatsapp>
                      <button className="btn-ghost !py-1 !px-2 !text-[11px]" style={{ color: "#b42318" }} disabled={pendente} onClick={() => cancelar(c)}>Cancelar</button>
                    </div>
                  </td>
                  {/* Números no modelo do dono (decisão #278): até 4, 2 por linha, separados por " | ", fonte pequena para não aumentar a linha */}
                  <td data-testid="campanha-numeros" style={{ textAlign: "center", fontSize: 9.5, lineHeight: 1.25, whiteSpace: "nowrap", padding: "4px 6px" }}>
                    {[0, 2, 4, 6, 8].map((i) => c.numeros.slice(i, i + 2)).filter((l) => l.length).map((l, k) => <div key={k}>{l.join("  |  ")}</div>)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="help mt-2">O envio acontece no servidor 24/7, seguindo o Antibloqueio — mesmo com o site fechado.</p>
      </div>
    );
  }

  return (
    <div className="grid gap-3 mt-3">
      {quadro}
      {campanhas.map((c) => (
        <article key={c.id} className="card p-3" data-campanha={c.assunto}>
          <div className="flex flex-wrap justify-between gap-2">
            <div className="min-w-0">
              <b className="text-[13px] [overflow-wrap:anywhere]">{c.assunto}</b>
              {aba === "pausada" && <p className="text-[11px]" style={{ color: "var(--muted)" }} data-testid="campanha-criada">Criada em {data(c.criadoEm)}</p>}
              <NumerosDaCampanha c={c} />
              <Chips c={c} />
            </div>
            {aba === "pausada" && <span className="chip self-start" style={{ background: "#fff7e0", color: "#8a5a00" }}>Em pausa • {pct(c)}%</span>}
            {aba === "rascunho" && <span className="chip self-start" style={{ background: "var(--surface-3)", color: "var(--muted)" }}>Rascunho</span>}
            {aba === "concluida" && <span className="chip self-start" style={{ background: "var(--primary-soft)", color: "var(--primary-dark)" }}>Concluída • 100%</span>}
            {aba === "cancelada" && <span className="chip self-start" style={{ background: "#ffeef0", color: "#9e1d2f" }}>Cancelada</span>}
          </div>

          {aba === "pausada" && (
            <>
              <p className="text-[12px] mt-1" style={{ color: "var(--muted)" }}>Enviados: <b style={{ color: "var(--text)" }}>{c.enviados}</b> • Na fila: <b style={{ color: "var(--text)" }}>{c.fila}</b>{c.motivo ? ` • ${c.motivo}` : ""}</p>
              <div className="flex gap-2 mt-2">
                <button className="btn-primary" disabled={pendente} onClick={() => agir(() => retomarCampanha(c.id))}>Retomar</button>
                <TrocarWhatsapp id={c.id} status={c.status} assunto={c.assunto} className="btn-ghost">Trocar WhatsApp</TrocarWhatsapp>
                <button className="btn-ghost" style={{ color: "#b42318" }} disabled={pendente} onClick={() => cancelar(c)}>Cancelar</button>
              </div>
            </>
          )}
          {aba === "rascunho" && (
            <>
              <p className="text-[11px] mt-1" style={{ color: "var(--muted)" }}>Criado em {data(c.criadoEm)}</p>
              <div className="flex gap-2 mt-2">
                <button className="btn-ghost" onClick={() => router.push(`/campanhas?aba=nova&editar=${c.id}`)}><Pencil size={13} /> Editar</button>
                <button className="btn-ghost" style={{ color: "#b42318" }} disabled={pendente} onClick={() => window.confirm(`Excluir o rascunho "${c.assunto}"?`) && agir(() => excluirRascunho(c.id))}>Excluir</button>
              </div>
            </>
          )}
          {aba === "concluida" && (
            <>
              <p className="text-[12px] mt-1" style={{ color: "var(--muted)" }}>Resultado final — Enviados: <b style={{ color: "var(--text)" }}>{c.enviados}</b> • Não enviados: <b style={{ color: "var(--text)" }}>{c.falhas}</b> • Criada em {data(c.criadoEm)}</p>
              <RelatorioCampanha id={c.id} />
              {c.falhou > 0 && (
                <button className="btn-ghost mt-2 mr-2" data-testid="reenviar-falhas" disabled={pendente}
                  onClick={() => window.confirm(`Reenviar para os ${c.falhou} leads que deram erro de envio? Quem foi pulado (sem WhatsApp, pediu para sair, bloqueio de 24 h) não volta. Se a mensagem chegou mas o WhatsApp acusou erro, o lead pode receber duas vezes.`) && agir(() => reenviarFalhas(c.id))}>
                  Reenviar os que falharam ({c.falhou})
                </button>
              )}
              <button className="btn-ghost mt-2" disabled={pendente} onClick={() => agir(() => duplicarCampanha(c.id), (id) => id && router.push(`/campanhas?aba=nova&editar=${id}`))}>Duplicar</button>
            </>
          )}
          {aba === "cancelada" && (
            <>
              <p className="text-[12px] mt-1 leading-relaxed" style={{ color: "var(--muted)" }}><b style={{ color: "var(--text)" }}>Motivo:</b> {c.motivo || "Cancelada pelo usuário."}</p>
              <p className="text-[11px] mt-1" style={{ color: "var(--muted)" }}>Enviados: {c.enviados} • Criada em {data(c.criadoEm)}</p>
              {aberta === c.id && (
                <div className="rounded-lg p-2.5 mt-2 text-[12px] leading-relaxed" style={{ background: "var(--surface-3)" }}>
                  <b>Mensagem:</b> <span className="[overflow-wrap:anywhere]">{c.mensagem.replaceAll("{nome}", "Maria")}</span><br />
                  <b>Motivo:</b> {c.motivo || "Cancelada pelo usuário."}
                </div>
              )}
              <RelatorioCampanha id={c.id} />
              <button className="btn-ghost mt-2" onClick={() => setAberta(aberta === c.id ? null : c.id)}>{aberta === c.id ? "Ocultar detalhes" : "Ver detalhes / Ver motivo"}</button>
            </>
          )}
        </article>
      ))}
    </div>
  );
}
