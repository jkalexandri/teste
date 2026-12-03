"use client";

// Botões de resultado da ficha do lead do SDR (decisão #268): Comprou, Sem interesse e Desfazer.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { marcarResultado } from "../actions";

export default function BotoesResultado({ id, pode }: { id: string; pode: { comprou: boolean; semInteresse: boolean; desfazer: boolean } }) {
  const router = useRouter();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const [obs, setObs] = useState("");
  if (!pode.comprou && !pode.semInteresse && !pode.desfazer) return null;
  const marcar = (acao: "COMPROU" | "SEM_INTERESSE" | "DESFAZER", pergunta: string) => {
    if (!window.confirm(pergunta)) return;
    iniciar(async () => { const r = await marcarResultado(id, acao, obs); toast(r.mensagem, r.ok ? "ok" : "erro"); router.refresh(); });
  };
  return (
    <div className="mt-4" data-testid="botoes-resultado">
      {(pode.comprou || pode.semInteresse) && (
        <input className="input w-full max-w-[520px] !py-1.5 mb-2" placeholder="Observação (opcional)" maxLength={500} value={obs} onChange={(e) => setObs(e.target.value)} aria-label="Observação" />
      )}
      <div className="flex flex-wrap gap-2">
        {pode.comprou && <button type="button" className="btn-primary" disabled={pendente} data-testid="marcar-comprou" onClick={() => marcar("COMPROU", "Marcar este lead como COMPROU? Ele nunca mais receberá contato do SDR.")}>Comprou</button>}
        {pode.semInteresse && <button type="button" className="btn-ghost" disabled={pendente} data-testid="marcar-sem-interesse" onClick={() => marcar("SEM_INTERESSE", "Marcar este lead como SEM INTERESSE? Ele não receberá mais contato do SDR.")}>Sem interesse</button>}
        {pode.desfazer && <button type="button" className="btn-ghost" disabled={pendente} data-testid="desfazer-resultado" onClick={() => marcar("DESFAZER", "Desfazer o resultado e voltar o lead para Interessado?")}>Desfazer resultado</button>}
      </div>
    </div>
  );
}
