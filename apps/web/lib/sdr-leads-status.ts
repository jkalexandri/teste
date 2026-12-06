// Rótulos e regras de quem vê e quem marca resultado nos leads do SDR (decisão #268).
export const ROTULO_STATUS_SDR: Record<string, string> = {
  AGUARDANDO: "Aguardando", EM_CONVERSA: "Em conversa", INTERESSADO: "Interessado", SEM_INTERESSE: "Sem interesse",
  SEM_RESPOSTA: "Sem resposta", NUMERO_INVALIDO: "Número inválido", COMPROU: "Comprou", TRANSFERIDO: "Resgatado (enviado ao FilaPro)",
};
export const COR_STATUS_SDR: Record<string, { bg: string; fg: string }> = {
  AGUARDANDO: { bg: "#eef2f0", fg: "#51615a" }, EM_CONVERSA: { bg: "#fef3c7", fg: "#8a5a00" }, INTERESSADO: { bg: "#e6f6ec", fg: "#067647" },
  SEM_INTERESSE: { bg: "#fef3f2", fg: "#b42318" }, SEM_RESPOSTA: { bg: "#eef2f0", fg: "#51615a" }, NUMERO_INVALIDO: { bg: "#fef3f2", fg: "#b42318" }, COMPROU: { bg: "#dbeafe", fg: "#1d4ed8" }, TRANSFERIDO: { bg: "#ede9fe", fg: "#5b21b6" },
};
/** Status que a lista de Leads do SDR mostra e deixa filtrar: o transferido já saiu do SDR (decisão #306) */
export const STATUS_FILTRAVEIS = Object.keys(ROTULO_STATUS_SDR).filter((k) => k !== "TRANSFERIDO");

export type ResultadoManual = "COMPROU" | "SEM_INTERESSE" | "DESFAZER";

/**
 * Quem pode marcar o quê (decisão #268):
 * - o responsável (membro com o lead) marca Comprou ou Sem interesse só em lead INTERESSADO que está com ele;
 * - o dono marca Comprou ou Sem interesse em qualquer lead, menos Número inválido, e é o único que desfaz (volta a INTERESSADO).
 */
export function podeMarcar(opts: { dono: boolean; meuLead: boolean; status: string; resultadoManual: boolean }, acao: ResultadoManual): boolean {
  if (acao === "DESFAZER") return opts.dono && opts.resultadoManual && ["COMPROU", "SEM_INTERESSE"].includes(opts.status);
  if (opts.dono) return opts.status !== "NUMERO_INVALIDO" && opts.status !== acao;
  return opts.meuLead && opts.status === "INTERESSADO";
}

/** Link do WhatsApp para o responsável falar do próprio WhatsApp (DDI 55 quando faltar). */
export function linkWhatsapp(telefone: string): string {
  const d = telefone.replace(/\D/g, "");
  return `https://wa.me/${d.length === 10 || d.length === 11 ? "55" + d : d}`;
}
