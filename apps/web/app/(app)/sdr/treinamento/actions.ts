"use server";

// Treinamento da IA do SDR (decisão #312): copiar um produto já treinado no FilaPro Leads (Usuário | IA) como ponto de partida.
// É uma CÓPIA: depois de copiado, os dois produtos são independentes.
import { revalidatePath } from "next/cache";
import { prisma } from "@filapro/db";
import { atorEmpresaIA } from "@/lib/empresa-ia";
import { registrarLog } from "@/lib/logs";
import { limiteSdrOuNulo } from "@/lib/limite-ia";

type R = { ok: boolean; mensagem: string; id?: string };

export async function copiarProdutoDoFilaPro(produtoId: string): Promise<R> {
  const a = await atorEmpresaIA("sdr");
  if (!a.treinarIA) return { ok: false, mensagem: "O treinamento da IA está desligado para esta conta. Fale com o suporte." };
  const origem = await prisma.produto.findFirst({
    where: { id: String(produtoId), ficha: { empresaId: a.u.empresaId! } },
    include: { materiais: true, arquivosIA: true },
  });
  if (!origem) return { ok: false, mensagem: "Produto não encontrado no FilaPro Leads." };
  // Nome único no SDR: se já existe, acrescenta "(cópia)"
  let nome = origem.nome;
  if (await prisma.produto.findFirst({ where: { fichaId: a.ficha.id, nome: { equals: nome, mode: "insensitive" } } })) nome = `${origem.nome} (cópia)`;
  if (await prisma.produto.findFirst({ where: { fichaId: a.ficha.id, nome: { equals: nome, mode: "insensitive" } } })) return { ok: false, mensagem: "Este produto já foi copiado para o SDR." };
  const novo = await prisma.produto.create({ data: { fichaId: a.ficha.id, nome } });
  // Só leva o que já foi lido (materiais ainda em leitura ou com erro ficam de fora)
  for (const m of origem.materiais.filter((x) => x.status === "PRONTO")) {
    await prisma.materialIA.create({ data: { fichaId: a.ficha.id, produtoId: novo.id, tipo: m.tipo, origem: m.origem, status: "PRONTO", conteudo: m.conteudo, resumo: m.resumo, paginas: m.paginas, lidoEm: m.lidoEm } });
  }
  for (const x of origem.arquivosIA) await prisma.arquivoProduto.create({ data: { produtoId: novo.id, arquivoId: x.arquivoId, descricao: x.descricao } }).catch(() => undefined);
  await registrarLog(a.u, "SDR", `Treinamento do SDR: produto "${nome}" copiado do FilaPro Leads`);
  revalidatePath("/sdr/treinamento");
  return { ok: true, id: novo.id, mensagem: `Produto "${nome}" copiado para o SDR.` };
}

/** Máximo de respostas da IA do SDR por lead, por dia (decisão #360): 10 a 200, valor da conta (como no Empresa | IA do FilaPro Leads). */
export async function salvarLimiteSdr(valor: unknown): Promise<R> {
  const a = await atorEmpresaIA("sdr");
  const n = limiteSdrOuNulo(valor);
  if (n === null) return { ok: false, mensagem: "Informe um número de 10 a 200." };
  await prisma.fichaEmpresa.update({ where: { id: a.ficha.id }, data: { limiteIaDia: n } });
  await registrarLog(a.u, "SDR", `Limite de respostas da IA do SDR por lead por dia: ${n}`);
  // Sem revalidatePath: o valor já está na tela e a página é dinâmica (reabrir mostra o salvo)
  return { ok: true, mensagem: `Limite salvo: ${n} respostas por lead por dia.` };
}
