// Arquivos que a IA do Conversas IA pode enviar ao lead (decisão #250): escolha dos arquivos do produto certo.
import { produtosCitados } from "@filapro/ia/src/materiais.ts";

/** Arquivo cadastrado num produto (ArquivoProduto + Arquivo) */
export type ArquivoIA = { id: string; arquivoId: string; nome: string; tipo: string; produtoId: string; produto: string; descricao: string };

/**
 * Quais arquivos a IA recebe (`oferecer`) e quais o sistema deixa sair (`permitidos`):
 * - lead com produto (campanha e/ou anúncio): só os arquivos desses produtos;
 * - sem vínculo e a conta tem 1 produto só: os arquivos dele;
 * - sem vínculo e vários produtos: a IA vê todos (para confirmar o produto com o lead), mas o sistema só deixa sair o arquivo do produto que o
 *   lead CITOU nas mensagens (um único produto citado). Na dúvida, não envia.
 */
export function arquivosDoLead(
  todos: ArquivoIA[],
  produtos: { id: string; nome: string }[],
  produtoIdsDoLead: (string | null)[],
  textoDoLead: string,
): { oferecer: ArquivoIA[]; permitidos: Set<string> } {
  const reais = produtos.filter((p) => p.id !== "__sem_produto");
  const ligados = produtoIdsDoLead.filter((x): x is string => !!x && reais.some((p) => p.id === x));
  const doProduto = (ids: string[]) => todos.filter((a) => ids.includes(a.produtoId));
  if (ligados.length) { const l = doProduto(ligados); return { oferecer: l, permitidos: new Set(l.map((a) => a.id)) }; }
  if (reais.length === 1) { const l = doProduto([reais[0]!.id]); return { oferecer: l, permitidos: new Set(l.map((a) => a.id)) }; }
  const citados = produtosCitados(reais, textoDoLead);
  const permitidos = citados.length === 1 ? doProduto(citados) : [];
  return { oferecer: todos, permitidos: new Set(permitidos.map((a) => a.id)) };
}
