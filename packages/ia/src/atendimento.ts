// Recepção e atendimento por produto (decisão #452).
// Uma recepcionista para a conta toda e um atendimento para cada produto. Esta regra é PURA (sem banco e sem IA): decide, antes de chamar a IA,
// se o lead fica na recepção ou já está no atendimento de um produto. A IA só entra quando a regra não tem certeza (o lead descreveu sem citar
// nome nem apelido); aí a recepcionista pergunta e, quando identifica, devolve o nome do produto (campo produtoIdentificado).
import { produtosCitados } from "./materiais";

export type ProdutoAtendimento = { id: string; nome: string; apelidos: string[] };

/** Por que o lead está neste produto: o único da conta, vínculo (campanha/anúncio), citou o nome/apelido, já estava nele ou a IA identificou */
export type MotivoAtendimento = "unico" | "vinculo" | "citado" | "mantido" | "ia";

export type DecisaoAtendimento =
  /** Conta sem produto cadastrado: atende como antes (script geral e ficha), sem recepção */
  | { modo: "legado" }
  /** Recepção: ainda sem produto. `perguntarEntre` = campanha e anúncio de produtos diferentes (ela pergunta qual dos dois) */
  | { modo: "recepcao"; perguntarEntre: string[] }
  /** Atendimento do produto. `troca` = o lead já estava em outro produto (a troca fica registrada) */
  | { modo: "produto"; produtoId: string; motivo: MotivoAtendimento; troca: boolean };

/** Sem acento, minúsculo, só letras e números separados por um espaço */
const normal = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Apelidos limpos de um produto (sem repetidos, sem vazios, até 20 de até 60 letras) */
export function limparApelidos(lista: unknown): string[] {
  const vistos = new Set<string>();
  const r: string[] = [];
  for (const x of Array.isArray(lista) ? lista : []) {
    const a = String(x ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
    const k = normal(a);
    if (!k || vistos.has(k)) continue;
    vistos.add(k);
    r.push(a);
    if (r.length >= 20) break;
  }
  return r;
}

/**
 * Produto que o lead citou no texto: pelo apelido (a expressão inteira, como palavra) ou pelo nome (as palavras que distinguem o produto,
 * a mesma regra da decisão #247). Só devolve quando há UM produto certo; nenhum ou mais de um = null (a recepcionista pergunta).
 */
export function produtoCitado<T extends ProdutoAtendimento>(produtos: T[], texto: string): T | null {
  const t = ` ${normal(texto)} `;
  if (!t.trim()) return null;
  const achados = new Set<string>();
  for (const p of produtos) {
    if (t.includes(` ${normal(p.nome)} `)) achados.add(p.id);
    for (const a of p.apelidos) { const k = normal(a); if (k && t.includes(` ${k} `)) achados.add(p.id); }
  }
  // Pelo nome, também quando o lead escreve só as palavras que distinguem o produto (ex.: "VM268")
  if (!achados.size) for (const id of produtosCitados(produtos, texto)) achados.add(id);
  return achados.size === 1 ? produtos.find((p) => achados.has(p.id)) ?? null : null;
}

/** Liga o nome que a IA devolveu (produtoIdentificado) a um produto cadastrado: nome igual, apelido igual ou citação certa */
export function produtoPeloNome<T extends ProdutoAtendimento>(produtos: T[], nome: string | null | undefined): T | null {
  const k = normal(nome ?? "");
  if (!k) return null;
  const iguais = produtos.filter((p) => normal(p.nome) === k || p.apelidos.some((a) => normal(a) === k));
  if (iguais.length === 1) return iguais[0]!;
  if (iguais.length > 1) return null;
  return produtoCitado(produtos, nome ?? "");
}

/**
 * Decide onde o lead é atendido nesta resposta.
 * - Conta sem produto: "legado" (como antes). Conta com 1 produto: vai direto a ele, sem recepção.
 * - O lead citou um produto (nome ou apelido) nas mensagens novas: vai para ele (troca, se estava em outro).
 * - Já estava num produto: continua nele, a não ser que tenha chegado depois uma campanha ou um anúncio de OUTRO produto.
 * - Sem produto ainda: vínculo da campanha e/ou do anúncio (os dois diferentes = a recepcionista pergunta qual) ou recepção.
 */
export function decidirAtendimento(d: {
  produtos: ProdutoAtendimento[];
  /** Produto em atendimento agora (Lead.produtoAtendimentoId) e quando foi definido */
  atualId: string | null;
  atualEm: Date | null;
  /** Produto da última campanha enviada e quando ela saiu (última mensagem de campanha); produto do último anúncio e quando chegou */
  campanhaId: string | null;
  campanhaEm: Date | null;
  anuncioId: string | null;
  anuncioEm: Date | null;
  /** Mensagens do lead desde a última resposta da empresa */
  textoNovo: string;
}): DecisaoAtendimento {
  const existe = (id: string | null): id is string => !!id && d.produtos.some((p) => p.id === id);
  if (!d.produtos.length) return { modo: "legado" };
  if (d.produtos.length === 1) return { modo: "produto", produtoId: d.produtos[0]!.id, motivo: "unico", troca: false };
  const atual = existe(d.atualId) ? d.atualId : null;
  const citado = produtoCitado(d.produtos, d.textoNovo);
  if (citado) return { modo: "produto", produtoId: citado.id, motivo: atual === citado.id ? "mantido" : "citado", troca: !!atual && atual !== citado.id };
  const vinculos = [
    { id: existe(d.campanhaId) ? d.campanhaId : null, em: d.campanhaEm },
    { id: existe(d.anuncioId) ? d.anuncioId : null, em: d.anuncioEm },
  ].filter((v): v is { id: string; em: Date | null } => !!v.id);
  if (atual) {
    // Chegou campanha ou anúncio de outro produto DEPOIS que este produto começou a atender: o lead está respondendo sobre o novo
    const novos = [...new Set(vinculos.filter((v) => v.id !== atual && v.em && d.atualEm && v.em > d.atualEm).map((v) => v.id))];
    if (novos.length === 1) return { modo: "produto", produtoId: novos[0]!, motivo: "vinculo", troca: true };
    if (novos.length > 1) return { modo: "recepcao", perguntarEntre: novos.map((id) => d.produtos.find((p) => p.id === id)!.nome) };
    return { modo: "produto", produtoId: atual, motivo: "mantido", troca: false };
  }
  const ids = [...new Set(vinculos.map((v) => v.id))];
  if (ids.length === 1) return { modo: "produto", produtoId: ids[0]!, motivo: "vinculo", troca: false };
  if (ids.length > 1) return { modo: "recepcao", perguntarEntre: ids.map((id) => d.produtos.find((p) => p.id === id)!.nome) };
  return { modo: "recepcao", perguntarEntre: [] };
}
