// Páginas com cabeçalho fixo (Dashboard e Leads). Componentes de servidor, só CSS (sem script), então não tem atraso ao rolar.
//
// Como funciona: a página (PaginaFixa) gruda sob a barra do topo e ocupa a altura que sobra da tela. O cabeçalho (CabecalhoFixo)
// fica em cima, SEM fundo (mostra o fundo da página como ele é). O resto (AreaRolagem) é uma área de rolagem própria que começa
// exatamente na borda de baixo do cabeçalho: o próprio navegador corta o conteúdo ali, mesmo rolando muito rápido.
// A margem negativa iguala o padding do <main> (p-3 sm:p-4), para a página já começar na posição em que gruda.
// No celular o menu fica embaixo (BarraInferior), então o topo é só a barra de 52 px.
import type { ReactNode } from "react";

// --menu-aba: espaço da aba MENU embaixo do topo no PC (AppShell, decisão #432); sem a aba vale 0
const TOPO = "top-[calc(var(--safe-area-inset-top)+52px+var(--menu-aba,0px))]";
const ALTURA = "h-[calc(100dvh-var(--safe-area-inset-top)-52px-var(--menu-aba,0px))]";

// Contêiner da página: gruda sob o topo e ocupa o resto da altura da tela
export function PaginaFixa({ children }: { children: ReactNode }) {
  return (
    <section className={`sticky shrink-0 flex flex-col -mt-3 sm:-mt-4 -mb-3 sm:-mb-4 ${TOPO} ${ALTURA}`} data-testid="pagina-fixa">
      {children}
    </section>
  );
}

// Cabeçalho (título, abas, seletor de período): não rola, fica sem fundo
export default function CabecalhoFixo({ children, testid = "cabecalho-fixo", className = "" }: { children: ReactNode; testid?: string; className?: string }) {
  return (
    <div className={`shrink-0 -mx-3 px-3 sm:-mx-4 sm:px-4 pt-3 sm:pt-4 pb-3 ${className}`} data-testid={testid}>
      {children}
    </div>
  );
}

// Área que rola por baixo do cabeçalho. Folga nas laterais e embaixo para não cortar sombras dos cartões.
// No celular a folga de baixo é maior (150 px + área segura): o menu de baixo (64 px) e o botão do suporte não cobrem o fim, e sobra margem para os avisos que ficam acima da página (ex.: convite de 2 etapas), que empurram a área para baixo da tela até a página rolar.
export function AreaRolagem({ children }: { children: ReactNode }) {
  return (
    <div className="flex-1 min-h-0 overflow-y-auto -mx-3 px-3 sm:-mx-4 sm:px-4 pb-3 sm:pb-4 max-lg:pb-[calc(150px+env(safe-area-inset-bottom))] flex flex-col" data-testid="area-rolagem">
      {children}
    </div>
  );
}
