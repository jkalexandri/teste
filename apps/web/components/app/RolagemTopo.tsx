"use client";

// Área com rolagem horizontal cuja barra fica EM CIMA do conteúdo (Funil e Lista de leads).
// A barra de baixo some e uma barra espelho, no topo, anda junto com o conteúdo. Só aparece quando o conteúdo não cabe na largura.
import { useEffect, useRef, useState, type ReactNode } from "react";

export default function RolagemTopo({ children, className = "", classeBarra = "", testid }: {
  children: ReactNode;
  /** Classes da área rolável (a grade das colunas, o `table-wrap`…) */
  className?: string;
  /** Classes extras da barra de cima (margens) */
  classeBarra?: string;
  testid?: string;
}) {
  const areaRef = useRef<HTMLDivElement>(null);
  const topoRef = useRef<HTMLDivElement>(null);
  const [larguraTotal, setLarguraTotal] = useState(0);

  useEffect(() => {
    const a = areaRef.current;
    if (!a) return;
    const medir = () => setLarguraTotal(a.scrollWidth > a.clientWidth + 1 ? a.scrollWidth : 0);
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(a);
    Array.from(a.children).forEach((c) => ro.observe(c));
    return () => ro.disconnect();
  });

  const sincronizar = (de: "area" | "topo") => {
    const a = de === "area" ? areaRef.current : topoRef.current;
    const b = de === "area" ? topoRef.current : areaRef.current;
    if (a && b && Math.abs(b.scrollLeft - a.scrollLeft) > 1) b.scrollLeft = a.scrollLeft;
  };

  return (
    <>
      {larguraTotal > 0 && (
        <div ref={topoRef} onScroll={() => sincronizar("topo")} className={`rolagem-topo overflow-x-auto overflow-y-hidden ${classeBarra}`} aria-label="Rolagem horizontal" data-testid="rolagem-topo">
          <div style={{ width: larguraTotal, height: 1 }} />
        </div>
      )}
      <div ref={areaRef} onScroll={() => sincronizar("area")} className={`${className} no-scrollbar`} data-testid={testid}>
        {children}
      </div>
    </>
  );
}
