// Dias no horário de Brasília (Módulo 3, itens M3 e M5; decisão #276). Na VPS o relógio pode estar em UTC: depois das 21h de Brasília
// o "dia" do servidor já é o seguinte. Tudo aqui conta dias pelo calendário de Brasília (UTC−3, sem horário de verão).

/** Data AAAA-MM-DD no horário de Brasília. */
export const dataBR = (d: Date) => new Date(d.getTime() - 3 * 3600_000).toISOString().slice(0, 10);

/** Meia-noite de hoje em Brasília, como Date. */
export const inicioDoDiaBR = (agora: Date = new Date()) => new Date(`${dataBR(agora)}T00:00:00-03:00`);

/** Quantos dias de calendário (Brasília) faltam de "agora" até "d" (0 = hoje, negativo = já passou). */
export function diasAteBR(d: Date, agora: Date = new Date()) {
  const dia = (x: Date) => Date.UTC(+dataBR(x).slice(0, 4), +dataBR(x).slice(5, 7) - 1, +dataBR(x).slice(8, 10));
  return Math.round((dia(d) - dia(agora)) / 86_400_000);
}
