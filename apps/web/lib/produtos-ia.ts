// Produtos do Empresa | IA (decisão #246): regras puras da tela (sem banco), usadas pelo servidor e pelo navegador.
export const MAX_NOME_PRODUTO = 80;
export const MIN_NOME_PRODUTO = 2;

export type SituacaoProduto = "LIDO" | "LENDO" | "ERRO" | "VAZIO";

/** Situação do produto a partir dos materiais: qualquer erro = Com erro; algum lendo = Lendo; todos prontos = Lido; sem materiais = Vazio */
export function situacaoProduto(materiais: { status: string }[]): SituacaoProduto {
  if (!materiais.length) return "VAZIO";
  if (materiais.some((m) => m.status === "ERRO")) return "ERRO";
  if (materiais.some((m) => m.status === "LENDO")) return "LENDO";
  return "LIDO";
}

/** Nome do produto limpo: espaços repetidos viram um, sem as pontas, até 80 letras */
export const limparNomeProduto = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_NOME_PRODUTO);

/** PDF "com pouco texto": várias páginas mas pouquíssimo texto extraído (o resto são imagens) */
export const poucoTexto = (m: { tipo: string; status: string; paginas: number; letras: number }) =>
  m.tipo === "PDF" && m.status === "PRONTO" && m.paginas >= 3 && m.letras / m.paginas < 300;
