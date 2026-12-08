"use client";

// Botão "Adicionar leads" que abre a gaveta com o painel de cadastro (digitar, colar, planilha e contatos) — decisão #366.
import { useState, type ReactNode } from "react";

export default function GavetaAdicionar({ children, abertaInicial = false }: { children: ReactNode; abertaInicial?: boolean }) {
  const [aberta, setAberta] = useState(abertaInicial);
  return (
    <>
      <div className="flex justify-end mt-3">
        <button type="button" className="btn-primary" aria-expanded={aberta} aria-controls="gaveta-adicionar" data-testid="abrir-adicionar" onClick={() => setAberta((v) => !v)}>
          {aberta ? "Fechar" : "＋ Adicionar leads"}
        </button>
      </div>
      {aberta && <div id="gaveta-adicionar" className="mt-3" data-testid="gaveta-adicionar">{children}</div>}
    </>
  );
}
