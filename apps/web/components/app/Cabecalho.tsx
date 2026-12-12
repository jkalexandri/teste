// Cabeçalho padrão das telas (rótulo pequeno + título), no estilo da prévia.
import type { ReactNode } from "react";

export default function Cabecalho({ rotulo, titulo, descricao, direita, compacto = false, rotuloAzul = false }: {
  rotulo: string;
  titulo: ReactNode;
  descricao?: ReactNode;
  direita?: ReactNode;
  /** Celular: esconde o rótulo pequeno e a descrição (só o título e o que vai à direita) */
  compacto?: boolean;
  /** Rótulo em azul escuro (Dashboard do usuário) */
  rotuloAzul?: boolean;
}) {
  return (
    <div className={`flex ${compacto ? "max-lg:flex-nowrap max-lg:items-center" : ""} flex-wrap items-end justify-between gap-2 shrink-0`}>
      <div>
        <p className={`cab-rotulo ${rotuloAzul ? "rotulo-azul " : ""}text-[10px] ${compacto ? "max-lg:hidden" : ""} font-bold tracking-widest uppercase`} style={{ color: "var(--primary)" }}>{rotulo}</p>
        <h1 className="cab-titulo font-display font-extrabold leading-tight mt-0.5" style={{ fontSize: "clamp(22px,2.8vw,30px)" }}>{titulo}</h1>
        {descricao && <p className={`cab-desc text-[12px] mt-0.5 ${compacto ? "max-lg:hidden" : ""}`} style={{ color: "var(--muted)" }}>{descricao}</p>}
      </div>
      {direita}
    </div>
  );
}
