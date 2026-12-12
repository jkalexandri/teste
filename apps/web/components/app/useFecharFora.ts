"use client";

// Fecha um menu/popover flutuante quando a pessoa toca/clica FORA dele, foca outro campo (digitar em outro lugar) ou aperta Esc.
// `dentro(alvo)` diz se o toque foi no próprio menu ou no botão que o abre (aí não fecha; o botão cuida de abrir/fechar).
import { useEffect, useRef } from "react";

export function useFecharFora(aberto: boolean, fechar: () => void, dentro: (alvo: HTMLElement) => boolean) {
  // Guarda as funções mais recentes sem religar os ouvintes a cada render
  const f = useRef({ fechar, dentro });
  f.current = { fechar, dentro };
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: Event) => {
      const alvo = e.target as HTMLElement | null;
      if (alvo && f.current.dentro(alvo)) return;
      f.current.fechar();
    };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") f.current.fechar(); };
    // pointerdown pega mouse e toque; focusin pega "digitar em outro campo" (teclado ou toque que só foca)
    document.addEventListener("pointerdown", fora, true);
    document.addEventListener("focusin", fora, true);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", fora, true);
      document.removeEventListener("focusin", fora, true);
      document.removeEventListener("keydown", esc);
    };
  }, [aberto]);
}
