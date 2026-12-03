"use client";

// Popup "Contratar / Renovar o SDR" dentro do sistema (decisão #257): o dono da conta só escolhe a forma de pagamento.
import { useEffect } from "react";
import { X } from "@/components/icons";
import CheckoutSdr from "@/components/planos/CheckoutSdr";
import type { PlanoPublico } from "@/lib/planos";

export default function PopupSdr({ plano, onFechar }: { plano: PlanoPublico; onFechar: () => void }) {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && onFechar();
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [onFechar]);
  return (
    <div className="login-future fixed inset-0 z-50 overflow-y-auto p-3 py-6" role="dialog" aria-modal="true" aria-label="Contratar o SDR" data-testid="popup-sdr">
      <div className="relative z-[1] w-full max-w-[1320px] mx-auto">
        <div className="flex justify-end mb-2">
          <button type="button" onClick={onFechar} className="login-ghost-btn !p-2" aria-label="Fechar"><X size={16} /></button>
        </div>
        <CheckoutSdr plano={plano} logado />
      </div>
    </div>
  );
}
