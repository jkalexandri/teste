// Limite diário de respostas da IA por conversa (decisão #272): inteiro de 10 a 200; vazio ou inválido = 30 (padrão).
export const LIMITE_IA_PADRAO = 30;
export const limiteIaValido = (v: unknown) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) && n >= 10 && n <= 200 ? n : LIMITE_IA_PADRAO; };

// Limite diário de respostas da IA do SDR por lead (decisão #360): mesma faixa (10 a 200), padrão 50. Fica na ficha do SDR (`sdrEmpresaId`).
export const LIMITE_SDR_PADRAO = 50;
/** Valor válido (10 a 200) ou null quando o texto não serve (a tela avisa em vez de gravar outro número). */
export const limiteSdrOuNulo = (v: unknown) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) && n >= 10 && n <= 200 ? n : null; };
