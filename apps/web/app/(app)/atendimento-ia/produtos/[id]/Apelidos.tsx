"use client";

// Apelidos do produto (decisão #452): como o lead pode chamar o produto. A recepcionista reconhece o produto por eles.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { salvarApelidos } from "../../actions";

export default function Apelidos({ produtoId, inicial, podeEditar }: { produtoId: string; inicial: string[]; podeEditar: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [lista, setLista] = useState(inicial);
  const [novo, setNovo] = useState("");
  const [pendente, iniciar] = useTransition();
  const gravar = (prox: string[]) => iniciar(async () => {
    const r = await salvarApelidos(produtoId, prox);
    toast(r.mensagem, r.ok ? "ok" : "erro");
    if (r.ok) { setLista(r.apelidos ?? prox); setNovo(""); router.refresh(); }
  });
  return (
    <div data-testid="apelidos-produto">
      <p className="help">Siglas e nomes que o lead pode usar (ex.: um código, o nome da rua, “o prédio da praça”). Até 20.</p>
      <div className="flex flex-wrap gap-1.5 mt-2" data-testid="lista-apelidos">
        {lista.length === 0 && <span className="text-[12px]" style={{ color: "var(--muted)" }}>Nenhum apelido ainda.</span>}
        {lista.map((a) => (
          <span key={a} className="chip max-w-full" style={{ background: "#eef1ef", color: "#334139" }} data-testid="apelido">
            <span className="min-w-0 [overflow-wrap:anywhere] whitespace-normal">{a}</span>
            {podeEditar && <button type="button" className="font-black px-1" aria-label={`Tirar o apelido ${a}`} disabled={pendente} onClick={() => gravar(lista.filter((x) => x !== a))}>✕</button>}
          </span>
        ))}
      </div>
      {podeEditar && (
        <form className="flex gap-2 mt-3" onSubmit={(e) => { e.preventDefault(); if (novo.trim()) gravar([...lista, novo]); }}>
          <input className="input flex-1 min-w-0" value={novo} onChange={(e) => setNovo(e.target.value)} maxLength={60} placeholder="Novo apelido" aria-label="Novo apelido" data-testid="novo-apelido" />
          <button type="submit" className="btn-primary shrink-0" disabled={pendente || !novo.trim() || lista.length >= 20} data-testid="incluir-apelido">Incluir</button>
        </form>
      )}
    </div>
  );
}
