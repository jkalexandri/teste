"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { copiarProdutoDoFilaPro } from "./actions";

/** Cartão "Copiar do FilaPro Leads": leva um produto já treinado (com os materiais lidos) para o treinamento do SDR. */
export default function CopiarDoFilaPro({ produtos }: { produtos: { id: string; nome: string; materiais: number }[] }) {
  const router = useRouter();
  const toast = useToast();
  const [id, setId] = useState("");
  const [pendente, iniciar] = useTransition();
  return (
    <div className="card p-4 mt-3" data-testid="copiar-do-filapro">
      <h2 className="font-display font-extrabold text-[16px]">Copiar do FilaPro Leads</h2>
      <p className="help">Já treinou um produto na Conversas IA (Usuário | IA)? Copie-o para o SDR como ponto de partida. É uma cópia: mudar um não muda o outro.</p>
      <div className="flex flex-wrap gap-2 mt-2">
        <select className="input !w-auto min-w-[240px]" value={id} onChange={(e) => setId(e.target.value)} aria-label="Produto do FilaPro Leads" data-testid="copiar-produto">
          <option value="">— escolha um produto —</option>
          {produtos.map((p) => <option key={p.id} value={p.id}>{p.nome} ({p.materiais} {p.materiais === 1 ? "material" : "materiais"})</option>)}
        </select>
        <button type="button" className="btn-primary" disabled={!id || pendente} data-testid="copiar-btn"
          onClick={() => iniciar(async () => { const r = await copiarProdutoDoFilaPro(id); toast(r.mensagem, r.ok ? "ok" : "erro"); if (r.ok) { setId(""); router.refresh(); } })}>
          Copiar para o SDR
        </button>
      </div>
    </div>
  );
}
