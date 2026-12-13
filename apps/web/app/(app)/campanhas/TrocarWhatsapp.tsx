"use client";
// Trocar o WhatsApp de uma campanha (celular e computador usam o mesmo popup).
// Em andamento: 1) explica que o envio fica em espera e pausa para trocar; 2) lista os WhatsApp; 3) confirma ou desiste.
// A espera NÃO muda a campanha para "Pausada": ela continua "Em andamento" e, se o usuário desistir, segue sem perder nada.
import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { confirmarTrocaWhatsapp, desistirTrocaWhatsapp, excluirWhatsappCampanha, iniciarTrocaWhatsapp, type NumeroTroca } from "./actions";

/** Linha "Novo WhatsApp inicia em N min" enquanto a espera de 2 min da troca não acabou */
export function AvisoTroca({ ate, confirmada }: { ate: string | null; confirmada: boolean }) {
  const [resta, setResta] = useState<number | null>(null);
  useEffect(() => {
    if (!ate || !confirmada) { setResta(null); return; }
    const f = () => setResta(Math.max(0, new Date(ate).getTime() - Date.now()));
    f();
    const t = setInterval(f, 1000);
    return () => clearInterval(t);
  }, [ate, confirmada]);
  if (resta === null || resta <= 0) return null;
  const min = Math.floor(resta / 60000), seg = Math.floor((resta % 60000) / 1000);
  return (
    <p data-testid="aviso-troca" className="rounded-xl px-3 py-2 text-[13px] font-bold" style={{ background: "var(--primary-soft)", color: "var(--primary)" }}>
      Novo WhatsApp inicia em {min}:{String(seg).padStart(2, "0")}
    </p>
  );
}

type Props = { id: string; status: string; assunto: string; /** Texto do botão que abre o popup */ children: React.ReactNode; className?: string; style?: React.CSSProperties; testid?: string };

