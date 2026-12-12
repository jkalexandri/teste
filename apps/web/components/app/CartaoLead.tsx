"use client";

// Cartão que abre ao tocar na foto do lead (celular), no estilo do WhatsApp: foto grande com o nome e os ícones de ação.
// Com `completo` (lead do próprio usuário): Mensagem, Ligar, Câmera e Informações. Sem ele (ex.: Admin da Empresa): só Informações.
import { createPortal } from "react-dom";
import type { ReactNode } from "react";
import { useVoltarFecha } from "@/app/(app)/conversas/MovelWhats";

const fino = { fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const IcMsg = () => (<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" {...fino}><path d="M4 5h16a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 20 17h-8l-5 4v-4H4a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 4 5z" /><path d="M7.5 9.5h9M7.5 12.5h6" /></svg>);
const IcTel = () => (<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" {...fino}><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" /></svg>);
const IcCam = () => (<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" {...fino}><path d="M4 7.5h3l1.6-2.3h6.8L17 7.5h3a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 20 19.5H4A1.5 1.5 0 0 1 2.5 18V9A1.5 1.5 0 0 1 4 7.5z" /><circle cx="12" cy="13.2" r="3.6" /></svg>);
const IcInfo = () => (<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" {...fino}><circle cx="12" cy="12" r="9.2" /><path d="M12 11v5.5M12 7.8h.01" /></svg>);

export default function CartaoLead({ leadId, nome, telefone, temFoto, completo, aoMensagem, aoCamera, aoInfo, aoFechar }: {
  leadId: string; nome: string; telefone: string; temFoto: boolean; completo: boolean;
  aoMensagem?: () => void; aoCamera?: () => void; aoInfo: () => void; aoFechar: () => void;
}) {
  const fechar = useVoltarFecha(aoFechar);
  // Fecha o cartão (volta um passo no histórico) e só então executa a ação, para não sobrar passo extra no "voltar"
  const agir = (f?: () => void) => () => { fechar(); if (f) setTimeout(f, 150); };
  const botao = (rotulo: string, icone: ReactNode, testid: string, aoTocar: () => void) => (
    <button type="button" onClick={aoTocar} data-testid={testid} aria-label={rotulo} className="!bg-transparent !border-0 !shadow-none !p-0 flex flex-col items-center gap-0.5 flex-1 min-w-0 text-[10.5px]" style={{ color: "var(--muted)" }}>
      <span className="w-11 h-9 grid place-items-center" style={{ color: "#00a884" }}>{icone}</span>{rotulo}
    </button>
  );
  const inicial = nome.trim().charAt(0).toUpperCase() || "👤";
  return createPortal(
    <div className="fixed inset-0 z-[88] flex items-center justify-center p-6" data-testid="cartao-lead" role="dialog" aria-modal="true" aria-label={`Ações para ${nome || telefone}`}>
      <button type="button" className="absolute inset-0 w-full h-full !border-0 !bg-transparent" style={{ background: "rgba(0,0,0,.55)" }} aria-label="Fechar" onClick={fechar} />
      <div className="relative w-full max-w-[300px] rounded-md overflow-hidden shadow-2xl" style={{ background: "var(--surface-solid, #fff)" }}>
        <div className="relative aspect-square w-full" style={{ background: "var(--primary-soft)" }}>
          {temFoto
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={`/api/leads/${leadId}/foto`} alt="" className="w-full h-full object-cover" />
            : <span className="w-full h-full grid place-items-center font-bold" style={{ fontSize: 96, color: "var(--primary)" }} aria-hidden="true">{inicial}</span>}
          <b className="absolute left-0 right-0 top-0 px-3 pt-2 pb-6 text-[17px] text-white truncate" style={{ background: "linear-gradient(rgba(0,0,0,.55), transparent)" }} data-testid="cartao-nome">{nome || telefone}</b>
        </div>
        <div className="flex items-start py-2 px-1">
          {completo && botao("Mensagem", <IcMsg />, "cartao-mensagem", agir(aoMensagem))}
          {completo && (
            <a href={`tel:+${telefone.replace(/\D/g, "")}`} onClick={() => fechar()} data-testid="cartao-ligar" aria-label="Ligar" className="flex flex-col items-center gap-0.5 flex-1 min-w-0 text-[10.5px]" style={{ color: "var(--muted)" }}>
              <span className="w-11 h-9 grid place-items-center" style={{ color: "#00a884" }}><IcTel /></span>Ligar
            </a>
          )}
          {completo && botao("Câmera", <IcCam />, "cartao-camera", agir(aoCamera))}
          {botao("Informações", <IcInfo />, "cartao-info", agir(aoInfo))}
        </div>
      </div>
    </div>, document.body);
}
