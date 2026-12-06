// Treinamento da IA do SDR (decisão #312): a conta tem produto treinado (com material já lido) para a IA apresentar?
import "server-only";
import { prisma } from "@filapro/db";

export async function produtosTreinadosSdr(empresaId: string): Promise<number> {
  return prisma.produto.count({ where: { ficha: { sdrEmpresaId: empresaId }, materiais: { some: { status: "PRONTO" } } } });
}

export const AVISO_SEM_TREINAMENTO = "Falta treinar a IA: cadastre ao menos 1 produto com material lido em SDR > Treinamento da IA. Enquanto isso o SDR não contata ninguém.";
