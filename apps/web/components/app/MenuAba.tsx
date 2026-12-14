"use client";

// Menu em aba (Super Admin, PC): uma aba "Menu" presa ao topo que invade um pouco a tela.
// Passar o mouse (ou tocar/clicar, ou focar pelo teclado) abre o painel por cima do conteúdo, sem empurrar nada.
// Tirar o mouse fecha depois de um pequeno atraso, para não fechar sem querer ao ir da aba para o painel.
import Link from "next/link";
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronRight } from "@/components/icons";
import type { IconeMenu, ItemMenu } from "@/lib/menu";

const ATRASO_FECHAR_MS = 300;

export default function MenuAba({ menu, pathname, ativo, contadores, icone }: {
  menu: ItemMenu[];
  pathname: string;
  /** Diz se o item é o da tela atual (mesma regra do menu lateral) */
  ativo: (i: ItemMenu) => boolean;
  contadores?: Record<string, number>;
  icone: (i: IconeMenu, tamanho: number) => ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelar = useCallback(() => { if (timer.current) { clearTimeout(timer.current); timer.current = null; } }, []);
  const abrir = useCallback(() => { cancelar(); setAberto(true); }, [cancelar]);
  const agendarFechar = useCallback(() => { cancelar(); timer.current = setTimeout(() => setAberto(false), ATRASO_FECHAR_MS); }, [cancelar]);

  // Ao trocar de tela o menu fecha; ao sair do componente o relógio é limpo
  useEffect(() => { cancelar(); setAberto(false); }, [pathname, cancelar]);
  useEffect(() => cancelar, [cancelar]);

  return (
    <div
      className="menu-aba hidden lg:flex flex-col absolute left-4 top-full z-50"
      data-testid="menu-aba"
      onMouseEnter={abrir}
      onMouseLeave={agendarFechar}
      onFocus={abrir}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) agendarFechar(); }}
      onKeyDown={(e) => { if (e.key === "Escape") { cancelar(); setAberto(false); } }}
    >
      {/* A aba: cantos de baixo com o mesmo arredondamento dos botões da tela (10 px) */}
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={aberto}
        aria-controls="menu-aba-painel"
        data-testid="menu-aba-botao"
        onClick={() => (aberto ? setAberto(false) : abrir())}
        className="h-7 min-w-[140px] px-6 text-[13px] font-extrabold tracking-wide rounded-b-[10px] border border-t-0"
        style={{ background: "var(--side-bg)", color: "var(--side-title)", borderColor: "var(--side-border)" }}
      >
        Menu
      </button>

      {/* Painel suspenso: desce por cima da tela (clip-path), uma coluna, nome embaixo de nome */}
      <nav
        id="menu-aba-painel"
        aria-label="Menu principal"
        aria-hidden={!aberto}
        data-testid="menu-aba-painel"
        data-aberto={aberto ? "1" : "0"}
        className={`absolute left-0 top-full w-[240px] max-h-[calc(100dvh-96px)] overflow-y-auto rounded-b-[10px] rounded-tr-[10px] border border-t-0 px-2 py-2 transition-[clip-path,opacity] duration-200 ease-out ${aberto ? "opacity-100 [clip-path:inset(0_0_0_0)]" : "pointer-events-none opacity-0 [clip-path:inset(0_0_100%_0)]"}`}
        style={{ background: "var(--side-bg)", borderColor: "var(--side-border)" }}
      >
        {menu.map((item, idx) => {
          const anterior = idx > 0 ? menu[idx - 1] : undefined;
          const novoGrupo = !anterior || anterior.grupo !== item.grupo;
          const novoSub = item.subgrupo && item.subgrupo !== anterior?.subgrupo;
          const qtd = contadores?.[item.href];
          return (
            <Fragment key={item.href}>
              {novoGrupo && (
                <div className="pt-2 pb-1 px-2.5 text-[10px] font-extrabold tracking-widest uppercase [overflow-wrap:anywhere]" style={{ color: "var(--side-muted)" }}>
                  {item.grupo}
                </div>
              )}
              {novoSub && (
                <div className="pt-1.5 pb-0.5 px-2.5 text-[10px] font-bold tracking-wide [overflow-wrap:anywhere]" style={{ color: "var(--side-muted2)" }}>
                  {item.subgrupo}
                </div>
              )}
              <Link
                href={item.href}
                tabIndex={aberto ? 0 : -1}
                onClick={() => { cancelar(); setAberto(false); }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left font-bold text-[13px] min-w-0"
                style={ativo(item) ? { background: "var(--side-active-bg)", color: "var(--side-active-text)" } : { color: "var(--side-text)" }}
              >
                {icone(item.icone, 17)}
                <span className="min-w-0 [overflow-wrap:anywhere]">{item.label}</span>
                {!!qtd && (
                  <span className="ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none tabular-nums" style={{ background: "#e5484d", color: "#fff" }}>
                    {qtd}
                  </span>
                )}
                {ativo(item) && !qtd && <ChevronRight size={15} className="ml-auto shrink-0" />}
              </Link>
            </Fragment>
          );
        })}
      </nav>
    </div>
  );
}
