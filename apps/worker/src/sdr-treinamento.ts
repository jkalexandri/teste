// Treinamento da IA do SDR (decisão #312): produtos e materiais lidos que a IA pode apresentar no resgate.
import { prisma } from "@filapro/db";
import type { OpcaoSdr } from "@filapro/ia/src/sdr.ts";

const MAX_POR_MATERIAL = 3000;
const MAX_POR_PRODUTO = 6000;
const MAX_TOTAL = 24000;

const normalizar = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Produtos do treinamento do SDR da conta (só os que já têm material lido), com o produto parecido com o de origem do lead na frente. */
export async function produtosTreinadosSdr(empresaId: string, produtoOrigem = ""): Promise<OpcaoSdr[]> {
  const ficha = await prisma.fichaEmpresa.findUnique({ where: { sdrEmpresaId: empresaId }, select: { id: true } });
  if (!ficha) return [];
  const produtos = await prisma.produto.findMany({
    where: { fichaId: ficha.id, materiais: { some: { status: "PRONTO" } } },
    orderBy: { criadoEm: "asc" },
    include: { materiais: { where: { status: "PRONTO" }, orderBy: { criadoEm: "asc" }, select: { resumo: true, conteudo: true } } },
  });
  if (!produtos.length) return [];
  const o = normalizar(produtoOrigem);
  const casa = (nome: string) => !!o && (normalizar(nome).includes(o) || o.includes(normalizar(nome)));
  // O produto de origem do lead (ou o mais parecido pelo nome) vai primeiro; a IA decide se troca
  const ordenados = [...produtos.filter((p) => casa(p.nome)), ...produtos.filter((p) => !casa(p.nome))];
  // Cada produto ganha uma parte igual do espaço total, para a conversa não ficar enorme
  const porProduto = Math.min(MAX_POR_PRODUTO, Math.floor(MAX_TOTAL / ordenados.length));
  return ordenados.map((p) => {
    let texto = "";
    for (const m of p.materiais) {
      const t = (m.resumo || m.conteudo).trim().slice(0, MAX_POR_MATERIAL);
      if (t && texto.length + t.length < porProduto) texto += (texto ? "\n---\n" : "") + t;
    }
    return { nomeEmpreendimento: p.nome, valor: "", regiao: "", diferencial: "", conhecimento: texto || "(sem texto lido)" };
  });
}

/** A conta tem com o que trabalhar? Produtos treinados no SDR ou, nas Ações antigas, as opções cadastradas. */
export async function temTreinamentoSdr(empresaId: string, acaoId: string): Promise<boolean> {
  if ((await produtosTreinadosSdr(empresaId)).length) return true;
  return (await prisma.sdrOpcao.count({ where: { sdrAcaoId: acaoId, sdrLeadId: null } })) > 0;
}
