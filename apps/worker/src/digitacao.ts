// Tempo de "digitando…" como o de uma pessoa (v1.178.0, decisão #362): proporcional ao tamanho do texto, com variação
// aleatória para nunca repetir o mesmo intervalo. Sem número fixo: texto curto digita rápido, texto longo demora mais (até o teto).

/** Milissegundos de "digitando…" para o texto. `r` é um sorteio de 0 a 1 (nos testes, fixo). */
export function tempoDigitando(texto: string, r: number = Math.random(), tetoMs = 9_000): number {
  const base = 1_500 + texto.length * 40;
  const variacao = 0.7 + Math.min(1, Math.max(0, r)) * 0.6; // de 70% a 130%
  return Math.min(tetoMs, Math.max(1_200, Math.round(base * variacao)));
}
