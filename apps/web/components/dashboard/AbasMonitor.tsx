// Abas do Dashboard do Super Admin: navega entre as duas visões (decisão #325). A escolha vai na URL (?visao=).
import Link from "next/link";
import { hora } from "./monitor-comum";

export type Visao = "monitoramento" | "sala";
export const VISOES: { id: Visao; rotulo: string; dica: string }[] = [
  { id: "monitoramento", rotulo: "Monitoramento", dica: "visão completa, clara" },
  { id: "sala", rotulo: "Sala de controle", dica: "visão ao vivo, escura" },
];

export default function AbasMonitor({ atual, geradoEm }: { atual: Visao; geradoEm?: string }) {
  return (
    <div className="flex gap-2 mt-3 flex-wrap items-end" role="tablist" data-testid="abas-dashboard">
      {VISOES.map((v) => (
        <Link key={v.id} href={`/dashboard?visao=${v.id}`} role="tab" aria-selected={atual === v.id} data-testid={`aba-${v.id}`}
          className={atual === v.id ? "btn-primary" : "btn-ghost"} scroll={false} replace>
          {v.rotulo} <span className="text-[11px] opacity-75 font-normal">• {v.dica}</span>
        </Link>
      ))}
      {/* Indicador "Ao vivo" (2 linhas, à direita, sem fundo): vale para as duas visões */}
      {geradoEm && (
        <div className="ml-auto text-right leading-tight text-[13px] font-bold" data-testid="ao-vivo">
          <span className="ao-vivo-ponto" />Ao vivo
          <div className="text-[11.5px] font-semibold opacity-75">atualizado às {hora(geradoEm)}</div>
        </div>
      )}
    </div>
  );
}
