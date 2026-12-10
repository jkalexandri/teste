// Cabeçalho fixo das telas (título + abas): fica parado logo abaixo do topo do sistema enquanto o resto da tela rola.
// Começa já na posição em que gruda (margem negativa = padding do <main>), por isso não há "pulo" ao começar a rolar.
// O que rola entra por baixo do fundo dele e não passa atrás dos textos. No celular fica abaixo do menu de abas (52 + 44 px).
import type { ReactNode } from "react";

export default function CabecalhoFixo({ children }: { children: ReactNode }) {
  return (
    <div
      className="sticky z-20 -mx-3 px-3 sm:-mx-4 sm:px-4 -mt-3 pt-3 sm:-mt-4 sm:pt-4 pb-3 top-[calc(var(--safe-area-inset-top)+52px)] max-lg:top-[calc(var(--safe-area-inset-top)+96px)]"
      style={{ background: "color-mix(in srgb, var(--bg) 94%, transparent)", backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)" }}
      data-testid="cabecalho-fixo"
    >
      {children}
    </div>
  );
}
