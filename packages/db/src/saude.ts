// Regras puras da saúde do número (decisões #64, #416 e #417): usadas pelo site e pelo serviço 24/7 (limite diário).

export type Saude = {
  nivel: "bom" | "atencao" | "ruim" | "poucos-dados";
  rotulo: string;
  enviados7d: number;
  taxaResposta: number; // %
  taxaFalha: number;    // %
  taxaSair: number;     // %
  taxaSemWhatsapp: number; // %
  /** Quedas de conexão e bloqueios (sessão encerrada pelo WhatsApp) do número nos últimos 7 dias (decisão #416) */
  quedas7d: number;
  bloqueios7d: number;
  dicas: string[];
  /** Nota calculada pelo histórico do número (decisão #417); false = só os últimos 7 dias */
  historico?: boolean;
  /** Total de envios no histórico (só com `historico`) */
  enviadosTotal?: number;
};

/** Limites usados para classificar a saúde (últimos 7 dias). */
export const LIMITES_SAUDE = {
  minimoEnvios: 20,
  falha: { atencao: 5, ruim: 10 },
  sair: { atencao: 1, ruim: 3 },
  semWhatsapp: { atencao: 15, ruim: 30 },
  respostaBaixa: 5,
  /** Quedas de conexão em 7 dias (decisão #416) */
  quedas: { atencao: 3, ruim: 8 },
};

/** Classifica a saúde de um número a partir das contagens de 7 dias (usada pelo FilaPro e pelo SDR, decisão #318). */
export function classificarSaude(enviados: number, falhas: number, semwa: number, respostas: number, sairam: number, quedas = 0, bloqueios = 0): Saude {
  const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);
  const L = LIMITES_SAUDE;
  const s: Saude = {
    nivel: "bom", rotulo: "Boa", enviados7d: enviados,
    taxaResposta: pct(respostas, enviados),
    taxaFalha: pct(falhas, enviados + falhas),
    taxaSair: pct(sairam, enviados),
    taxaSemWhatsapp: pct(semwa, enviados + falhas + semwa),
    quedas7d: quedas, bloqueios7d: bloqueios,
    dicas: [],
  };
  // Bloqueio e quedas valem mesmo com poucos envios (decisão #416): bloqueio = Ruim; 8+ quedas = Ruim; 3+ quedas = Atenção
  const ruimEv = bloqueios > 0 || quedas >= L.quedas.ruim;
  const atencaoEv = quedas >= L.quedas.atencao;
  if (bloqueios > 0) s.dicas.push("O WhatsApp encerrou a sessão deste número (bloqueio ou saída forçada): tire-o das campanhas e confira o número no celular.");
  if (quedas >= L.quedas.atencao) s.dicas.push("Muitas quedas de conexão: confira a internet do celular e o IP deste número.");
  if (enviados < L.minimoEnvios) {
    if (ruimEv) return { ...s, nivel: "ruim", rotulo: "Ruim" };
    if (atencaoEv) return { ...s, nivel: "atencao", rotulo: "Atenção" };
    return { ...s, nivel: "poucos-dados", rotulo: "Poucos dados" };
  }
  const ruim = ruimEv || s.taxaFalha > L.falha.ruim || s.taxaSair > L.sair.ruim || s.taxaSemWhatsapp > L.semWhatsapp.ruim;
  const atencao = atencaoEv || s.taxaFalha > L.falha.atencao || s.taxaSair > L.sair.atencao || s.taxaSemWhatsapp > L.semWhatsapp.atencao || s.taxaResposta < L.respostaBaixa;
  if (s.taxaSair > L.sair.atencao) s.dicas.push("Muitos leads pedindo para sair: revise a mensagem e a lista.");
  if (s.taxaSemWhatsapp > L.semWhatsapp.atencao) s.dicas.push("Muitos números sem WhatsApp: confira a origem da lista.");
  if (s.taxaFalha > L.falha.atencao) s.dicas.push("Muitas falhas de envio: confira a conexão do WhatsApp.");
  if (s.taxaResposta < L.respostaBaixa) s.dicas.push("Poucas respostas: personalize mais a mensagem e evite links no primeiro contato.");
  if (ruim || atencao) s.dicas.push("Use o modo Conservador nas próximas campanhas.");
  return ruim ? { ...s, nivel: "ruim", rotulo: "Ruim" } : atencao ? { ...s, nivel: "atencao", rotulo: "Atenção" } : s;
}


/**
 * Teto de envios por dia conforme a saúde do número (decisão #417): o limite final é o menor entre o modo da campanha,
 * o aquecimento (idade do número pelo histórico) e este teto. Bom e Poucos dados não reduzem; Atenção = 60%; Ruim = 30% (máx. 50);
 * bloqueio nos últimos 7 dias = no máximo 20 por dia.
 */
export function limiteDiarioPorSaude(base: number, nivel: Saude["nivel"], bloqueios7d = 0): number {
  let l = base;
  if (nivel === "atencao") l = Math.floor(base * 0.6);
  else if (nivel === "ruim") l = Math.min(Math.floor(base * 0.3), 50);
  if (bloqueios7d > 0) l = Math.min(l, 20);
  return Math.max(1, Math.min(l, base));
}
