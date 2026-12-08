"use client";

import { useState, useTransition } from "react";
import { useToast } from "@/components/app/Toast";
import { salvarLimiteSdr } from "./actions";

/** Máximo de respostas da IA do SDR por lead, por dia (decisão #360). Mesma regra do Empresa | IA do FilaPro Leads. */
export default function LimiteRespostasSdr({ valor }: { valor: number }) {
  const toast = useToast();
  const [v, setV] = useState(String(valor));
  const [pendente, iniciar] = useTransition();
  return (
    <div className="card p-4 mt-3" data-testid="limite-sdr">
      <h2 className="font-display font-extrabold text-[16px]">Máximo de respostas da IA por lead, por dia</h2>
      <p className="help">De 10 a 200 (padrão 50). Ao chegar no limite, a IA do SDR para de responder aquele lead e você é avisado; ela <b>volta sozinha no dia seguinte</b> e responde o lead que ficou esperando (horário de Brasília).</p>
      <div className="flex flex-wrap items-center gap-2 mt-2">
        <input type="number" min={10} max={200} className="input" style={{ maxWidth: 140 }} value={v} onChange={(e) => setV(e.target.value)} aria-label="Máximo de respostas da IA do SDR por lead, por dia" data-testid="limite-sdr-valor" />
        <button type="button" className="btn-primary" disabled={pendente} data-testid="limite-sdr-salvar"
          onClick={() => iniciar(async () => { const r = await salvarLimiteSdr(v); toast(r.mensagem, r.ok ? "ok" : "erro"); })}>
          Salvar limite
        </button>
      </div>
    </div>
  );
}
