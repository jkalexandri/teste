// Super Admin → Planos: edita o conteúdo dos cartões, escolhe quais aparecem
// no popup do login, o plano em destaque e a ordem (decisão #27).
import { prisma } from "@filapro/db";
import { PaginaFixa } from "@/components/app/CabecalhoFixo";
import EditorPlanos from "./EditorPlanos";
import EditorSobre from "./EditorSobre";
import { protegerTela } from "@/lib/auth/tela";
import { garantirPlanoSdr } from "@/lib/sdr-plano";

export const dynamic = "force-dynamic";

export default async function PlanosPage() {
  await protegerTela(); // trava da tela antes de qualquer dado (decisão #130)
  await garantirPlanoSdr(); // o plano SDR aparece aqui para o Super Admin definir o preço (decisão #257)
  const planos = await prisma.plano.findMany({ orderBy: { ordem: "asc" } });
  const config = await prisma.configVenda.findUnique({ where: { id: "config" }, select: { sobreTexto: true } });
  return (
    <PaginaFixa>
      {/* Tela cheia (v1.185.0): sem barra de título; o nome "Planos" fica dentro do editor */}
      <EditorPlanos planos={planos.map(({ criadoEm, atualizadoEm, ...p }) => p)} sobre={<EditorSobre inicial={config?.sobreTexto ?? ""} />} />
    </PaginaFixa>
  );
}
