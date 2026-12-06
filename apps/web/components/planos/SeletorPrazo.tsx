"use client";

// Prazo da compra (decisão #319): o cliente escolhe pagar 1, 3, 6 ou 12 meses, como já escolhe a quantidade de números.
// Mostra o valor total de cada prazo e o desconto, quando o Super Admin definiu um.
import { descontoDoPrazo, formatarReais, opcoesMeses, precoComPrazo, rotuloMeses } from "@/lib/planos";

type PlanoPrazo = { gratis?: boolean; personalizado?: boolean; prazoDias: number; descontosPrazo?: number[] };

export default function SeletorPrazo({ plano, valorPeriodo, meses, onChange, claro = false }: { plano: PlanoPrazo; valorPeriodo: number; meses: number; onChange: (m: number) => void; claro?: boolean }) {
  const opcoes = opcoesMeses(plano);
  if (opcoes.length <= 1) return null;
  return (
    <div data-testid="seletor-prazo">
      <label className={claro ? "label" : "login-label"} htmlFor="ck-prazo">Prazo</label>
      <select id="ck-prazo" className={claro ? "input" : "login-input sem-icone"} value={meses} onChange={(e) => onChange(Number(e.target.value))}>
        {opcoes.map((m) => {
          const d = descontoDoPrazo(plano, m);
          return <option key={m} value={m}>{rotuloMeses(m)} — {formatarReais(precoComPrazo(valorPeriodo, plano, m))}{d > 0 ? ` (−${d.toLocaleString("pt-BR")}%)` : ""}</option>;
        })}
      </select>
    </div>
  );
}
