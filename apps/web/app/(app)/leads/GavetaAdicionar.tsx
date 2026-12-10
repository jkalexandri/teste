"use client";

// O popup fica montado e só escondido ao fechar: o que foi digitado/escolhido (dono, pacote, texto colado, andamento da importação) não se perde.
// Botão "Adicionar leads" que abre um POPUP sobre a tela de Leads com o painel de cadastro (digitar, colar, planilha e contatos) — decisões #366 e #370.
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "@/components/icons";

export default function GavetaAdicionar({ children, abertaInicial = false }: { children: ReactNode; abertaInicial?: boolean }) {
  const [aberta, setAberta] = useState(abertaInicial);
  const [montado, setMontado] = useState(false);
  useEffect(() => setMontado(true), []);
  // O botão "+ Adicionar" do título (celular) abre a gaveta por este evento
  useEffect(() => { const f = () => setAberta(true); window.addEventListener("filapro:abrir-adicionar", f); return () => window.removeEventListener("filapro:abrir-adicionar", f); }, []);
  // Esc fecha o popup e a tela de trás não rola enquanto ele está aberto
  useEffect(() => {
    if (!aberta) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") setAberta(false); };
    document.addEventListener("keydown", tecla);
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", tecla); document.body.style.overflow = antes; };
  }, [aberta]);
  return (
    <>
      <div className="flex justify-end mt-3 max-lg:hidden">
        <button type="button" className="btn-primary" aria-haspopup="dialog" aria-controls="gaveta-adicionar" data-testid="abrir-adicionar" onClick={() => setAberta(true)}>
          ＋ Adicionar leads
        </button>
      </div>
      {montado && createPortal(
        // Desenhado no <body>, por cima de toda a tela; clicar no fundo escuro fecha
        <div hidden={!aberta} className="fixed inset-0 z-50 overflow-y-auto p-3 py-6 max-lg:p-0" style={{ background: "rgba(10,20,15,.55)" }} role="dialog" aria-modal="true" aria-label="Adicionar leads" id="gaveta-adicionar" data-testid="gaveta-adicionar"
          onMouseDown={(e) => { if (e.target === e.currentTarget) setAberta(false); }}>
          <div className="relative mx-auto w-full max-w-[560px] max-lg:max-w-none">
            <button type="button" className="btn-ghost !p-1.5 absolute right-2 top-2 z-10 max-lg:right-3 max-lg:top-3.5" onClick={() => setAberta(false)} aria-label="Fechar" data-testid="fechar-adicionar"><X size={14} /></button>
            {children}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
