"use client";

// Botão "Contratar / Renovar o SDR" (decisão #257): abre o popup de pagamento (só o dono da conta).
import { useState } from "react";
import PopupSdr from "@/components/app/PopupSdr";
import type { PlanoPublico } from "@/lib/planos";

export default function BotaoSdr({ plano, rotulo }: { plano: PlanoPublico; rotulo: string }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button type="button" className="btn-primary mt-3" onClick={() => setAberto(true)} data-testid="sdr-contratar">{rotulo}</button>
      {aberto && <PopupSdr plano={plano} onFechar={() => setAberto(false)} />}
    </>
  );
}
