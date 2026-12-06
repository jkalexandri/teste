// Abas do Dashboard do Super Admin: navega entre as duas visões (decisão #325). A escolha vai na URL (?visao=).
import Link from "next/link";

export type Visao = "monitoramento" | "sala";
export const VISOES: { id: Visao; rotulo: string; dica: string }[] = [
  { id: "monitoramento", rotulo: "Monitoramento", dica: "visão completa, clara" },
  { id: "sala", rotulo: "Sala de controle", dica: "visão ao vivo, escura" },
];

export default function AbasMonitor({ atual }: { atual: Visao }) {
  return (
    <div className="flex gap-2 mt-3 flex-wrap" role="tablist" data-testid="abas-dashboard">
      {VISOES.map((v) => (
        <Link key={v.id} href={`/dashboard?visao=${v.id}`} role="tab" aria-selected={atual === v.id} data-testid={`aba-${v.id}`}
          className={atual === v.id ? "btn-primary" : "btn-ghost"} scroll={false} replace>
          {v.rotulo} <span className="text-[11px] opacity-75 font-normal">• {v.dica}</span>
        </Link>
      ))}
    </div>
  );
}
