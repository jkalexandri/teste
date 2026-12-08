"use client";

// Conversas IA do SDR: mesmo modelo da tela Conversas IA do FilaPro (lista à esquerda, conversa à direita), só para acompanhar e parar/retomar a IA.
// Sem caixa de escrever: o lead interessado é atendido pelo WhatsApp pessoal do responsável. Atualiza sozinha a cada 5 s.
import { useEffect, useRef, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { FotoLead } from "@/components/app/FotoLead";
import { ROTULO_STATUS_SDR, COR_STATUS_SDR } from "@/lib/sdr-leads-status";
import { pararIaSdr, retomarIaSdr } from "./actions";

type Remetente = "IA" | "CLIENTE" | "SISTEMA";
type Item = { id: string; nome: string; telefone: string; status: string; iaPausada: boolean; acao: string; dono: string | null; quando: string; ultima: { texto: string; remetente: Remetente } };
type Aberto = { id: string; nome: string; telefone: string; status: string; iaPausada: boolean; iaPausaMotivo: string | null; acao: string; dono: string };
type Msg = { id: string; remetente: Remetente; texto: string; criadoEm: string };

const QUEM: Record<Remetente, string> = { IA: "IA", CLIENTE: "", SISTEMA: "Sistema" };
const hora = (iso: string) => {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
};

export default function TelaConversasSdr(p: { filtros: { status: string; q: string }; lista: Item[]; aberto: Aberto | null; mensagens: Msg[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const fim = useRef<HTMLDivElement>(null);
  const a = p.aberto;

  useEffect(() => { const t = setInterval(() => router.refresh(), 5000); return () => clearInterval(t); }, [router]);
  // Mostra a mensagem mais recente (rola só a área das mensagens)
  useEffect(() => { const area = fim.current?.parentElement; if (area) area.scrollTop = area.scrollHeight; }, [a?.id, p.mensagens.length]);

  const ir = (mudar: Record<string, string>) => {
    const q = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(mudar)) if (v) q.set(k, v); else q.delete(k);
    router.push(`${pathname}?${q.toString()}`);
  };
  const rodar = (acao: () => Promise<{ ok: boolean; mensagem: string }>) =>
    iniciar(async () => { const r = await acao(); toast(r.mensagem, r.ok ? "ok" : "erro"); router.refresh(); });

  return (
    <div className="sticky z-10 flex flex-col pt-3 min-h-[360px] top-[calc(var(--safe-area-inset-top)+96px)] lg:top-[calc(var(--safe-area-inset-top)+52px)] h-[calc(100dvh-var(--safe-area-inset-top)-96px-12px)] sm:h-[calc(100dvh-var(--safe-area-inset-top)-96px-16px)] lg:h-[calc(100dvh-var(--safe-area-inset-top)-52px-16px)]"
      style={{ background: "var(--bg)" }} data-testid="area-conversas-sdr">
      <div className="card p-3 flex flex-wrap items-center gap-2 shrink-0">
        <form className="flex gap-2 flex-1 min-w-[220px]" onSubmit={(e) => { e.preventDefault(); ir({ q: String(new FormData(e.currentTarget).get("q") ?? "").trim() }); }}>
          <input name="q" className="input !py-1.5" placeholder="Buscar por nome ou telefone" defaultValue={p.filtros.q} aria-label="Buscar conversa" />
          <button className="btn-ghost !py-1.5">Buscar</button>
        </form>
        <select className="input !py-1.5 !w-auto" value={p.filtros.status} onChange={(e) => ir({ status: e.target.value })} aria-label="Filtrar por status">
          <option value="">Todos os status</option>
          {Object.entries(ROTULO_STATUS_SDR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>

      <div className="card mt-3 flex-1 min-h-0 grid grid-rows-[minmax(0,1fr)] md:grid-cols-[320px_1fr] overflow-hidden">
        <aside className={`${a ? "hidden md:flex" : "flex"} flex-col min-h-0`} style={{ borderRight: "1px solid var(--border)" }}>
          {p.lista.length === 0 ? (
            <p className="text-[12px] p-4" style={{ color: "var(--muted)" }}>Nenhuma conversa ainda. Elas aparecem quando a IA do SDR fala com um lead.</p>
          ) : (
            <ul className="overflow-y-auto flex-1" data-testid="lista-conversas-sdr">
              {p.lista.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => ir({ lead: c.id })} className="w-full text-left px-3 py-2.5 flex gap-2"
                    style={{ borderBottom: "1px solid var(--border)", background: a?.id === c.id ? "var(--primary-soft)" : undefined }}>
                    <FotoLead leadId={c.id} temFoto={false} nome={c.nome} tamanho={38} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <b className="text-[13px] truncate">{c.nome || c.telefone}</b>
                        {c.iaPausada && <span className="text-[10px] font-bold" style={{ color: "#b54708" }}>IA parada</span>}
                      </div>
                      <p className="text-[12px] truncate" style={{ color: "var(--muted)" }}>{c.ultima.remetente !== "CLIENTE" ? `${QUEM[c.ultima.remetente]}: ` : ""}{c.ultima.texto}</p>
                      <p className="text-[10px] truncate" style={{ color: "var(--muted)" }}>{ROTULO_STATUS_SDR[c.status]} • {c.acao}{c.dono ? ` • ${c.dono}` : ""}</p>
                    </div>
                    <span className="text-[10px] shrink-0" style={{ color: "var(--muted)" }}>{hora(c.quando)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        {a ? (
          <div className="flex flex-col min-h-0" data-testid="conversa-sdr">
            <div className="px-3 py-2 flex flex-wrap items-center gap-2" style={{ borderBottom: "1px solid var(--border)" }}>
              <button type="button" className="btn-ghost !py-1 !px-2 md:hidden" onClick={() => ir({ lead: "" })} aria-label="Voltar">←</button>
              <FotoLead leadId={a.id} temFoto={false} nome={a.nome} tamanho={40} />
              <div className="min-w-0 flex-1 basis-[calc(100%-110px)] md:basis-auto">
                <b className="text-[14px]">{a.nome || a.telefone}</b>
                <p className="text-[11px]" style={{ color: "var(--muted)" }}>{a.telefone} • {a.acao} • Responsável: {a.dono}</p>
              </div>
              <span className="chip !text-[10px]" style={{ background: COR_STATUS_SDR[a.status]?.bg, color: COR_STATUS_SDR[a.status]?.fg }}>{ROTULO_STATUS_SDR[a.status]}</span>
              {a.iaPausada ? (
                <button type="button" className="btn-primary !py-1 !text-[12px]" disabled={pendente} onClick={() => rodar(() => retomarIaSdr(a.id))} data-testid="retomar-ia">Retomar a IA</button>
              ) : (
                <button type="button" className="btn-ghost !py-1 !text-[12px]" disabled={pendente} onClick={() => rodar(() => pararIaSdr(a.id))} data-testid="parar-ia">Parar a IA</button>
              )}
            </div>
            {a.iaPausada && (
              <p className="px-3 py-1.5 text-[12px] font-bold" style={{ background: "#fff7e0", color: "#8a5a00" }} data-testid="aviso-pausa-sdr">
                IA parada neste lead{a.iaPausaMotivo ? `: ${a.iaPausaMotivo}` : "."} Ela não responde nem chama de novo até você retomar.
              </p>
            )}
            <div className="flex-1 overflow-y-auto p-3 space-y-2" style={{ background: "var(--surface-2, rgba(0,0,0,.03))" }}>
              {p.mensagens.map((m) => {
                const doLead = m.remetente === "CLIENTE";
                return (
                  <div key={m.id} className={`flex ${doLead ? "justify-start" : "justify-end"}`}>
                    <div className={`max-w-[78%] rounded-xl px-3 py-2 text-[13px] shadow-sm ${doLead ? "bolha-recebida" : ""}`} data-de={m.remetente}
                      style={doLead ? undefined : { background: "#e7f8ef", color: "#13221a" }}>
                      {!doLead && <p className="text-[10px] font-bold mb-0.5" style={{ color: "#087a44" }}>{QUEM[m.remetente]}</p>}
                      <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.texto}</p>
                      <p className="text-[10px] text-right mt-0.5" style={{ color: "#5b6b62" }}>{new Date(m.criadoEm).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</p>
                    </div>
                  </div>
                );
              })}
              <div ref={fim} />
            </div>
            <p className="p-3 text-[12px]" style={{ borderTop: "1px solid var(--border)", color: "var(--muted)" }}>Somente acompanhamento: o lead interessado é atendido por você, pelo seu WhatsApp (botão “Abrir no WhatsApp” na ficha do lead).</p>
          </div>
        ) : (
          <div className="hidden md:flex items-center justify-center p-6 text-[13px]" style={{ color: "var(--muted)" }}>Escolha uma conversa.</div>
        )}
      </div>
    </div>
  );
}
