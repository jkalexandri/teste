"use client";

// Popup que aparece POR CIMA de toda a tela: é desenhado direto no <body>, fora de cartões e tabelas
// (o cartão tem overflow/filtro que cortava o popup). Esc fecha; a rolagem da página fica travada enquanto aberto.
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export default function PopupPorCima({ rotulo, testid, onFechar, children }: { rotulo: string; testid: string; onFechar: () => void; children: ReactNode }) {
  const [pronto, setPronto] = useState(false);
  useEffect(() => {
    setPronto(true);
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && onFechar();
    window.addEventListener("keydown", tecla);
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", tecla); document.body.style.overflow = antes; };
  }, [onFechar]);
  if (!pronto) return null;
  return createPortal(
    <div className="fixed inset-0 z-[100] overflow-y-auto p-3" style={{ background: "rgba(10,20,15,.55)" }} role="dialog" aria-modal="true" aria-label={rotulo} data-testid={testid}>
      <div className="min-h-full flex items-center justify-center">{children}</div>
    </div>,
    document.body,
  );
}
