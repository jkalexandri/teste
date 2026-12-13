// Números de WhatsApp da campanha no cartão (decisão #414): cada um com o número e a situação (conectado ou desconectado),
// e, em seguida, os números que já saíram da campanha em trocas ("Usados antes"). O texto quebra linha, nunca passa do cartão.
import type { CampanhaLinha } from "./ListaCampanhas";

const hora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export default function NumerosDaCampanha({ c, detalhe = false }: { c: CampanhaLinha; detalhe?: boolean }) {
  // Quem voltou para a campanha não aparece em "Usados antes"
  const antes = c.anteriores.filter((a) => !c.numeros.includes(a.texto));
  const lista = (
    <ul className={detalhe ? "text-right [overflow-wrap:anywhere]" : "[overflow-wrap:anywhere]"} data-testid="campanha-numeros">
      {c.numeros.length === 0 && <li>—</li>}
      {c.numeros.map((n, i) => {
        const off = c.desconectados[i] ?? false;
        return (
          <li key={i} data-desconectado={off ? "1" : "0"}>
            <span aria-hidden className="inline-block rounded-full mr-1.5 align-middle" style={{ width: 8, height: 8, background: off ? "#dc2626" : "#16a34a" }} />
            {n}{off && <span style={{ color: "#b42318" }}> desconectado</span>}
          </li>
        );
      })}
    </ul>
  );
  const anteriores = antes.length > 0 && (
    <div className={detalhe ? "text-right text-[12px] mt-1 [overflow-wrap:anywhere]" : "text-[11px] mt-0.5 [overflow-wrap:anywhere]"} style={{ color: "var(--muted)" }} data-testid="campanha-anteriores">
      {"Usados antes: "}
      {antes.slice(0, 3).map((a, i) => <span key={i}>{i ? " • " : ""}{a.texto} ({a.excluido ? <b style={{ color: "#b42318" }}>excluído</b> : "trocado"} em {hora(a.em)})</span>)}
      {antes.length > 3 ? ` • e mais ${antes.length - 3}` : ""}
    </div>
  );
  if (detalhe) return <div className="min-w-0">{lista}{anteriores}</div>;
  return <div className="text-[11px]" style={{ color: "var(--muted)" }}><div>{lista}</div>{anteriores}</div>;
}
