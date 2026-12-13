"use client";

// Botão grande de categoria do popup Planos (modelo do dono). Usado no popup do login e na tela de planos.
import PulsoBorda from "@/components/login/PulsoBorda";

/** Botão de aba (decisões #111, #113 e #193). A versão "grande" (categorias) segue o modelo do dono: sem fundo colorido, borda cinza fina arredondada,
 *  título grande em azul-ciano e frase em verde; a aba escolhida ganha borda verde e um leve brilho. */
export function Aba({ ativa, onClick, titulo, frase, testid, grande, largura, recuoEsq, recuoDir }: { ativa: boolean; onClick: () => void; titulo: string; frase: string; testid: string; grande?: boolean; largura?: number; recuoEsq?: number; recuoDir?: number }) {
  if (grande) {
    // Medidas do modelo do dono (computador): moldura de 69 px de altura, linha de 2 px, largura própria de cada categoria;
    // título 25 px e frase 12 px, num bloco centralizado. No celular a moldura ocupa a largura toda.
    return (
      <button type="button" role="tab" aria-selected={ativa} data-testid={testid} onClick={onClick}
        className="aba-categoria relative text-left rounded-[14px] transition w-full sm:w-[var(--larg)] sm:h-[69px] shrink-0 flex items-center py-2 sm:py-0"
        style={{ ["--larg" as string]: `${largura ?? 227}px`, ["--recuo-e" as string]: `${recuoEsq ?? 24}px`, ["--recuo-d" as string]: `${recuoDir ?? 24}px`, background: "#0e181c", border: `2px solid ${ativa ? "#25d366" : "#686c73"}`, boxShadow: ativa ? "0 0 22px rgba(37,211,102,.28)" : "none" }}>
        {/* Aba escolhida: pulso de cometa correndo pela moldura (decisão #194) */}
        {ativa && <PulsoBorda raio={14} voltaMs={8000} testid="pulso-aba" />}
        <span className="block w-full px-3.5 sm:pl-[var(--recuo-e)] sm:pr-[var(--recuo-d)]">
          <span className="block font-display font-extrabold leading-[1.1] text-[20px] sm:text-[25px]" style={{ color: "#2dd4ff" }}>{titulo}</span>
          <span className="block mt-0.5 leading-[1.25] text-[11.5px] sm:text-[12px]" style={{ color: "#25d366" }}>{frase}</span>
        </span>
      </button>
    );
  }
  return (
    <button type="button" role="tab" aria-selected={ativa} data-testid={testid} onClick={onClick}
      className="rounded-2xl text-left transition px-3 py-2 sm:px-4 sm:py-2.5"
      style={ativa
        ? { background: "linear-gradient(135deg, rgba(37,211,102,.28), rgba(45,212,255,.18))", border: "1px solid rgba(37,211,102,.7)", boxShadow: "0 0 28px rgba(37,211,102,.25)", color: "#eaf6ff" }
        : { background: "rgba(255,255,255,.04)", border: "1px solid rgba(255,255,255,.12)", color: "#9fb3c8" }}>
      <span className="block font-display font-extrabold leading-tight text-[13px] sm:text-[15px]">{titulo}</span>
      <span className="block mt-0.5 text-[10.5px] sm:text-[12px]" style={{ color: ativa ? "#bfe8d0" : "#7f93a8" }}>{frase}</span>
    </button>
  );
}

