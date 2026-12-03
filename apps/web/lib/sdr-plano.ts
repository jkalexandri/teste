// Plano do módulo SDR (decisão #257): um único plano, da categoria SDR, vendido à parte do plano principal.
// Nasce oculto e sem preço; o Super Admin define preço e visibilidade na tela Planos.
import "server-only";
import { prisma, CategoriaPlano, Modulo, DIAS_SDR, type Plano } from "@filapro/db";

export const SLUG_PLANO_SDR = "sdr";

/** Garante que o plano SDR existe (cria oculto e sem preço na primeira vez). */
export async function garantirPlanoSdr(): Promise<Plano> {
  const existente = await prisma.plano.findUnique({ where: { slug: SLUG_PLANO_SDR } });
  if (existente) return existente;
  const ultimo = await prisma.plano.aggregate({ _max: { ordem: true } });
  return prisma.plano.upsert({
    where: { slug: SLUG_PLANO_SDR },
    update: {},
    create: {
      slug: SLUG_PLANO_SDR,
      nome: "SDR",
      // O módulo do plano é só um valor de base: a conta que compra define o módulo real (Individual ou Business)
      modulo: Modulo.INDIVIDUAL,
      categoria: CategoriaPlano.SDR,
      usuarios: 1,
      periodo: "30 dias",
      prazoDias: DIAS_SDR,
      frase: "Reative leads antigos com uma IA no WhatsApp",
      visivel: false,
      ordem: (ultimo._max.ordem ?? 0) + 1,
    },
  });
}

/** O plano SDR pode ser vendido? (visível e com preço) */
export const sdrVendavel = (p: Pick<Plano, "visivel" | "precoAtual">) => p.visivel && p.precoAtual != null && p.precoAtual > 0;
