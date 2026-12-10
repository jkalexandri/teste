"use client";
// Cabeçalho fixo das telas (Dashboard e Leads): SEM fundo e SEM desfoque — mostra o fundo da página como ele é.
// Começa já na posição em que gruda (margem negativa = padding do <main>), por isso não há "pulo" ao começar a rolar.
// O "corte": ao rolar, o conteúdo que vem depois do cabeçalho é recortado na borda de baixo dele (clip-path),
// então o conteúdo parece entrar num corte reto ali, sem passar por trás do título e sem afetar o visual do cabeçalho.
// No celular fica abaixo do menu de abas (52 + 44 px).
import { useEffect, useRef, type ReactNode } from "react";

export default function CabecalhoFixo({ children, testid = "cabecalho-fixo" }: { children: ReactNode; testid?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const cab = ref.current;
    const pai = cab?.parentElement;
    if (!cab || !pai) return;
    let quadro = 0;

    // Recorta cada irmão seguinte do cabeçalho na linha de baixo dele (só enquanto o irmão estiver por baixo dessa linha)
    const aplicar = () => {
      quadro = 0;
      const linha = cab.getBoundingClientRect().bottom;
      let depois = false;
      for (const el of Array.from(pai.children) as HTMLElement[]) {
        if (el === cab) { depois = true; continue; }
        if (!depois) continue;
        const corte = linha - el.getBoundingClientRect().top;
        // margem negativa nos outros 3 lados: não corta sombras nem bordas dos cartões
        const novo = corte > 0.5 ? `inset(${corte}px -80px -80px -80px)` : "";
        if (el.style.clipPath !== novo) el.style.clipPath = novo;
      }
    };
    const agendar = () => { if (!quadro) quadro = requestAnimationFrame(aplicar); };

    window.addEventListener("scroll", agendar, true); // true: pega a rolagem de qualquer contêiner
    window.addEventListener("resize", agendar);
    const mut = new MutationObserver(agendar); // a tela se atualiza sozinha: reaplica quando o conteúdo muda
    mut.observe(pai, { childList: true, subtree: true });
    agendar();
    return () => {
      window.removeEventListener("scroll", agendar, true);
      window.removeEventListener("resize", agendar);
      mut.disconnect();
      if (quadro) cancelAnimationFrame(quadro);
      for (const el of Array.from(pai.children) as HTMLElement[]) if (el !== cab) el.style.clipPath = "";
    };
  }, []);

  return (
    <div
      ref={ref}
      className="sticky z-20 -mx-3 px-3 sm:-mx-4 sm:px-4 -mt-3 pt-3 sm:-mt-4 sm:pt-4 pb-3 top-[calc(var(--safe-area-inset-top)+52px)] max-lg:top-[calc(var(--safe-area-inset-top)+96px)]"
      data-testid={testid}
    >
      {children}
    </div>
  );
}
