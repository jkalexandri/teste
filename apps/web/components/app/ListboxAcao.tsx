"use client";

// Listbox simples (botão + lista) para escolher uma Ação do SDR nos popups de mover lead e excluir Ação.
// Teclado: setas, Enter e Esc. Opções desabilitadas aparecem esmaecidas e não podem ser escolhidas.
import { useRef, useState } from "react";
import { useFecharFora } from "./useFecharFora";

export type OpcaoAcao = { id: string; nome: string; selo: string; desabilitada?: boolean };

export default function ListboxAcao({ opcoes, valor, onChange, vazio, testid }: { opcoes: OpcaoAcao[]; valor: string; onChange: (id: string) => void; vazio: string; testid: string }) {
  const [aberto, setAberto] = useState(false);
  const [foco, setFoco] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const atual = opcoes.find((o) => o.id === valor);
  // Tocar fora da lista (ou focar outro campo) fecha a lista
  useFecharFora(aberto, () => setAberto(false), (a) => !!ref.current?.contains(a));

  function tecla(e: React.KeyboardEvent) {
    if (e.key === "Escape") { if (aberto) { e.stopPropagation(); setAberto(false); } return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!aberto) { setAberto(true); return; }
      setFoco((f) => Math.min(opcoes.length - 1, Math.max(0, f + (e.key === "ArrowDown" ? 1 : -1))));
    } else if (e.key === "Enter" && aberto) {
      e.preventDefault();
      const o = opcoes[foco];
      if (o && !o.desabilitada) { onChange(o.id); setAberto(false); }
    }
  }

  return (
    <div className="relative" ref={ref} onKeyDown={tecla}>
      <button type="button" className="input w-full flex justify-between items-center text-left" aria-haspopup="listbox" aria-expanded={aberto} onClick={() => setAberto(!aberto)} data-testid={testid}>
        <span className={atual ? "font-semibold" : "text-[var(--muted)]"}>{atual ? atual.nome : vazio}</span><span aria-hidden>▾</span>
      </button>
      {aberto && (
        <ul role="listbox" className="absolute z-10 left-0 right-0 mt-1 card overflow-hidden" data-testid={`${testid}-lista`}>
          {opcoes.length === 0 && <li className="p-3 help">Nenhuma Ação disponível. Crie ou ative outra Ação antes.</li>}
          {opcoes.map((o, i) => (
            <li key={o.id} role="option" aria-selected={o.id === valor} aria-disabled={o.desabilitada || undefined}
              className={`flex justify-between gap-2 px-3 py-2 border-b border-[var(--border)] last:border-0 ${o.desabilitada ? "opacity-50 cursor-not-allowed" : "cursor-pointer hover:bg-[var(--surface-2)]"} ${o.id === valor ? "font-bold bg-[var(--surface-2)]" : ""} ${i === foco ? "outline outline-1 outline-[var(--primary)]" : ""}`}
              onClick={() => { if (!o.desabilitada) { onChange(o.id); setAberto(false); } }} data-testid={`opcao-${o.nome}`}>
              <span>{o.nome}</span><span className="chip">{o.selo}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
