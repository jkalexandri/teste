"use client";

// Popup "Planos" / upgrade dentro do sistema (decisão #125): os planos iguais ou maiores do módulo da conta, na tela de Planos nova (layout B,
// tema claro, decisão #419): escolha na lista, números e prazo no painel "Seu plano" e um botão só. Passos seguintes: RenovarCliente no modo "upgrade".
import { useEffect, useState } from "react";
import { X } from "@/components/icons";
import RenovarCliente from "@/app/renovar/[token]/RenovarCliente";
import type { PlanoPublico } from "@/lib/planos";

type Dados = { conta: Parameters<typeof RenovarCliente>[0]["conta"]; planos: PlanoPublico[] };

export default function PopupUpgrade({ onFechar }: { onFechar: () => void }) {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    fetch("/api/upgrade")
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.erro || "Não foi possível abrir os planos."); return d; })
      .then(setDados)
      .catch((e) => setErro(e instanceof Error ? e.message : "Não foi possível abrir os planos."));
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && onFechar();
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [onFechar]);

  return (
    <div className="tela-planos-fundo fixed inset-0 z-50 overflow-y-auto" role="dialog" aria-modal="true" aria-label="Planos" data-testid="popup-upgrade">
      <div className="mx-auto w-full max-w-[1320px] px-4 pb-6 pt-3 lg:px-10">
        <div className="flex justify-end">
          <button type="button" onClick={onFechar} className="grid h-12 w-12 place-items-center rounded-full" style={{ color: "var(--muted)" }} aria-label="Fechar" data-testid="fechar-upgrade"><X size={20} /></button>
        </div>
        {erro ? (
          <div className="card mx-auto max-w-[480px] p-5 text-[13px]" style={{ color: "var(--muted)" }}>{erro}</div>
        ) : !dados ? (
          <p className="text-center text-[13px]" style={{ color: "var(--muted)" }}>Carregando planos…</p>
        ) : (
          <RenovarCliente modo="upgrade" conta={dados.conta} planos={dados.planos} />
        )}
      </div>
    </div>
  );
}
