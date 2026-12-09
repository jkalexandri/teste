// Telefones dos leads (decisão #55).
// - 10 ou 11 dígitos = Brasil (DDD + número): coloca o 55 sozinho.
// - Com "+" ou "00" na frente = número internacional (código do país + número).
// - 12 ou 13 dígitos começando com 55 = Brasil já com o código do país.
// Guardamos só dígitos, com o código do país (ex.: 5511987654321).

/** Devolve o telefone só com dígitos e código do país, ou "" se for inválido. */
export function normalizarTelefone(entrada: unknown): string {
  const bruto = String(entrada ?? "").trim();
  if (!bruto) return "";
  const internacional = bruto.startsWith("+") || bruto.startsWith("00");
  let d = bruto.replace(/\D/g, "");
  if (bruto.startsWith("00")) d = d.slice(2);

  if (internacional) {
    if (d.startsWith("55")) return brasilValido(d.slice(2)) ? d : "";
    return d.length >= 8 && d.length <= 15 ? d : "";
  }
  if (d.length === 10 || d.length === 11) return brasilValido(d) ? "55" + d : "";
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) return brasilValido(d.slice(2)) ? d : "";
  return "";
}

/** DDD válido (11–99) + fixo (8 dígitos, começa com 2–5) ou celular (9 dígitos, começa com 9). */
function brasilValido(semPais: string) {
  if (!/^\d{10,11}$/.test(semPais)) return false;
  const ddd = Number(semPais.slice(0, 2));
  if (ddd < 11 || ddd > 99 || semPais[0] === "0" || semPais[1] === "0") return false;
  const num = semPais.slice(2);
  return num.length === 9 ? num[0] === "9" : /^[2-5]/.test(num);
}

/** Para exibir: "+55 (11) 98765-4321" ou "+1 3055551234". */
export function formatarTelefone(digitos: string) {
  const m = digitos.match(/^55(\d{2})(\d{4,5})(\d{4})$/);
  return m ? `+55 (${m[1]}) ${m[2]}-${m[3]}` : `+${digitos}`;
}

/**
 * Classificação para a importação de planilha (decisão #369): diz se o número pode virar lead e, se não, por quê.
 *  - ok: celular com DDD, já com o 9 (celular antigo de 8 dígitos ganha o 9) e o código 55: "5511987654321"
 *  - fixo: começa com 2 a 5 (não é WhatsApp) — conferido ANTES de inserir o 9
 *  - sem_ddd: 8 ou 9 dígitos sem DDD (não importa: nunca adivinhamos a cidade)
 *  - invalido: qualquer outra coisa
 * Número internacional (+ ou 00, que não seja do Brasil) segue a regra de sempre.
 */
export type ClasseTelefone = { tipo: "ok"; digitos: string; /** true quando o DDD veio do usuário (número que estava sem DDD) */ dddAssumido?: true } | { tipo: "fixo" | "sem_ddd" | "invalido" };

export function classificarTelefone(entrada: unknown, dddPadrao?: string): ClasseTelefone {
  const r = classificarSemDdd(entrada);
  // Número sem DDD: só entra se o usuário informou um DDD na importação (vale para todos os que precisam)
  if (r.tipo === "sem_ddd" && dddPadrao && dddValido(dddPadrao)) {
    const d = String(entrada ?? "").replace(/\D/g, "");
    const semPais = (d.length === 12 || d.length === 13) && d.startsWith("55") ? d.slice(2) : d;
    return { tipo: "ok", digitos: "55" + dddPadrao + (semPais.length === 8 ? "9" : "") + semPais, dddAssumido: true };
  }
  return r;
}

/** DDD de 2 dígitos entre 11 e 99. */
export const dddValido = (v: unknown) => /^\d{2}$/.test(String(v ?? "")) && Number(v) >= 11 && Number(v) <= 99 && String(v)[1] !== "0";

function classificarSemDdd(entrada: unknown): ClasseTelefone {
  const bruto = String(entrada ?? "").trim();
  const internacional = bruto.startsWith("+") || bruto.startsWith("00");
  let d = bruto.replace(/\D/g, "");
  if (bruto.startsWith("00")) d = d.slice(2);
  if (!d) return { tipo: "invalido" };
  // Brasil já com o código do país (12 ou 13 dígitos começando com 55)
  const semPais = (d.length === 12 || d.length === 13) && d.startsWith("55") ? d.slice(2) : d;
  if (internacional && semPais === d) {
    const r = normalizarTelefone(bruto);
    return r ? { tipo: "ok", digitos: r } : { tipo: "invalido" };
  }
  if (semPais.length === 8) return /^[2-5]/.test(semPais) ? { tipo: "fixo" } : /^[6-9]/.test(semPais) ? { tipo: "sem_ddd" } : { tipo: "invalido" };
  if (semPais.length === 9) return semPais[0] === "9" ? { tipo: "sem_ddd" } : { tipo: "invalido" };
  if (semPais.length !== 10 && semPais.length !== 11) return { tipo: "invalido" };
  const ddd = Number(semPais.slice(0, 2));
  if (ddd < 11 || ddd > 99 || semPais[0] === "0" || semPais[1] === "0") return { tipo: "invalido" };
  const numero = semPais.slice(2);
  if (numero.length === 9) return numero[0] === "9" ? { tipo: "ok", digitos: "55" + semPais } : { tipo: "invalido" };
  if (/^[2-5]/.test(numero)) return { tipo: "fixo" };
  if (/^[6-9]/.test(numero)) return { tipo: "ok", digitos: "55" + semPais.slice(0, 2) + "9" + numero }; // celular antigo de 8 dígitos: insere o 9
  return { tipo: "invalido" };
}
