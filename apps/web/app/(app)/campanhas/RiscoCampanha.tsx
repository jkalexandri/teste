"use client";

// Painel da Camada 11 — Score de Risco + Trava (antibloqueio em camadas, decisão #240).
// Mostra os pontos de risco (0 a 100), a faixa (Seguro, Médio ou Alto) e o que está somando pontos, com o que fazer para baixar.
// No Alto o botão Enviar fica travado: não existe botão de forçar.
import { LIMITE_MEDIO, LIMITE_SEGURO, type NivelRisco, calcularRisco } from "@filapro/db/src/risco";

export const COR_RISCO: Record<NivelRisco, { rotulo: string; fundo: string; cor: string }> = {
  SEGURO: { rotulo: "Seguro", fundo: "#e8f7ee", cor: "#18864b" },
  MEDIO: { rotulo: "Médio", fundo: "#fff7e0", cor: "#8a5a00" },
  ALTO: { rotulo: "Alto", fundo: "#ffeef0", cor: "#b42318" },
};

export default function RiscoCampanha({ risco }: { risco: ReturnType<typeof calcularRisco> }) {
  const c = COR_RISCO[risco.nivel];
  return (
    <div className="mt-2 ml-7 rounded-xl p-3" style={{ border: "1px dashed var(--border)", background: "var(--surface-3)" }} data-testid="painel-risco" data-nivel={risco.nivel}>
      <div className="flex flex-wrap items-center gap-2">
        <b className="text-[13px]">Risco: <span data-testid="risco-pontos">{risco.pontos}</span> {risco.pontos === 1 ? "ponto" : "pontos"} de 100</b>
        <span className="chip" style={{ background: c.fundo, color: c.cor }} data-testid="risco-nivel">{c.rotulo}</span>
        <span className="text-[11px]" style={{ color: "var(--muted)" }}>Seguro até {LIMITE_SEGURO} • Médio até {LIMITE_MEDIO} • Alto acima disso</span>
      </div>
      <div className="h-2 rounded-full overflow-hidden mt-2" style={{ background: "var(--border)" }} role="img" aria-label={`Risco ${risco.pontos} de 100`}>
        <div className="h-full" style={{ width: `${risco.pontos}%`, background: c.cor, transition: "width .2s" }} />
      </div>
      {risco.fatores.length ? (
        <ul className="mt-2 space-y-1 text-[12px]" data-testid="risco-fatores">
          {risco.fatores.map((f) => (
            <li key={f.id} data-fator={f.id}><b>+{f.pontos}</b> {f.rotulo}. <span style={{ color: "var(--muted)" }}>{f.dica}</span></li>
          ))}
        </ul>
      ) : <p className="mt-2 text-[12px]" style={{ color: "var(--muted)" }} data-testid="risco-sem-fatores">Nada somando risco nesta configuração.</p>}
      {risco.nivel === "MEDIO" && <p className="mt-2 text-[12px] font-bold" style={{ color: "#8a5a00" }} data-testid="risco-aviso-medio">Risco médio: você pode enviar, mas reduzir os itens acima diminui a chance de bloqueio.</p>}
      {risco.nivel === "ALTO" && <p className="mt-2 text-[12px] font-bold" style={{ color: "#b42318" }} role="alert" data-testid="risco-aviso-alto">Risco alto: o envio fica travado até você reduzir os itens acima. Não há botão para forçar.</p>}
      <p className="mt-2 text-[11px]" style={{ color: "var(--muted)" }}>É uma estimativa em pontos, não uma probabilidade: nenhum sistema garante 0% de bloqueio no método não oficial.</p>
    </div>
  );
}
