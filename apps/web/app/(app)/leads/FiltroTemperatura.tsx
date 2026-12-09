// Filtro por qualificação da IA (Quente / Morno / Frio), igual na Lista e no Funil (decisão #367). Vai na URL (?qualificacao=).
import Link from "next/link";
import { TEMPERATURA } from "./tipos";

export default function FiltroTemperatura({ atual, href }: { atual: string; href: (valor: string) => string }) {
  const opcoes: [string, string][] = [["", "Todas"], ...Object.entries(TEMPERATURA).map(([k, v]): [string, string] => [k, v.rotulo])];
  return (
    <div className="inline-flex rounded-[10px] overflow-hidden text-[12.5px] font-semibold" style={{ border: "1px solid var(--border)", background: "var(--card, #fff)" }} role="group" aria-label="Qualificação da IA" data-testid="filtro-qualificacao">
      {opcoes.map(([v, r]) => (
        <Link key={v || "todas"} href={href(v)} aria-pressed={atual === v} data-testid={`qualificacao-${v || "todas"}`} className="px-3 py-1.5"
          style={atual === v ? { background: "var(--primary-soft)", color: "var(--primary-dark, #0b7a45)" } : { color: "var(--muted)" }}>{r}</Link>
      ))}
    </div>
  );
}
