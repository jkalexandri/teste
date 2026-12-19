// Recepção e atendimento por produto (decisão #452), no serviço 24/7.
// Monta o pedido à IA conforme onde o lead está (recepção ou produto) e grava a troca de produto no lead.
// A decisão em si é a regra pura `decidirAtendimento` (packages/ia/src/atendimento.ts).
import { prisma, AutorMensagem } from "@filapro/db";
import { decidirAtendimento, type DecisaoAtendimento, type ProdutoAtendimento } from "@filapro/ia/src/atendimento.ts";
import { montarMateriaisPorProduto, type ProdutoTexto, type MaterialUsadoPorProduto } from "@filapro/ia/src/materiais.ts";
import type { AtendimentoIA } from "@filapro/ia/src/conversa.ts";
import { arquivosDoLead, type ArquivoIA } from "./arquivos-ia.js";

/** Produto como vem da ficha: materiais, apelidos e script. "__sem_produto" = materiais antigos sem produto (decisão #247) */
export type ProdutoDaFicha = ProdutoTexto & { apelidos: string[]; script: string };
export type FichaParaAtendimento = { produtos: ProdutoDaFicha[]; arquivosIA: ArquivoIA[] };

/** Só os produtos cadastrados (sem o grupo dos materiais antigos sem produto) */
export const produtosReais = (f: FichaParaAtendimento): ProdutoAtendimento[] =>
  f.produtos.filter((p) => p.id !== "__sem_produto").map((p) => ({ id: p.id, nome: p.nome, apelidos: p.apelidos }));

/** Mensagens do lead desde a última mensagem da empresa (o que ele acabou de escrever) */
export function textoNovoDoLead(recentes: { autor: AutorMensagem | string; texto: string }[]) {
  const novos: string[] = [];
  for (let i = recentes.length - 1; i >= 0; i--) {
    if (recentes[i]!.autor !== AutorMensagem.LEAD) break;
    novos.unshift(recentes[i]!.texto);
  }
  return novos.join("\n");
}

/** Quando saiu a última campanha para o lead e quando chegou o último anúncio com produto (para saber se o vínculo é mais novo que o produto atual) */
export async function datasDosVinculos(leadId: string) {
  const [c, a] = await Promise.all([
    prisma.mensagem.findFirst({ where: { leadId, autor: AutorMensagem.CAMPANHA }, orderBy: { criadoEm: "desc" }, select: { criadoEm: true } }),
    prisma.leadAnuncio.findFirst({ where: { leadId, produtoId: { not: null } }, orderBy: { recebidoEm: "desc" }, select: { recebidoEm: true } }),
  ]);
  return { campanhaEm: c?.criadoEm ?? null, anuncioEm: a?.recebidoEm ?? null };
}

/** Decide onde o lead é atendido agora (com os dados do lead e da ficha) */
export function decidir(
  f: FichaParaAtendimento,
  lead: { produtoAtendimentoId: string | null; produtoAtendimentoEm: Date | null; produtoId: string | null; produtoAnuncioId: string | null },
  datas: { campanhaEm: Date | null; anuncioEm: Date | null },
  textoNovo: string,
): DecisaoAtendimento {
  return decidirAtendimento({
    produtos: produtosReais(f), atualId: lead.produtoAtendimentoId, atualEm: lead.produtoAtendimentoEm,
    campanhaId: lead.produtoId, campanhaEm: datas.campanhaEm, anuncioId: lead.produtoAnuncioId, anuncioEm: datas.anuncioEm, textoNovo,
  });
}

export type PedidoAtendimento = {
  /** Vai para responderConversa (ausente = como antes) */
  atendimento?: AtendimentoIA;
  /** Materiais: só os do produto em atendimento (recepção não recebe) */
  mt: { completo: string; trechos: string; usados: MaterialUsadoPorProduto[] };
  /** Arquivos que a IA pode oferecer e os que o sistema deixa sair */
  arq: { oferecer: ArquivoIA[]; permitidos: Set<string> };
};

/**
 * Monta materiais, arquivos e o modo para a IA. `legado` devolve undefined: quem chama usa o caminho de antes (todos os produtos juntos, #247).
 * Produto: só os materiais dele (e os antigos sem produto, para nunca se perderem) e só os arquivos dele.
 */
export function pedidoDoAtendimento(f: FichaParaAtendimento, dec: DecisaoAtendimento, consulta: string): PedidoAtendimento | undefined {
  if (dec.modo === "legado") return undefined;
  const reais = produtosReais(f);
  if (dec.modo === "recepcao") {
    return {
      atendimento: { modo: "recepcao", produtos: reais.map((p) => ({ nome: p.nome, apelidos: p.apelidos })), perguntarEntre: dec.perguntarEntre },
      mt: { completo: "", trechos: "", usados: [] },
      arq: { oferecer: [], permitidos: new Set() },
    };
  }
  const p = f.produtos.find((x) => x.id === dec.produtoId)!;
  const gerais = f.produtos.filter((x) => x.id === "__sem_produto");
  const mt = montarMateriaisPorProduto([p, ...gerais], consulta, p.id);
  return {
    atendimento: { modo: "produto", produto: p.nome, scriptProduto: p.script, outros: reais.filter((x) => x.id !== p.id).map((x) => ({ nome: x.nome, apelidos: x.apelidos })) },
    mt,
    arq: arquivosDoLead(f.arquivosIA.filter((a) => a.produtoId === p.id), [p], [p.id], consulta),
  };
}

/**
 * Grava o produto em atendimento no lead quando ele mudou e registra a troca (aparece na conversa). Conta com 1 produto ("unico") não registra
 * troca (não houve recepção). Devolve true quando trocou.
 */
export async function gravarAtendimento(
  lead: { id: string; produtoAtendimentoId: string | null },
  dec: DecisaoAtendimento,
  f: FichaParaAtendimento,
  agora: Date,
) {
  if (dec.modo !== "produto" || dec.produtoId === lead.produtoAtendimentoId) return false;
  const nome = (id: string | null) => f.produtos.find((p) => p.id === id)?.nome ?? "";
  await prisma.lead.update({ where: { id: lead.id }, data: { produtoAtendimentoId: dec.produtoId, produtoAtendimentoEm: agora } });
  if (dec.motivo !== "unico") {
    await prisma.trocaProdutoLead.create({ data: { leadId: lead.id, deNome: nome(lead.produtoAtendimentoId), paraNome: nome(dec.produtoId), motivo: dec.motivo, criadoEm: agora } });
  }
  return true;
}
