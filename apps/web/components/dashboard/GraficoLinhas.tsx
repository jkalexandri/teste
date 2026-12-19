// Gráfico de linhas dos últimos 7 ou 30 dias (decisão #364): enviados x respostas. SVG simples, escala única, sem biblioteca.
type Ponto = { rotulo: string; enviados: number; respostas: number };

/** Arredonda o teto do eixo para um número "redondo" (50, 100, 200, 500…) */
function teto(max: number) {
  if (max <= 20) return 20;
  const base = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 2, 5, 10]) if (max <= m * base) return m * base;
  return max;
}

function Desenho({ serie, W, H }: { serie: Ponto[]; W: number; H: number }) {
  const E = 34, D = 12, T = 14, B = 26; // margens: esquerda, direita, topo, base
  const max = teto(Math.max(...serie.map((p) => Math.max(p.enviados, p.respostas))));
  const x = (i: number) => E + (i * (W - E - D)) / (serie.length - 1);
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const linha = (f: (p: Ponto) => number) => serie.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(f(p)).toFixed(1)}`).join(" ");
  const grade = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(max * f));
  const ult = serie.length - 1;
  // Com 30 pontos, mostra o rótulo a cada 5 dias (e o de hoje) para o texto não se sobrepor
  const passo = serie.length > 10 ? 5 : 1;
  const mostra = (i: number) => passo === 1 || i === ult || (i % passo === 0 && ult - i > 2);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Enviados e respostas por dia, últimos ${serie.length} dias`} data-testid="grafico-7dias">
      {grade.map((v) => (
        <g key={v}>
          <line x1={E} y1={y(v)} x2={W - D} y2={y(v)} stroke="var(--border)" strokeWidth="1" />
          <text x={E - 6} y={y(v) + 3.5} textAnchor="end" fontSize="10" fill="var(--muted)">{v}</text>
        </g>
      ))}
      <path d={linha((p) => p.enviados)} fill="none" stroke="#7cc79d" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      <path d={linha((p) => p.respostas)} fill="none" stroke="var(--primary)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      {serie.map((p, i) => (
        <g key={p.rotulo + i}>
          <circle cx={x(i)} cy={y(p.enviados)} r={i === ult ? 4.5 : serie.length > 10 ? 2 : 3} fill="#7cc79d"><title>{`${p.rotulo}: ${p.enviados} enviados`}</title></circle>
          <circle cx={x(i)} cy={y(p.respostas)} r={i === ult ? 4.5 : serie.length > 10 ? 2 : 3} fill="var(--primary)"><title>{`${p.rotulo}: ${p.respostas} respostas`}</title></circle>
          {mostra(i) && <text x={x(i)} y={H - 8} textAnchor="middle" fontSize="10.5" fontWeight={i === ult ? 800 : 400} fill={i === ult ? "var(--fg, currentColor)" : "var(--muted)"}>{p.rotulo}</text>}
        </g>
      ))}
    </svg>
  );
}

/** Dois desenhos com larguras diferentes: no celular o texto não encolhe junto com o gráfico. */
export default function GraficoLinhas({ serie }: { serie: Ponto[] }) {
  return (
    <>
      <div className="hidden sm:block xl:hidden"><Desenho serie={serie} W={640} H={200} /></div>
      {/* PC: mais largo e mais baixo, para caber a tela do Dashboard sem rolar (novo layout, 19/12/2026) */}
      <div className="hidden xl:block"><Desenho serie={serie} W={820} H={190} /></div>
      <div className="sm:hidden"><Desenho serie={serie} W={340} H={190} /></div>
    </>
  );
}
