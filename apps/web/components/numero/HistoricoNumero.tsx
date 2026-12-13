"use client";
// Cartão pequeno com o histórico resumido do número (decisão #417). Abre ao clicar no WhatsApp no painel de saúde.
// Celular: folha embaixo; computador: cartão no centro. Texto sempre quebra linha (nunca estoura).
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { HistoricoTela } from "@/lib/memoria-numero";

const COR: Record<string, { fundo: string; cor: string }> = {
  bom: { fundo: "var(--primary-soft)", cor: "var(--primary-dark)" },
  atencao: { fundo: "#fff7e0", cor: "#8a5a00" },
  ruim: { fundo: "#ffeef0", cor: "#9e1d2f" },
  "poucos-dados": { fundo: "var(--surface-3)", cor: "var(--muted)" },
};
const data = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" });
const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const mesTxt = (m: string) => { const [a, n] = m.split("-"); return `${["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][Number(n) - 1]}/${a}`; };

export default function HistoricoNumero({ sessaoId, children, className, style }: { sessaoId: string; children: React.ReactNode; className?: string; style?: React.CSSProperties }) {
  const [aberto, setAberto] = useState(false);
  const [h, setH] = useState<HistoricoTela | null | undefined>(undefined); // undefined = carregando; null = sem histórico ainda
  useEffect(() => {
    if (!aberto) return;
    let vivo = true;
    setH(undefined);
    fetch(`/api/numero/historico?sessaoId=${encodeURIComponent(sessaoId)}`, { cache: "no-store" })
      .then((r) => r.json()).then((j) => vivo && setH(j.ok ? j.historico : null)).catch(() => vivo && setH(null));
    const f = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    window.addEventListener("keydown", f);
    return () => { vivo = false; window.removeEventListener("keydown", f); };
  }, [aberto, sessaoId]);

  const linha = (rotulo: string, valor: React.ReactNode) => (
    <div className="flex justify-between gap-3 border-t py-2 text-[13px]" style={{ borderColor: "var(--border)" }}>
      <span className="shrink-0" style={{ color: "var(--muted)" }}>{rotulo}</span>
      <b className="min-w-0 text-right [overflow-wrap:anywhere]">{valor}</b>
    </div>
  );

  const popup = aberto && typeof document !== "undefined" && createPortal(
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[70] flex items-end justify-center lg:items-center" style={{ background: "rgba(0,0,0,.45)" }} data-testid="popup-historico-numero" onClick={() => setAberto(false)}>
      <div className="card w-full max-w-[380px] max-h-[88vh] overflow-y-auto rounded-b-none p-4 lg:rounded-b-[inherit]" style={{ paddingBottom: "max(16px, env(safe-area-inset-bottom))" }} onClick={(e) => e.stopPropagation()}>
        {h === undefined ? <p className="py-6 text-center text-[13px]" style={{ color: "var(--muted)" }}>Carregando…</p>
          : h === null ? <p className="py-4 text-[13px]" style={{ color: "var(--muted)" }}>Este número ainda não tem histórico. Ele começa a ser guardado a partir da primeira conexão.</p>
          : (
            <>
              <div className="flex items-center justify-between gap-2">
                <b className="min-w-0 text-[15px] [overflow-wrap:anywhere]">+{h.telefone}</b>
                <span className="chip shrink-0" style={{ background: COR[h.nivel]!.fundo, color: COR[h.nivel]!.cor }}>{h.rotulo}</span>
              </div>
              <p className="text-[12px]" style={{ color: "var(--muted)" }}>Histórico do número • desde {data(h.desde)}</p>
              <div className="mt-2">
                {linha("Limite por dia agora", h.limiteAgora < h.limiteNormal ? `${h.limiteAgora} (era ${h.limiteNormal})` : h.limiteAgora)}
                {linha("Enviados no total", h.enviados.toLocaleString("pt-BR"))}
                {linha("Respostas • Falhas", `${h.respostasPct}% • ${h.falhasPct}%`)}
                {linha("Quedas • Bloqueios", `${h.quedas} • ${h.bloqueios}`)}
                {h.usadoPor.length > 0 && linha("Usado por", h.usadoPor.join(", "))}
              </div>
              {(h.acontecimentos.length > 0 || h.meses.length > 0) && <b className="mt-3 block text-[13px]">Últimos acontecimentos</b>}
              <ul data-testid="historico-eventos">
                {h.acontecimentos.map((e, i) => (
                  <li key={i} className="flex gap-2 border-t py-1.5 text-[12.5px]" style={{ borderColor: "var(--border)" }}>
                    <small className="shrink-0 whitespace-nowrap" style={{ color: "var(--muted)" }}>{dataHora(e.em)}</small>
                    <span className="min-w-0 [overflow-wrap:anywhere]" style={e.ruim ? { color: "#9e1d2f" } : undefined}>{e.texto}</span>
                  </li>
                ))}
                {h.meses.map((m) => (
                  <li key={m.mes} className="flex gap-2 border-t py-1.5 text-[12.5px]" style={{ borderColor: "var(--border)" }}>
                    <small className="shrink-0 whitespace-nowrap" style={{ color: "var(--muted)" }}>{mesTxt(m.mes)}</small>
                    <span className="min-w-0 [overflow-wrap:anywhere]">{m.enviados.toLocaleString("pt-BR")} enviados • {m.falhasPct}% falhas</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        <button type="button" data-testid="historico-fechar" className="mt-3 h-12 w-full rounded-xl text-[15px] font-bold text-white" style={{ background: "var(--primary)" }} onClick={() => setAberto(false)}>Fechar</button>
      </div>
    </div>,
    document.body,
  );

  return (
    <>
      <button type="button" data-testid="abrir-historico-numero" className={className} style={style} onClick={() => setAberto(true)}>{children}</button>
      {popup}
    </>
  );
}
