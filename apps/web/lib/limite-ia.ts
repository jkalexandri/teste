// Limite diário de respostas da IA por conversa (decisão #272): inteiro de 10 a 200; vazio ou inválido = 30 (padrão).
export const LIMITE_IA_PADRAO = 30;
export const limiteIaValido = (v: unknown) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) && n >= 10 && n <= 200 ? n : LIMITE_IA_PADRAO; };
