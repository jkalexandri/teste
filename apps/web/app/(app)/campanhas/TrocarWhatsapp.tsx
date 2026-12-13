"use client";
// WhatsApp da campanha (celular e computador usam o mesmo popup): lista todos os seus números para marcar e desmarcar.
// Abre direto na lista (em andamento, o envio já fica em espera); um só botão, Salvar; o × (ou tocar fora, ou Esc) desiste e a campanha segue normal.
// A espera NÃO muda a campanha para "Pausada": ela continua "Em andamento" e, se o usuário desistir, segue sem perder nada.
import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { confirmarTrocaWhatsapp, desistirTrocaWhatsapp, iniciarTrocaWhatsapp, type NumeroTroca } from "./actions";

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
  const [passo, setPasso] = useState<"fechado" | "escolher">("fechado");
  const [inicial, setInicial] = useState<string[]>([]);
  const fechou = useRef(false); // fechou o popup enquanto a lista ainda carregava
  const [numeros, setNumeros] = useState<NumeroTroca[]>([]);
  const [marcados, setMarcados] = useState<string[]>([]);
  const [pendente, iniciar] = useTransition();
  const andamento = status === "EM_ANDAMENTO";
  const mudou = marcados.length !== inicial.length || marcados.some((m) => !inicial.includes(m));

  const carregar = () => iniciar(async () => {
    fechou.current = false;
    const r = await iniciarTrocaWhatsapp(id);
    if (fechou.current) { if (r.ok && andamento) await desistirTrocaWhatsapp(id); router.refresh(); return; }
    if (!r.ok || !r.numeros) { toast(r.mensagem, "erro"); setPasso("fechado"); router.refresh(); return; }
    setNumeros(r.numeros);
    const atuais = r.numeros.filter((n) => n.atual).map((n) => n.id);
    setMarcados(atuais); setInicial(atuais);
    setPasso("escolher");
    router.refresh();
  });
  // Fechar o popup sem confirmar = desistir: a campanha segue normal
  const desistir = () => {
    const estava = passo;
    fechou.current = true;
    setPasso("fechado");
    if (andamento && estava === "escolher" && numeros.length) iniciar(async () => { await desistirTrocaWhatsapp(id); router.refresh(); });
  };
  const confirmar = () => iniciar(async () => {
    const r = await confirmarTrocaWhatsapp(id, marcados);
    toast(r.mensagem, r.ok ? "ok" : "erro");
    if (r.ok) setPasso("fechado");
    router.refresh();
  });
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
        <div className="flex items-start justify-between gap-2">
          <b className="text-[17px]">WhatsApp da campanha</b>
          <button type="button" data-testid="troca-fechar" aria-label="Fechar" onClick={desistir} className="-mr-3 -mt-3 grid h-12 w-12 shrink-0 place-items-center text-[28px] leading-none" style={{ color: "var(--muted)" }}>×</button>
        </div>
        <p className="mt-1 text-[13px]" style={{ color: "var(--muted)" }}>
          {andamento ? "Em espera: o envio recomeça 2 minutos depois de salvar. " : ""}Marque os números que a campanha vai usar; os desmarcados ficam no histórico como excluídos.
        </p>
        <div className="mt-3 max-h-[46vh] overflow-y-auto" data-testid="lista-troca">
          {passo === "escolher" && !numeros.length && <p className="py-4 text-[13px]" style={{ color: "var(--muted)" }}>Carregando…</p>}
          {/* Todos os WhatsApp do usuário: desconectado só bloqueia número novo; o que a campanha já usa pode ser desmarcado */}
          {numeros.map((n) => {
            const bloq = (!n.atual && !n.conectado) || (!n.atual && n.pausaMin > 0);
            const on = marcados.includes(n.id);
            return (
              <button key={n.id} type="button" disabled={bloq} onClick={() => alternar(n)} data-testid={`troca-numero-${n.id}`} aria-pressed={on}
                className="mb-2 flex min-h-[56px] w-full min-w-0 items-center gap-3 rounded-xl border px-3.5 py-2 text-left disabled:opacity-50"
                style={{ borderColor: on ? "var(--primary)" : "var(--border)", background: on ? "var(--primary-soft)" : "transparent" }}>
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md border text-[14px] font-bold text-white" style={{ borderColor: on ? "var(--primary)" : "var(--border)", background: on ? "var(--primary)" : "transparent" }}>{on ? "✓" : ""}</span>
                <span className="min-w-0 flex-1">
                  <b className="block text-[14px] [overflow-wrap:anywhere]">{n.rotulo}</b>
                  <span className="block text-[12px] [overflow-wrap:anywhere]" style={{ color: "var(--muted)" }}>
                    {n.numero ?? "Sem número"} • {!n.conectado ? (n.atual ? "Desconectado • em uso" : "Desconectado") : !n.atual && n.pausaMin > 0 ? `Livre em ${n.pausaMin} min` : n.atual ? "Em uso na campanha" : "Conectado"}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        <button type="button" data-testid="troca-confirmar" disabled={pendente || !marcados.length || !mudou} className="mt-3 h-[52px] w-full rounded-xl text-[16px] font-bold text-white disabled:opacity-50" style={{ background: "var(--primary)" }} onClick={confirmar}>{pendente ? "Aguarde…" : "Salvar"}</button>
      </div>
    </div>,
    document.body,
  );

  return (
    <>
      <button type="button" data-testid={testid} className={className} style={style} disabled={pendente} onClick={() => { setNumeros([]); setPasso("escolher"); carregar(); }}>{children}</button>
      {folha}
    </>
  );
}