export default function TrocarWhatsapp({ id, status, assunto, children, className, style, testid = "trocar-whatsapp" }: Props) {
  const router = useRouter();
  const toast = useToast();
  const [passo, setPasso] = useState<"fechado" | "pausar" | "escolher">("fechado");
  const [numeros, setNumeros] = useState<NumeroTroca[]>([]);
  const [marcados, setMarcados] = useState<string[]>([]);
  const [pendente, iniciar] = useTransition();
  const andamento = status === "EM_ANDAMENTO";

  const carregar = () => iniciar(async () => {
    const r = await iniciarTrocaWhatsapp(id);
    if (!r.ok || !r.numeros) { toast(r.mensagem, "erro"); setPasso("fechado"); router.refresh(); return; }
    setNumeros(r.numeros);
    setMarcados(r.numeros.filter((n) => n.atual).map((n) => n.id));
    setPasso("escolher");
    router.refresh();
  });
  // Fechar o popup sem confirmar = desistir: a campanha segue normal
  const desistir = () => {
    const estava = passo;
    setPasso("fechado");
    if (andamento && estava === "escolher") iniciar(async () => { await desistirTrocaWhatsapp(id); router.refresh(); });
  };
  const confirmar = () => iniciar(async () => {
    const r = await confirmarTrocaWhatsapp(id, marcados);
    toast(r.mensagem, r.ok ? "ok" : "erro");
    if (r.ok) setPasso("fechado");
    router.refresh();
  });
  // Excluir tira o número da campanha na hora (decisão #415); a lista do popup se atualiza sem fechar
  const excluir = (n: NumeroTroca) => {
    if (!window.confirm(`Excluir ${n.numero ?? n.rotulo} da campanha? Ele fica no histórico como excluído.`)) return;
    iniciar(async () => {
      const r = await excluirWhatsappCampanha(id, n.id);
      toast(r.mensagem, r.ok ? "ok" : "erro");
      if (r.ok) { setNumeros((l) => l.map((y) => (y.id === n.id ? { ...y, atual: false } : y))); setMarcados((m) => m.filter((x) => x !== n.id)); }
      router.refresh();
    });
  };
  const alternar = (n: NumeroTroca) => {
    if ((!n.atual && !n.conectado) || (!n.atual && n.pausaMin > 0)) return;
    setMarcados((m) => (m.includes(n.id) ? m.filter((x) => x !== n.id) : [...m, n.id]));
  };
  // Esc fecha
  useEffect(() => {
    if (passo === "fechado") return;
    const f = (e: KeyboardEvent) => e.key === "Escape" && desistir();
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const folha = passo !== "fechado" && typeof document !== "undefined" && createPortal(
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[70] flex items-end justify-center lg:items-center" style={{ background: "rgba(0,0,0,.45)" }} data-testid="popup-troca" onClick={desistir}>
      <div className="card w-full max-w-[460px] rounded-b-none p-5 lg:rounded-b-[inherit]" style={{ paddingBottom: "max(20px, env(safe-area-inset-bottom))" }} onClick={(e) => e.stopPropagation()}>
        {passo === "pausar" ? (
          <>
            <b className="text-[17px]">Pausar para trocar o WhatsApp?</b>
            <p className="mt-2 text-[14px] leading-relaxed" style={{ color: "var(--muted)" }}>“{assunto}” fica em espera enquanto você escolhe. Se desistir, o envio segue normalmente.</p>
            <button type="button" data-testid="troca-pausar" disabled={pendente} className="mt-4 h-[52px] w-full rounded-xl text-[16px] font-bold text-white" style={{ background: "var(--primary)" }} onClick={carregar}>{pendente ? "Aguarde…" : "Pausar e escolher"}</button>
            <button type="button" data-testid="troca-voltar" className="mt-3 w-full text-center text-[14px] font-bold" style={{ color: "var(--primary)" }} onClick={desistir}>Voltar</button>
          </>
        ) : (
          <>
            <b className="text-[17px]">Escolha o WhatsApp</b>
            <p className="mt-1 text-[13px]" style={{ color: "var(--muted)" }}>{andamento ? "O envio está em espera. O novo WhatsApp inicia 2 minutos depois de confirmar." : "Marque os números que a campanha vai usar."} Excluir tira o WhatsApp da campanha na hora e ele fica no histórico.</p>
            <div className="mt-3 max-h-[46vh] overflow-y-auto" data-testid="lista-troca">
              {/* Só conectados ou os que a campanha já usa (esses podem ser desmarcados) */}
              {numeros.filter((n) => n.conectado || n.atual).map((n) => {
                // Desconectado só bloqueia número novo; o que a campanha já usa pode ser desmarcado
                const bloq = (!n.atual && !n.conectado) || (!n.atual && n.pausaMin > 0);
                const on = marcados.includes(n.id);
                return (
                  <div key={n.id} className="mb-2 flex items-center gap-2">
                  <button type="button" disabled={bloq} onClick={() => alternar(n)} data-testid={`troca-numero-${n.id}`} aria-pressed={on}
                    className="flex min-h-[56px] min-w-0 flex-1 items-center gap-3 rounded-xl border px-3.5 py-2 text-left disabled:opacity-50"
                    style={{ borderColor: on ? "var(--primary)" : "var(--border)", background: on ? "var(--primary-soft)" : "transparent" }}>
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md border text-[14px] font-bold text-white" style={{ borderColor: on ? "var(--primary)" : "var(--border)", background: on ? "var(--primary)" : "transparent" }}>{on ? "✓" : ""}</span>
                    <span className="min-w-0 flex-1">
                      <b className="block truncate text-[14px]">{n.rotulo}</b>
                      <span className="block text-[12px]" style={{ color: "var(--muted)" }}>
                        {n.numero ?? "Sem número"} • {!n.conectado ? (n.atual ? "Desconectado • em uso" : "Desconectado") : !n.atual && n.pausaMin > 0 ? `Livre em ${n.pausaMin} min` : n.atual ? "Em uso na campanha" : "Conectado"}
                      </span>
                    </span>
                  </button>
                  {n.atual && <button type="button" data-testid={`troca-excluir-${n.id}`} disabled={pendente} onClick={() => excluir(n)} className="h-[48px] shrink-0 rounded-xl px-2 text-[13px] font-bold disabled:opacity-50" style={{ color: "#b42318" }}>Excluir</button>}
                  </div>
                );
              })}
            </div>
            <button type="button" data-testid="troca-confirmar" disabled={pendente || !marcados.length} className="mt-3 h-[52px] w-full rounded-xl text-[16px] font-bold text-white disabled:opacity-50" style={{ background: "var(--primary)" }} onClick={confirmar}>{pendente ? "Aguarde…" : "Trocar WhatsApp"}</button>
            <button type="button" data-testid="troca-desistir" className="mt-3 w-full text-center text-[14px] font-bold" style={{ color: "var(--primary)" }} onClick={desistir}>{andamento ? "Desistir e continuar enviando" : "Voltar"}</button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );

  return (
    <>
      <button type="button" data-testid={testid} className={className} style={style} disabled={pendente} onClick={() => (andamento ? setPasso("pausar") : carregar())}>{children}</button>
      {folha}
    </>
  );
}
